# 一步训练的时间都花在哪，从 profile 出发看十项吞吐优化

*Published: December 7, 2026*

一个多模态 MoE 模型的主训练，一步四秒出头。前后做了十处优化，降到三秒。这十处单看都是零碎的工程活，换一个融合算子，调一个分块参数，把三次参数扫描合成一次。把它们放到同一张 profile 上看，各自对付的浪费才分得清楚。有的算子把时间花在搬数据上，有的算子本身不够快。步尾有一段在等通信，各卡之间还在等做得最慢的那一张。下面从 profile 讲起，把这几处的账逐个算清，再说对应的优化。数字是示意的，量级和当时一致。

![一步训练的时间分解](/diagrams/step-time-breakdown.svg)

## 先把一步拆开

优化之前先量。一份有用的 profile 要能回答三个问题。

- 一步里各类 kernel 各占多少时间。前向、反向、优化器要分开；非主干的部分（多模态训练里的 VAE 编码、ViT 提特征）也要单列，它们占时间，但不属于模型的 FLOPs。
- 有多少通信是暴露的。all-gather 和 reduce-scatter 如果被计算盖住了，不占步时；没盖住的那部分才占。
- 加速卡有多少时间在空等。kernel 之间的间隙、等数据、等最慢的卡，都算。

有了这三个数，再谈利用率。MFU 是模型的理论 FLOPs 除以步时和峰值算力的积。开了全量重计算，硬件实际多算一次前向，实际执行的 FLOPs 和理论值的比是 8 比 6，由此算出的叫 HFU。两个口径的推导在 [多模态联合训练那篇](./multimodal-training-infra-mask-scatter-fa3.md)里。这里只提醒一句，步时里如果有 VAE 编码这样的非模型时间，直接拿步时算出的利用率是被低估的，要先扣掉再比。拿示意的数算一下。步时 4.0 秒算出 21%，其中 0.3 秒是 VAE 编码，扣掉后是 22.7%；再乘 $4/3$ 是 HFU，30.3%。

$$
\begin{aligned}
\text{MFU} &= \frac{\text{模型的理论 FLOPs}}{\text{步时} \times \text{峰值算力}} = \underbrace{21\%}_{\text{步时 } 4.0\ \text{秒}} \\[8pt]
\text{扣掉 VAE 编码}\quad &21\% \times \frac{4.0}{4.0 - 0.3} \approx 22.7\% \\[8pt]
\text{HFU} &= \text{MFU} \times \frac{8}{6} \approx 22.7\% \times \frac{4}{3} \approx 30.3\%
\end{aligned}
$$

HFU 好看，但多出来的那四分之一来自重计算，不算效率。

## 算子把时间花在搬数据上

Transformer 里有一批算子的计算量很小，读写量很大。RMSNorm、SwiGLU 的激活部分、softmax 都属于这一类。判断方法是看算术强度。

$$
\text{算术强度} = \frac{\overbrace{\text{FLOPs}}^{\text{算子的计算量}}}{\underbrace{\text{读写的字节数}}_{\text{从显存读和写的总量}}}
$$

现代加速卡的峰值算力和显存带宽之比在 150 到 300 FLOPs/byte 之间（bf16）。一个算子的算术强度比这个数低得多，它就跑在访存受限的区域，算力再强也没用，唯一的办法是少读写。

以一次 RMSNorm 为例。输入是 `[L, D]` 的 bf16 张量，$L = 16384$，$D = 4096$，一份是 134 MB。拆开写的 eager 实现是几个独立的 kernel，算均值、算方差、归一化、乘缩放系数。每个 kernel 都要把整个张量从显存读一遍，再把结果写回去，前后约五趟，0.65 GB。融合成一个 kernel 之后，读一遍、写一遍，加上很小的权重，0.27 GB。在 3 TB/s 的显存带宽下，单次从 0.22 毫秒降到 0.09 毫秒。

$$
\begin{aligned}
\text{一份 bf16 张量}\quad &16384 \times 4096 \times 2\ \text{字节} = 134\ \text{MB} \\[6pt]
\text{eager}\quad &134\ \text{MB} \times \underbrace{4.85}_{\text{约五趟}} \approx 0.65\ \text{GB} \\[8pt]
\text{融合后}\quad &2 \times 134\ \text{MB} + \text{很小的权重} \approx 0.27\ \text{GB} \\[10pt]
\text{耗时}\quad &0.65\ \text{GB} \,/\, 3\ \text{TB/s} \approx 0.22\ \text{毫秒} \\[4pt]
\text{融合后耗时}\quad &0.27\ \text{GB} \,/\, 3\ \text{TB/s} \approx 0.09\ \text{毫秒}
\end{aligned}
$$

![融合前后的显存读写](/diagrams/fused-kernel-hbm-traffic.svg)

单次看着不多。但一层 Transformer 有两个 norm，前向一次、反向两三次，几十层下来一步就是几百次调用，省下的是几十毫秒。SwiGLU 同理。eager 实现先把 `silu(gate)` 的结果写回显存，再读出来和 `up` 相乘，中间张量 `[L, D_ff]` 多写一次、多读一次；融合之后一个 kernel 读完直接算。

这一类里收益最大的是分类头的交叉熵。词表十五万，$L = 16384$ 时 logits 是 `[16384, 152064]`，bf16 就有约 5 GB；eager 实现还要为 softmax 保留 fp32 的中间量，前向反向加起来峰值在 20 GB 以上。它逼着你把微批次调小，或者开更多重计算。Liger 的 Fused Linear Cross-Entropy 沿序列方向分块，每块算完 logits 立刻算 loss 和梯度，整张 logits 从不落地。分块数是一个要调的参数。块小，并行度高，但 kernel 启动的次数多；块大，显存峰值高。它换来的往往是把微批次开回去、把重计算关掉一部分，kernel 本身省下的这几毫秒还在其次。

## 算子本身不够快

这一类和访存无关，是 kernel 的实现质量。最典型的是注意力。FA2 在 Hopper 上吃不满算力，FA3 用上了 TMA 异步搬运、WGMMA 和 warp 的专职分工，这部分在 [FlashAttention-3 那篇](./flashattention-3-and-hopper-hardware-optimization.md)里。这里补一个常被忽略的参数 `seqused_k`。

变长打包把长短不一的样本装进定长序列，短样本之后要补 padding。注意力 kernel 默认不知道哪些是 padding，会老老实实算完。把每条序列的真实长度通过 `seqused_k` 传进去，kernel 就跳过 padding 的列。样本长短差得越多，这一项省得越多。

## 步尾在等通信

FSDP 的参数 all-gather 发生在前向和反向的过程中，可以用前一层的计算盖住。步尾不一样。梯度归约、EMA 更新、梯度范数的计算、MoE 路由偏置的更新，都发生在反向结束之后，后面没有任何计算可以用来盖住它们。

这里有三件事可以做。

**把扫参数的小操作合成一趟。** EMA、梯度范数、路由偏置更新，每一个都要把全部参数遍历一遍。分开做是三趟，每一趟都受限于显存带宽，而且彼此串行。合并之后只遍历一次。

**让步尾的通信和计算重叠。** 梯度的 reduce-scatter 可以按 FSDP unit 逐个发出，不用等所有梯度算完；它和优化器的计算、标量的通信可以交错进行。

FSDP 的工作方式和它的通信账在 [并行那篇](./fsdp-ep-cp-memory-and-communication-accounting.md)里。

**调 FSDP 的两个调度。** 一是让 LM head 单独成为一个 FSDP unit。FSDP 以 unit 为单位 all-gather 参数，LM head 的参数量大，混在别的 unit 里会让那次 all-gather 变大，它的完整参数也和别的参数挤在同一时刻的显存里。单独成组之后，它的 all-gather 可以单独预取，用完立刻切回分片。二是让末尾若干层在前向之后不 reshard。FSDP 默认在一层前向算完时就把 all-gather 来的完整参数丢掉，只留自己那一片，等反向到这一层再 all-gather 一次。对中间的层，这次通信可以被前面各层的反向计算盖住；但最后几层的反向紧跟着前向，中间没有计算可用。保留它们的完整参数直接进反向，省下一次 all-gather，代价是这几层参数的显存。PyTorch 的 FSDP 有一个 `reshard_after_forward` 参数就是管这个的，默认只对最后一个 unit 这样做；显存有余量时，可以手动扩大到末尾几层。

## 在等做得最慢的那张卡

数据并行下，所有卡各算一步的一部分，这一步的时长等于最慢的那张卡。各卡的活不一样多，快的卡做完就在等。

动态打包是为了让各卡的 token 数一样，把长短不一的样本装进定长的序列。但 token 数一样，计算量未必一样。旧的做法按 token 数计费，决定一条序列装多少样本。问题在于注意力的代价不是线性的。设一段因果前缀有 $P$ 个 token，第 $i$ 个 token 能看到 $i$ 个，一共 $P^2/2$ 对；设待生成的图像 token 有 $D$ 个，每个都要看到全部的 $P + D$ 个，一共 $D \cdot (P + D)$ 对。按这个重拟合代价函数。

$$
\begin{aligned}
\text{因果前缀}\quad &\sum_{i=1}^{P} i = \frac{P(P+1)}{2} \approx \frac{P^{2}}{2} \\[2pt]
&\quad \text{第 } i \text{ 个 token 能看到 } i \text{ 个} \\[8pt]
\text{图像 token}\quad &D \cdot (P + D) \\[2pt]
&\quad \text{每个都要看到全部的 } P + D \text{ 个} \\[8pt]
\text{cost} &= a \cdot \sum \frac{P^{2}}{2} + b \cdot \sum D \cdot (P + D)
\end{aligned}
$$

系数 $a$、$b$ 在训练里拟合出来。之后各条序列按注意力真正要算的可见 token 对计费，装出来的实际计算量更接近，各卡步时的方差随之下降。这一项不改动任何 kernel，改的是装包的规则。多机训练里，等最慢的卡的时间往往是步时里不小的一块，所以它值得做。

## 再量一次，瓶颈换了

第一轮优化之后再量一次，注意力不再是排在第一的项，MoE 的 grouped GEMM 成了最大的那块。每层有几十个专家，每个专家做一组 GEMM，而每个专家分到的 token 数由路由决定，又小又不均匀。

把专家的 GEMM 按形状分成两类，可以看出问题在哪。设某个专家分到 $M_e$ 个 token。

$$
\begin{aligned}
\text{前向}\quad &Y = X \cdot W \\[-2pt]
&[M_e \times K] \cdot [K \times N] \ \longrightarrow\ M_e \times N \\[8pt]
\text{反向}\quad &dX = dY \cdot W^{\mathsf{T}} \\[-2pt]
&[M_e \times N] \cdot [N \times K] \ \longrightarrow\ M_e \times K \\[8pt]
\text{反向}\quad &dW = X^{\mathsf{T}} \cdot dY \\[-2pt]
&[K \times M_e] \cdot [M_e \times N] \ \longrightarrow\ K \times N
\end{aligned}
$$

其中 $X$ 是分到这个专家的 token，形状是 $[M_e \times K]$，$W$ 是专家的权重，形状是 $[K \times N]$。$Y$ 是前向的输出，$dX$、$dY$、$dW$ 是反向的梯度。

![专家 GEMM 的三种形状](/diagrams/moe-gemm-shapes.svg)

前两种 GEMM 的输出行数是 $M_e$，每个专家都不一样，而且很小。加速卡按 tile（比如 $128 \times 128$）划分输出，$M_e$ 是 150 时，最后一个 tile 只填了一小半；$M_e$ 是 30 时，一个 tile 只填了不到四分之一。第三种 GEMM 是权重的梯度，输出是 $K \times N$，对所有专家都一样，只有归约维 $M_e$ 在变，每个 tile 都是满的。profile 上的数字和这个分析对得上，权重梯度那一组单个算子的 MFU 在 50% 以上，激活侧的两组低得多。

对策是换融合的 MoE 后端，把几十个小 GEMM 合并成 grouped GEMM，并按形状自动调优 tile。试过的几个后端，收益从 2% 到 20% 不等，有一个还省显存，把可开的序列长度提到了 64k。

## 收益是叠乘的

十项优化，单项的收益大多在 1% 到 8% 之间，合起来有 30%。收益是叠乘的。

$$
\begin{aligned}
&\underbrace{(1 - 0.03) \times (1 - 0.05) \times \cdots \times (1 - 0.02)}_{\text{剩下的时间逐项相乘}} \approx 0.70 \\[8pt]
&1 - 0.70 = 0.30 \qquad \text{合起来有 } 30\%
\end{aligned}
$$

这也决定了顺序，先做大的。每做完一项，剩下的时间变少，下一项的相对收益按新的基数算。另外，单项在离线测试里的收益，加到真实训练里常常要打折，因为它原来可能被别的瓶颈盖住。所以每做几项就回到端到端的步时上看一眼，单项的数字不能直接相加。

还有一类改动不缩短步时，但必须做，RoPE 改用 fp32 计算。bf16 只有 8 位有效数字，位置索引在 1000 附近相邻两个可表示的数相差 4，在 4000 附近相差 16。旋转位置编码要用位置索引去乘频率，再算 cos 和 sin，中间结果落在 bf16 上，长序列的角度误差就不能忽略。把这一段改成 fp32，再配上融合的 kernel，速度不掉。它是数值项。放在这里讲，是因为它在 profile 上同样表现为一个小算子，很容易被顺手改坏。

还有一件事排在所有优化之前，确认框架的版本。一次框架的小版本升级，就让多机训练的步时降了三分之一。这类收益不需要任何工程，只需要在动手之前看一眼版本号。

## 十项优化一览

十项优化按类别归在一起。

| 类别 | 优化项 |
| --- | --- |
| 搬数据 | 融合的 RMSNorm；融合的 SwiGLU；分块的 Fused Linear Cross-Entropy |
| 算子效率 | FA2 换 FA3，用 `seqused_k` 跳过 padding |
| 等通信和步尾 | EMA、梯度范数、路由偏置的更新合成一趟；步尾的通信和计算重叠；LM head 单独成 FSDP unit；末尾几层前向后不 reshard |
| 等最慢的卡 | 动态打包的代价函数按可见 token 对重拟合 |
| 数值（不计入提速） | RoPE 用 fp32 计算 |

---

[← Back to Articles](./)
