# FSDP、专家并行、上下文并行各切了什么，显存和通信各算一笔账

*Published: November 21, 2026*

模型从单机调试走到上千卡训练，放不下的东西有三样，参数、专家、过长的序列，各有一种切法。参数按 ZeRO、FSDP 的办法切，专家按 EP 切，序列按 CP 切。

讲原理的资料很多，讲它们组合在一起时显存和通信各是多少的很少。这篇把这两笔账算清楚。每种切法切的是什么、带来多大的通信量，组合起来以后显存怎么落到每张卡上，都算出数来。数字是示意的。

![三种并行各切什么](/diagrams/parallelism-three-cuts.svg)

## 先算单卡为什么放不下

混合精度训练配 Adam，每个参数要占 16 字节，是下面五项的和。

$$
\underbrace{\underbrace{2}_{\substack{\text{bf16} \\ \text{参数}}} + \underbrace{2}_{\substack{\text{bf16} \\ \text{梯度}}} + \underbrace{4}_{\substack{\text{fp32} \\ \text{主副本}}} + \underbrace{4}_{\substack{\text{fp32} \\ \text{一阶矩}}} + \underbrace{4}_{\substack{\text{fp32} \\ \text{二阶矩}}}}_{\text{合计}} = 16 \ \text{字节 / 参数}
$$

一个 200 亿参数的模型，光是这些就是 320 GB。

$$
\underbrace{200\,\text{亿}}_{\text{参数个数}} \times 16\ \text{字节} = 2 \times 10^{10} \times 16\ \text{字节} = 320\,\text{GB}
$$

一台 8 卡、每卡 64 GB 的机器一共 512 GB，看上去放得下，但还没算激活、通信缓冲和临时工作区。普通的数据并行更放不下，每张卡都要存一份完整的参数和优化器状态。

激活是另一笔。它和序列长度、微批次、层数成正比；注意力如果不做重计算，中间结果还和序列长度的平方成正比。

所以放不下有两种。模型大，压力在参数上；序列长，压力在激活上。按参数切和按专家切对付的是参数，按序列切对付的是激活。

## 按参数切，ZeRO 与 FSDP

数据并行的冗余在于每张卡都存了完整的一份。ZeRO 分三级消除冗余，先切优化器状态，再切梯度，最后切参数本身。以 64 张卡为例，每个参数在每张卡上的常驻显存如下，单位是字节。

| | bf16 参数 | bf16 梯度 | fp32 主副本 | fp32 一阶、二阶矩 | 每张卡常驻 |
| --- | --- | --- | --- | --- | --- |
| 数据并行 | $2$ | $2$ | $4$ | $4 + 4$ | $16$ |
| ZeRO-1 | $2$ | $2$ | $4/64$ | $(4 + 4)/64$ | $2 + 2 + 8/64 \approx 4.13$ |
| ZeRO-2 | $2$ | $2/64$ | $4/64$ | $(4 + 4)/64$ | $2 + 2/64 + 8/64 \approx 2.16$ |
| ZeRO-3 | $2/64$ | $2/64$ | $4/64$ | $(4 + 4)/64$ | $16/64 = 0.25$ |

ZeRO 第三级这一行只算常驻的部分，另加用时临时凑齐的那一层。

FSDP 是 ZeRO 第三级的 PyTorch 实现。它把每一层（或相邻几层）包成一个 unit，工作按 unit 进行。

1. 前向到某个 unit 之前，all-gather 把这个 unit 的完整参数凑齐；
2. 算完这一层，立刻 reshard，把别人的分片丢掉，只留自己那一片；
3. 反向到这个 unit 之前，再 all-gather 一次；
4. 算完反向，梯度 reduce-scatter，每张卡只拿到自己那一片参数对应的梯度；
5. 优化器只更新自己那一片。

![FSDP 一层的时序](/diagrams/fsdp-layer-timeline.svg)

显存上，参数、梯度、优化器状态都除以卡数，代价是每一层的完整参数在用到的时候短暂地全部出现。所以 FSDP 的 unit 不能包得太大，几十层包成一个 unit，等于没切。

通信上要算一笔账。普通数据并行一步是一次梯度的 all-reduce，环形算法下它是 reduce-scatter 加 all-gather，每张卡收发的字节数约是参数字节数（bf16）的 2 倍。FSDP 一步有三次通信，前向的 all-gather、反向的 all-gather、梯度的 reduce-scatter，一共约 3 倍。也就是 FSDP 的通信量是数据并行的 1.5 倍，同一个数量级，没有因为切分而暴涨。难的是让这三次通信都被计算盖住。算第 $i$ 层的时候预取第 $i + 1$ 层的参数，反向同理。盖不住的那部分就是 profile 上暴露的通信时间。

还有一个要记住的坑，激活重计算的粒度不能比 FSDP 的 unit 粗。如果以两层为一个单位做重计算，反向重算的时候要同时持有这两层的完整参数，而它们各自 all-gather 之后没有机会 reshard，显存峰值翻倍，直接 OOM。规则很简单，checkpointing 的模块粒度要小于等于 FSDP 的切分粒度。

## 按专家切，EP

MoE 的参数大头在专家上。只用 FSDP 的时候，专家层也是一个普通的 unit。每张卡在前向时 all-gather 全部专家的参数，但自己手里的 token 经过 top-k 路由之后，分到每个专家的平均只有几百行，路由一倾斜，有的专家只分到几十行。

专家这一侧的 GEMM，算术强度约等于每个专家分到的行数 $M_e$（推导见 [多模态联合训练那篇](./multimodal-training-infra-mask-scatter-fa3.md)），因为权重 $K \times N$ 每算一次都要从显存读一遍，计算量却只和行数成正比。

$$
\begin{aligned}
\text{FLOPs} &\approx 2 \cdot M_e \cdot K \cdot N \\
\text{字节} &\approx \underbrace{2 \cdot K \cdot N}_{\text{权重，行数少时占主导}} \\
\text{算术强度} &\approx \frac{\text{FLOPs}}{\text{字节}} \approx \frac{2 \cdot M_e \cdot K \cdot N}{2 \cdot K \cdot N} = M_e \ \text{FLOPs / byte}
\end{aligned}
$$

![专家 GEMM 的算术强度](/diagrams/expert-gemm-arithmetic-intensity.svg)

$M_e$ 是 256 时，强度是 256，落在硬件拐点的附近；$M_e$ 是 32 时，强度只有 32，比拐点低一个数量级，GEMM 跑在访存受限的区域，算力利用率不到 15%。也就是说，纯 FSDP 下的专家层，花了一次很大的 all-gather 把全部专家参数凑齐，然后用很低的效率去算一堆很小的 GEMM。

EP 换一个切法，把专家均匀分给一组卡，$EP = 8$ 就是每张卡放八分之一的专家。参数不动了，token 自己过去。先一次 all-to-all 把每个 token 发到它要去的专家所在的卡（dispatch），算完再一次 all-to-all 把结果收回来（combine）。

收益有两方面。

计算上，每张卡处理的是整个 EP 组的 token，$M_e$ 平均变成原来的 8 倍，比如从 256 到 2000 上下，GEMM 大而少，落在算力受限的区域。

通信上，每次 all-to-all 每张卡发出的字节数，是 token 数、top-k、hidden 和每个元素字节数的乘积。以每卡 4096 个 token、top-4、hidden 4096 为例代入。

$$
\underbrace{4096}_{\text{每卡的 token 数}} \times \underbrace{4}_{\text{top-}k} \times \underbrace{4096}_{\text{hidden}} \times \underbrace{2}_{\text{bf16 每个元素的字节数}} = 134\,\text{MB}
$$

一层两次，共 268 MB。而 all-gather 一层的全部专家参数，以每个专家 2500 万参数、一层 60 个专家计，是 3 GB。

$$
\underbrace{2500\,\text{万}}_{\text{每个专家的参数}} \times \underbrace{60}_{\text{一层的专家数}} \times \underbrace{2}_{\text{bf16 每个元素的字节数}} = 3\,\text{GB}
$$

前向反向各一次，共 6 GB，和 all-to-all 差了二十多倍。同时每张卡常驻的专家参数降到八分之一，一次通信的对象也落到了通信库单次缓冲区装得下的范围，不必再为整层专家参数留一块临时的显存。

代价是 all-to-all 是一个同步点，这一层要等组里最慢的卡发完、算完。某个专家分到的 token 特别多，全组都陪着等。所以 EP 要和负载均衡一起考虑，路由怎么做、怎么在不加辅助损失的前提下把 token 摊匀，在 [稀疏 MoE 那篇](./sparse-moe-routing-and-load-balancing.md)里。

## 按序列切，CP

序列很长的时候，压力在激活上。每层的激活和 $L$ 成正比，注意力不开重计算时的中间结果和 $L^2$ 成正比，单卡的注意力计算量也和 $L^2$ 成正比。

CP 把一条序列的 token 均分给一组卡，每张卡只算自己那一段 token 的 query。但注意力要看全部的 key 和 value，所以 key 和 value 在卡之间轮转。每一轮，每张卡把手里的一块 key、value 发给下一张卡，同时收到上一张卡的一块，用自己这段 query 和收到的那块算一次部分注意力。轮转 $CP - 1$ 轮之后，每张卡都见过了全部的 key、value。

部分注意力怎么拼成完整的注意力，靠的是 online softmax。每张卡保存到目前为止的最大值 $m$、指数和 $l$ 和加权和 $o$，收到新的一块之后按下面的式子合并，下标 1、2 是先后两块。

$$
\begin{aligned}
m &= \max(m_1, m_2) \\
o &= \frac{e^{m_1 - m}\, l_1\, o_1 + e^{m_2 - m}\, l_2\, o_2}{\underbrace{e^{m_1 - m}\, l_1 + e^{m_2 - m}\, l_2}_{\text{合并后的指数和}}}
\end{aligned}
$$

两块的最大值不一样时，先把旧的指数和与加权和按 $e^{m_1 - m}$ 缩小，再加起来。

这和 FlashAttention 在显存里分块算 softmax 用的是同一个恒等式，只是分块从显存里搬到了卡之间。

通信上，每一轮每张卡发出 key、value 各 $L / CP$ 行，每行 hidden 个元素，bf16。轮转 $CP - 1$ 轮，每张卡一步的总字节数约是

$$
\begin{aligned}
&\underbrace{2}_{\substack{\text{key 和} \\ \text{value}}} \cdot \underbrace{\frac{L}{CP}}_{\text{每轮每卡发出的行数}} \cdot \underbrace{hidden}_{\text{每行的元素数}} \cdot \underbrace{2}_{\text{bf16 每个元素的字节数}} \cdot \underbrace{(CP - 1)}_{\text{轮数}} \\[6pt]
&= \frac{2 \cdot L \cdot hidden \cdot 2 \cdot (CP - 1)}{CP}
\end{aligned}
$$

这个式子里 $CP$ 只出现在最后那个因子里，$\frac{CP - 1}{CP}$ 趋近于 1。也就是说，把序列切给更多的卡，每张卡的计算量按比例下降，每张卡每步的通信量基本不变。CP 适合长序列，原因就在这里。

有一处细节要说。因果掩码下，序列靠前的 token 看得少，靠后的 token 看得多，直接按顺序均分，拿着序列尾部的卡要算的多得多。常见的做法是把序列切成 $2 \cdot CP$ 段，每张卡拿一段头部配一段尾部，让各卡的计算量持平。

## 三者怎么组合

三种切法各管一件事。FSDP 管参数、梯度和优化器状态放在哪，EP 管专家放在哪，一条序列由谁来算则交给 CP。一个常见的组合是 EP 放在机内，因为 all-to-all 和 KV 轮转都吃卡间的带宽；FSDP 可以跨机切非专家的参数和优化器状态；序列长的时候再叠 CP。

拿前面那个 200 亿参数的模型算一遍。假设 95% 在专家上，专家 190 亿，其余 10 亿。512 张卡，$EP = 8$，也就是 64 个 EP 组；专家之外的部分由全部 512 张卡用 FSDP 切，专家在组内先按 EP 分，再让 64 个组用 FSDP 切。每张卡上常驻的参数状态如下。

$$
\begin{aligned}
\text{非专家}\quad &10\,\text{亿} \times 16\ \text{字节} / 512 \approx 0.03\,\text{GB} \\[4pt]
\text{专家}\quad &190\,\text{亿} \times 16\ \text{字节} / 8 / 64 \approx 0.59\,\text{GB}
\end{aligned}
$$

320 GB 的参数状态，摊到每张卡是 0.6 GB 不到。剩下的显存留给激活、通信缓冲和临时的工作区，序列长度和微批次能开多大，就由这部分决定。

组合好之后，可以用一笔很简单的账估吞吐。

$$
\text{每秒 token 数} = \frac{\text{卡数} \times \text{每卡每步的 token 数}}{\text{步时}}
$$

1024 张卡，每卡每步 8192 个 token，步时 4 秒，代入是 $1024 \times 8192 / 4 \approx 210\,\text{万}$，一天约 0.18 万亿。反过来，知道一次训练要过多少 token，也就知道要跑几天。

还有一种切法没有列进来，张量并行（TP）。它把每一层里的权重矩阵本身切开，每张卡算一部分，一层里要做两次 all-reduce。它的通信量不随批次变大，消息小、次数多，吃的是延迟而不是带宽，所以只适合放在机内的高速互联上。模型不算特别大的时候，FSDP、EP、CP 三种够用；TP 要不要开，取决于单层的权重在切完之后还装不装得下。

规模上去之后，另一件要有的是监控。每一步看梯度范数和各个数据集上的 loss，每隔固定的步数离线跑一次自动评测。前者管的是训练有没有发散、有没有在某个数据集上跑偏，后者管的是指标有没有在无人察觉的时候被刷坏。数值问题在大规模训练里往往先在梯度范数上冒头，[数值对齐那篇](./fp-determinism-cross-hardware-alignment.md)讲的就是怎么查它。

## 三种切法对照

| | FSDP | EP | CP |
| --- | --- | --- | --- |
| 切什么 | 参数、梯度、优化器状态 | 专家 | 序列 |
| 通信 | all-gather × 2，reduce-scatter × 1 | all-to-all × 2 | 卡间轮转 key、value |
| 每步每卡的通信量 | 约 $3 \times$ 参数字节数 | 约 $2 \times \text{token 数} \times \text{top-}k \times \text{hidden} \times 2$ 字节 | 约 $2 \times L \times \text{hidden} \times 2$ 字节，和 $CP$ 基本无关 |
| 对付的瓶颈 | 参数放不下 | 专家 GEMM 太小 | 激活和注意力随长度涨 |
| 主要的坑 | 重计算粒度比 unit 粗 | 负载不均，全组等最慢的卡 | 因果掩码下各卡计算量不均 |

---

[← Back to Articles](./)
