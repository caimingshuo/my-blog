# 稀疏 MoE 架构笔记，Top-K 路由、无辅助损失负载均衡与 Expert Parallelism

*Published: August 15, 2026*

训稀疏 MoE（Mixture of Experts）模型时，有一个反直觉的实验现象。原本模型的路由分布略微不均，几张卡偏忙、几张卡偏闲。按照教科书做法调大经典的负载均衡辅助损失（Auxiliary Load Balancing Loss）权重之后，监控面板上各卡的专家利用率拉平到 99%，训练吞吐好看了不少。可是一跑下游评测和验证集困惑度，模型效果比之前那个不那么均衡的版本更差。

为什么硬件更均衡了，模型却变笨了？把辅助损失的梯度公式、无辅助损失控制律，以及 Expert Parallelism 在 GPU 上的 Roofline 算术强度账放在一起看，就能看清稀疏 MoE 里算法和系统上的取舍。

![稀疏 MoE 路由与 Expert Parallelism 通信流](/diagrams/sparse-moe-ep-flow.svg)

## 从稠密 FFN 到细粒度稀疏 MoE，把知识容量和单步算力拆开

标准稠密 Transformer 的扩容路线很吃力。想要模型多装点世界知识，只能把隐藏维度和 FFN 宽度一路拉大，代价是每一个 token 前向都要把整张参数表完整乘一遍，FLOPs 随着参数量线性增长。稀疏 MoE 做的事情，是把总参数量（容量）和单 token 激活参数量（算力）拆开，把 FFN 替换成 $N$ 个独立的专家网络和一个很轻量的线性路由器。

```
输入 token x ──► Router (Linear + Softmax/Sigmoid) ──► 选出得分最高的 Top-K 个专家
                                                    ──► 加权求和 y = Σ_{i ∈ Top-K} g_i * E_i(x)
```

近两年以 DeepSeekMoE 等公开架构为代表的演进，把这套经典做法往前推进了两步。

第一是细粒度专家切分（Fine-grained Experts）。早期 MoE（如 Mixtral）偏好粗粒度设计，例如 $N = 8$ 个大专家里每次选 $K = 2$ 个，激活宽度为 $2 \cdot d_{\text{ff}}$。细粒度切分把每个专家的中间维度缩小到原来的 $1/4$，同时把专家总数翻 8 倍、激活个数翻 4 倍，变成 $N = 64$ 选 $K = 8$（或者更大规模的 $256$ 选 $8$）。算一下单 token 的激活算力，

$$
\underbrace{8}_{\text{激活的专家个数}} \cdot \underbrace{\frac{d_{\text{ff}}}{4}}_{\text{每个专家的中间维}} = 2 \cdot d_{\text{ff}}
$$

其中 $d_{\text{ff}}$ 是粗粒度时每个专家的中间维。激活 FLOPs 和原来一样。再算一下专家的组合数，从 $n$ 个专家里选 $k$ 个有 $C(n, k)$ 种选法。

$$
\begin{aligned}
\text{粗粒度（8 选 2）}\quad C(8, 2) &= 28 \ \text{种专家组合} \\
\text{细粒度（64 选 8）}\quad C(64, 8) &\approx 4.43 \times 10^9 \ \text{种}
\end{aligned}
$$

单步计算量完全相同，可选的专家组合数多了超过 1.5 亿倍。模型可以按需给每一个 token 拼装不同领域的细微能力，不用再拿粗糙的整块大矩阵去凑。

第二是共享专家隔离（Shared Experts）。如果没有共享专家，所有 token 都会用到的通用共性知识（比如常见句法连接词、标点符号、基础视觉边缘特征）会被迫重复存储在几十个不同的路由专家里，既浪费参数容量，又稀释了专家的专业化程度。划出一两个始终对所有 token 激活的共享专家，专门存这些各处都要用的通用知识，路由专家就能专心做领域或模态特化。

## 辅助损失为什么会帮倒忙，对比无辅助损失负载均衡

放任路由器自由训练，必然会出现路由坍缩（Routing Collapse）的马太效应。初始化稍微占优的少数专家拿到更多 token，获得更多梯度更新，拟合得更好，于是路由器更爱把 token 送给它们。最终少数热门专家包揽绝大部分流量，其余专家闲置，在分布式集群上直接引发严重的长尾卡顿。

从 GShard 到 Switch Transformer，最经典的解法是在总损失里叠一项负载均衡辅助损失。

$$
L_{\text{total}} = L_{\text{main}} + \underbrace{\alpha \cdot N \cdot \sum_{i=1}^{N} f_i \cdot P_i}_{\text{负载均衡辅助损失 } L_{\text{aux}}}
$$

其中

$$
\begin{aligned}
f_i &= \frac{1}{T \cdot K} \sum_{t=1}^{T} \mathbf{1}\left[ i \in \mathrm{TopK}(x_t) \right] \\
P_i &= \frac{1}{T} \sum_{t=1}^{T} p_{t,i}
\end{aligned}
$$

$f_i$ 是当前批次实际分到专家 $i$ 的 token 比例，$P_i$ 是路由器分给专家 $i$ 的平均概率。$T$ 是一个批次里的 token 数，$K$ 是每个 token 去的专家个数，$x_t$ 是第 $t$ 个 token，$p_{t,i}$ 是路由器分给它的概率，$\mathbf{1}[\cdot]$ 是指示函数。由柯西-施瓦茨不等式可知，在 $\sum_{i=1}^{N} f_i = 1$ 且 $\sum_{i=1}^{N} P_i = 1$ 的约束下，当且仅当所有专家完全均匀（$f_i = P_i = 1/N$）时，求和项取到最小值 $1/N$（乘以 $N$ 后为 $1$）。

$$
\begin{aligned}
\sum_{i=1}^{N} f_i \cdot P_i &= \sum_{i=1}^{N} \frac{1}{N} \cdot \frac{1}{N} \\
&= N \cdot \frac{1}{N^2} = \frac{1}{N} && \text{代入 } f_i = P_i = 1/N \\
N \cdot \sum_{i=1}^{N} f_i \cdot P_i &= 1 && \text{乘以 } N
\end{aligned}
$$

问题出在反向传播的梯度方向上。$f_i$ 是不可导的指示函数，辅助损失的梯度全部经由 $P_i$ 直接作用在路由器权重 $W_r$ 上。

$$
\begin{aligned}
\frac{\partial L_{\text{aux}}}{\partial P_i} &= \frac{\partial}{\partial P_i} \left( \alpha \cdot N \cdot \sum_{j=1}^{N} f_j \cdot P_j \right) \\
&= \alpha \cdot N \cdot f_i && \text{只有 } P_i \text{ 可导}
\end{aligned}
$$

看这个梯度项的作用。假设某一个微批次恰好以代码或数学文本为主，其中大量 token 本来就应该交给代码专家处理，导致该专家的临时负载达到平均值的 3 倍（$f_i = 3/N$）。此时

$$
\frac{\partial L_{\text{aux}}}{\partial P_i} = \alpha \cdot N \cdot f_i = \alpha \cdot N \cdot \frac{3}{N} = 3\alpha
$$

这个梯度会对这个批次里的每一个 token 都施加负梯度，把代码专家的路由概率往下压。主任务损失 $L_{\text{main}}$ 把代码 token 往代码专家里推，$L_{\text{aux}}$ 却为了凑齐一个批次级的均匀直方图，把它们往不擅长的文学或翻译专家里塞。系数 $\alpha$ 设小了压不住坍缩，设大了就在每一步持续干扰主任务梯度。开头说的专家利用率拉平之后验证困惑度反而变差，根源就在这里。

无辅助损失负载均衡（Auxiliary-Loss-Free Balancing）的做法是直接删掉干扰梯度的 $L_{\text{aux}}$，改为给每个专家维护一个完全不参与反向传播的动态偏置项 $b_i$。做 Top-K 选择时，把偏置加到原始路由亲和度 $s_{t,i}$ 上决定选谁。计算专家输出的加权时，依然只用原始亲和度 $s_{t,i}$。

$$
\begin{aligned}
&\text{Top-K 路由选择} && \mathrm{indices} = \mathrm{TopK}(s_{t,i} + b_i) \\
&\text{专家加权求和} && y_t = \sum_{i \in \mathrm{indices}} g(s_{t,i}) \cdot E_i(x_t) \\
&\text{无梯度偏置更新} && \text{统计本步各专家负载 } \mathrm{load}_i \\
&\text{若 } \mathrm{load}_i > \mathrm{avg}_{\text{load}}\text{，则} && b_i \leftarrow b_i - \gamma \\
&\text{若 } \mathrm{load}_i < \mathrm{avg}_{\text{load}}\text{，则} && b_i \leftarrow b_i + \gamma
\end{aligned}
$$

其中 $E_i(x_t)$ 是专家 $i$ 对第 $t$ 个 token 的输出，$g(\cdot)$ 把原始亲和度变成加权用的权重，$\mathrm{load}_i$ 是本步各专家的负载，$\mathrm{avg}_{\text{load}}$ 是它们的平均值，$\gamma$ 是每次加减的量。

这套机制相当于一个慢速积分控制器，控制量加在选专家的阈值上。专家过载了，就把它的门槛调高一点（$b_i$ 减小）。专家吃不饱，就把门槛调低一点（$b_i$ 增大）。$b_i$ 上没有任何梯度流向主网络，路由权重 $W_r$ 和所有专家参数接收到的都是 100% 的主任务梯度。工程上，为了防止单条超长序列内部出现极端偏斜，有时还会保留一个很弱的序列级平衡项（权重在 $10^{-4}$ 级别，比传统 $L_{\text{aux}}$ 小两个数量级），兼顾吞吐与收敛质量。

顺便提一条曾经很火、但最终在大语言模型里落选的路线，Expert-Choice Routing（专家选 token）。Top-K 路由是每个 token 挑专家，Expert-Choice 把方向反过来，让每个专家在当前批次里挑得分最高的固定数量 $C$ 个 token。这样做一步就实现了 100% 的硬件均衡，不需要辅助损失，也不需要动态偏置。它在自回归语言模型里有一个硬伤，因果信息泄漏。为了凑齐固定容量 $C$，专家必须通览整个序列里的所有 token 打分排名，前面第 10 个 token 能不能被选进某个专家，取决于后面第 1000 个未来 token 的得分高低。推理阶段逐个 token 自回归生成时根本没有未来 token 可供排序，训练和推理的分布就不一致了。所以在大规模自回归与多模态基座里，Token-Choice 搭配无辅助损失动态偏置依然是无可替代的主流。

除了负载均衡本身，路由器激活函数的选择也有一个容易出错的数值细节，Softmax 路由与 Sigmoid 路由的差异。传统 MoE 对路由器输出 $z \in \mathbb{R}^N$ 先做 Softmax 再选 Top-K。当专家总数 $N$ 扩大到 $128$ 或 $256$ 时，Softmax 的分母把所有专家绑在零和竞争里，哪怕专家 A 和专家 B 都极其适合当前 token，抬高 A 的 logit 也必然压低 B 的概率。同时一旦少数 logit 漂大，$\exp(z_i)$ 极易在 `bf16` 下溢或上溢，训练不得不额外叠加一项 Router Z-Loss。

$$
L_z = \frac{1}{T} \sum_{t=1}^{T} \left( \log \sum_{i=1}^{N} \exp(z_{t,i}) \right)^2
$$

其中 $L_z$ 是 Router Z-Loss，$z_{t,i}$ 是路由器给第 $t$ 个 token 打给专家 $i$ 的 logit。

它用来把 logits 的整体漂移压在零附近。改用 Sigmoid 亲和度，再对选中的 Top-K 做局部归一化

$$
\begin{aligned}
s_{t,i} &= \operatorname{sigmoid}(z_{t,i}) \\
g_{t,i} &= \frac{s_{t,i}}{\sum_{j \in \text{Top-K}} s_{t,j}}
\end{aligned}
$$

其中 $g_{t,i}$ 是专家 $i$ 在第 $t$ 个 token 的加权和里占的权重。每个专家打分彼此解耦。这样既消除了大词表那种 Softmax 零和竞争，又让动态偏置 $b_i$ 调节起来更线性、更可控。

## Expert Parallelism 与小 `M` 矩阵乘的 Roofline 算术强度

MoE 总参数跨过百亿乃至数千亿时，单张卡装不下全部专家，分布式训练必须引入 Expert Parallelism（EP），把 $N$ 个专家均匀切分到不同计算卡上。一个 MoE 层的前向标准执行流包含三步。

1. **Dispatch（All-to-All）**，各卡根据路由结果，通过全对全通信把本地 token 发送到目标专家所在的卡；
2. **Local Grouped GEMM**，每张卡把收到的变长 token 按目标专家分组，执行本地分组矩阵乘法；
3. **Combine（All-to-All）**，计算完成后再通过一次全对全通信把结果发回原卡并做加权合并。

EP 调优里容易被低估的性能问题，除了跨节点 `All-to-All` 通信延迟，就是细粒度切分带来的小 $M$ 矩阵乘的 Roofline 问题。下面直接算一笔硬件算术强度账。

设本地某个专家在这一步收到了 $M$ 个 token，隐藏维度为 $K$，专家中间维度为 $N$，计算和存储全部采用 `bf16`（2 字节）。一次前向矩阵乘 $(M, K) \times (K, N)$ 的计算量是 $2 \cdot M \cdot K \cdot N$ FLOPs；而从 HBM 搬运的数据量（读权重 $K \times N$、读输入 $M \times K$、写输出 $M \times N$）大约是 $2 \cdot (K \cdot N + M \cdot K + M \cdot N)$ 字节。两式相除，算术强度（Arithmetic Intensity）如下。

$$
\begin{aligned}
\mathrm{AI} &= \frac{2 \cdot M \cdot K \cdot N}{2 \cdot (K \cdot N + M \cdot K + M \cdot N)} && \text{两式相除} \\
&= \frac{M \cdot K \cdot N}{K \cdot N + M \cdot K + M \cdot N} && \text{约去 } 2 \\
&= \frac{M}{1 + M / N + M / K} && \text{分子分母同除以 } K \cdot N
\end{aligned}
$$

代一组真实的细粒度 MoE 维度进去算。假设模型有 $256$ 个路由专家、每次激活 `Top-8`，单专家隐藏维 $K = 4096$、中间维 $N = 1536$。如果单卡本地微批次有 $1024$ 个 token，均摊到 $256$ 个专家上，每个专家平均收到的 token 数只有下面这个值。

$$
M = \frac{\underbrace{1024}_{\text{每卡的 token 数}} \times \underbrace{8}_{\text{每个 token 的专家数}}}{\underbrace{256}_{\text{路由专家数}}} = 32
$$

代回算术强度公式。

$$
\begin{aligned}
\mathrm{AI} &= \frac{M}{1 + M / N + M / K} \\
&= \frac{32}{1 + 32 / 1536 + 32 / 4096} \approx 31.1 \ \text{FLOPs/Byte}
\end{aligned}
$$

再对比一下现代高性能 GPU 在 `bf16` 下的计算-带宽拐点（Roofline Ridge Point）。拐点是算力除以带宽，以 $\sim 989\ \text{TFLOPS}$ 算力和 $3.35\ \text{TB/s}$ HBM 带宽为例，

$$
\frac{\text{算力}}{\text{带宽}} = \frac{989\ \text{TFLOPS}}{3.35\ \text{TB/s}} \approx 295\ \text{FLOPs/Byte}
$$

$31.1$ 只有拐点的 10.5%。也就是说，如果单专家收到的 token 数 $M$ 太小，哪怕专家权重全在 Tensor Core 上算，GPU 也有接近 90% 的时间在等 HBM 把专家权重搬进片上缓存，纸面上省下来的稀疏算力都被内存带宽限制吃掉了。

如果工程实现再用 Python 循环给本地 8 个专家逐个发射小 GEMM，算子启动延迟和 SM 波次量化还会让利用率更差。成熟的 EP 训练栈要在算子、拓扑和路由三层一起下功夫。

- **算子侧采用融合 Grouped GEMM**，通过单个持久化核函数同时调度多个变长小矩阵块，用满全部 SM，并支持无丢弃的 Dropless 计算（MegaBlocks 思路），避免传统固定容量因子 `Capacity Factor`（如 $C = 1.25$）要么丢弃溢出 token 损精度、要么补零算空矩阵费算力的两难；
- **并行侧做通信-计算重叠（Overlap）**，把微批次劈成两半做双流乒乓流水，把 `All-to-All` 的 Dispatch 和 Combine 通信时间藏在注意力层与共享专家的计算时间后面；
- **跨节点路由加设备受限约束（Device-Limited Routing）**，当 EP 跨越多个物理节点（机间 RDMA 带宽远低于机内 NVLink）时，在 Top-K 选择前先按节点聚合得分，限制每个 token 最多发往 $M_{\text{dev}}$ 个节点（例如最多 4 个节点），直接给跨机 `All-to-All` 流量封顶。

无辅助损失路由和 Sigmoid 亲和度是算法一侧的事，Grouped GEMM、通信重叠和设备受限路由是系统一侧的事，两边配合好，稀疏 MoE 才能把参数和算力的解耦从纸面落到集群上，换来线性扩展。

---

[← Back to Articles](./)
