# FlashAttention-3 笔记，从算法融合讲到 Hopper 硬件异步流水线

*Published: November 26, 2026*

做大模型的人大多能背出 FlashAttention 为什么快。它通过分块（Tiling）和 Online Softmax，把 $N \times N$ 的注意力矩阵留在片上 SRAM 里，不再反复写回 HBM，访存复杂度从平方级降到了线性级，注意力算子也从 Memory-Bound 变成了 Compute-Bound。可是 FlashAttention-2 在 A100（Ampere）上已经打磨得很熟，直接搬到 H100（Hopper）上跑，它在 BF16 下实测的算力利用率（MFU）往往只有 35% 到 40% 左右。一块标称接近 1000 TFLOPS 的 GPU，跑 Transformer 最核心的注意力算子时，有一大半时间 Tensor Core 是闲着的。

明明已经算力受限，H100 的算力为什么还是用不满？原因要到 Hopper 微架构的一组硬件算力配比里去找。

![FA2 同步串行与 FA3 Hopper 异步流水线对比](/diagrams/fa3-hopper-pipeline.svg)

## H100 的硬件算力配比和单个分块的耗时

H100 SXM5 的微架构规格里有一组对比数字。

- **BF16 Tensor Core**（通过 Hopper 新的 WGMMA 指令），全卡峰值算力 $\sim 989$ TFLOPS（均摊到 132 个 SM，单 SM 约 $7.49\,\text{TFLOPS}$）；
- **FP8 Tensor Core**，全卡峰值算力翻倍到 $\sim 1979$ TFLOPS；
- **特殊函数单元**（MUFU / SFU，负责 `exp2`、倒数、平方根等非矩阵运算），每个 SM 每周期只能发射 16 条 SFU 指令，在 $\sim 1.83$ GHz 主频下，全卡峰值吞吐只有大约 $\sim 3.9$ TFLOPS（单 SM 约 $29.5\,\text{GFLOPS}$）。

Tensor Core 和 MUFU 之间，硬件吞吐差了 $\sim 250$ 倍。把真实的数字代进去算一笔墙钟时间，Softmax 的耗时和 $Q K^{T}$ 矩阵乘几乎一样长，尽管它的计算量是 $O(N^{2})$，比矩阵乘的 $O(N^{2} d)$ 少了一个头维度 $d$ 的因子。按复杂度看，它常被当成顺手算一下的小操作。

取一个典型的分块尺寸，$B_r = 128$（Query 块大小）、$B_c = 128$（Key/Value 块大小）、头维度 $d = 128$，精度 BF16。在单个 SM 上逐项估算这个分块迭代的理想耗时。

$$
\begin{aligned}
&\text{1. } Q K^{T}\ \text{矩阵乘（Tensor Core / WGMMA）} \\[4pt]
\text{FLOPs} &= 2 \cdot \underbrace{B_r \cdot B_c}_{\text{输出元素的个数}} \cdot d \\
&= 2 \times 128 \times 128 \times 128 = 4{,}194{,}304 \approx 4.19\,\text{MFLOPs} && \text{代入} \\[4pt]
\text{单 SM 理想耗时} &\approx \frac{4.19\,\text{MFLOPs}}{\underbrace{7.49\,\text{TFLOPS}}_{\text{单 SM 的峰值算力}}} \approx 0.56\,\mu\text{s} \\[10pt]
&\text{2. Softmax 中的 }\ \exp_2\ \text{运算（MUFU / SFU）} \\[4pt]
\text{操作数} &= B_r \cdot B_c = 128 \times 128 = 16{,}384 && \text{次指数运算} \\[4pt]
\text{单 SM 理想耗时} &\approx \frac{16{,}384}{\underbrace{29.5\,\text{GFLOPS}}_{\text{单 SM 的峰值吞吐}}} \approx 0.55\,\mu\text{s} \\[10pt]
&\text{3. } P V\ \text{矩阵乘（Tensor Core / WGMMA）} \\[4pt]
\text{FLOPs} &= 2 \cdot B_r \cdot B_c \cdot d = 4.19\,\text{MFLOPs} \\
\text{单 SM 理想耗时} &\approx 0.56\,\mu\text{s}
\end{aligned}
$$

矩阵乘里每个输出元素要做 $2 \times d = 2 \times 128 = 256$ 次浮点运算，Softmax 对每个元素只做一次指数运算，两者的次数之比正好和硬件算力比 $\sim 250$ 重合。在 $d = 128$ 时，Softmax 指数计算和一次 $Q K^{T}$ 矩阵乘花的时间分别是 $0.55\,\mu\text{s}$ 和 $0.56\,\mu\text{s}$。换到 $d = 64$ 的模型，Softmax 的耗时是 $Q K^{T}$ 的两倍。

再看 FlashAttention-2 的执行逻辑，就能看出它为什么用不满 H100。先复习一下 FlashAttention 核心的 Online Softmax 单步递推（当前处理第 $j$ 块 K/V）。

$$
\begin{aligned}
S_j &= Q_i K_j^{T} && \text{形状 } [B_r, B_c]\text{，WGMMA} \\
m_{\text{new}} &= \max\left( m_{\text{old}},\ \operatorname{rowmax}\left( S_j \right) \right) && \text{形状 } [B_r]\text{，标量比较} \\
P_j &= \exp_2\left( \left( S_j - m_{\text{new}} \right) \cdot \log_2 e \right) && \text{形状 } [B_r, B_c]\text{，MUFU，极慢} \\
l_{\text{new}} &= \exp_2\left( \left( m_{\text{old}} - m_{\text{new}} \right) \cdot \log_2 e \right) \cdot l_{\text{old}} + \operatorname{rowsum}\left( P_j \right) \\
O_{\text{new}} &= \operatorname{diag}\left( \exp_2\left( \left( m_{\text{old}} - m_{\text{new}} \right) \cdot \log_2 e \right) \right) \cdot O_{\text{old}} + P_j V_j && \text{缩放，WGMMA}
\end{aligned}
$$

其中 $Q_i$ 是第 $i$ 块 Query，$K_j$、$V_j$ 是第 $j$ 块 Key 和 Value，$S_j$ 是这一块的中间分数，$P_j$ 是取指数之后的分数，$m$ 是逐行累积的最大值，$l$ 是逐行累积的指数和，$O$ 是输出的累加器，下标 old 和 new 是这一块处理前后的值。

FlashAttention-2 是按 Ampere（A100）时代的同步串行方式写的。同一个线程束按顺序发出异步拷贝，把 K/V 从 HBM 拉进 SRAM，等数据齐了，驱动 Tensor Core 算 $S_j = Q_i K_j^{T}$。等矩阵乘出了结果，再把寄存器里的 $S_j$ 交给 MUFU 算 `exp2`、归约 `rowsum`，顺便把 FP32 的 $P_j$ 转回 BF16。这些都做完，Tensor Core 才去算 $P_j V_j$。

算一下这笔串行总时间。仅仅计算部分就要 $0.56 + 0.55 + 0.56 = 1.67\,\mu\text{s}$，其中 Tensor Core 实际干活的时间只占 $1.12\,\mu\text{s}$。再叠加 $O_{\text{old}}$ 的 FP32 缩放、类型转换、HBM 访存等待和线程块内同步开销，Tensor Core 有一多半时间都在等 MUFU 和访存，利用率掉到 35% 到 40% 并不奇怪。

## FlashAttention-3 的异步流水线重构

FlashAttention-3（Shah et al., NeurIPS 2024）没有改动注意力机制的任何一个数学符号。它针对 Hopper 微架构把内核改写成异步流水线，核心是三项配合在一起的硬件技术。

### 第一项 Producer-Consumer 异步分工、TMA 与动态寄存器重分配

在 Hopper 之前，GPU 把数据从 HBM 搬进 Shared Memory，需要大量普通计算线程去算地址、做越界判断、发射访存指令，既占指令槽又占寄存器。Hopper 专门加了一块硬件引擎，叫做 TMA（Tensor Memory Accelerator）。只需要 1 个线程发一条多维张量描述符指令，TMA 就会在后台把整块 `[B_c, d]` 的 K 或 V 从 HBM 搬进 Shared Memory，顺带处理非对齐边界的零填充，完成后自动更新硬件屏障（`mbarrier`）。

利用 TMA，FA3 把同一个 Thread Block 里的 Warp 拆成两个专职角色（Warp Specialization），不再让所有 Warp 一起干所有活。

- **Producer Warps**（通常只需 1 个 Warpgroup），完全不做矩阵乘和 Softmax，专职盯着片上环形缓冲区（Ring Buffer）的 `mbarrier`，提前把未来几轮的 K/V 异步预取进来；
- **Consumer Warpgroups**（通常 2 个 Warpgroup，每个 128 线程），完全不用管地址计算和 HBM 访存，只管从已经就绪的 SRAM 缓冲区里取数据，交给异步的 WGMMA 指令和 MUFU。

Hopper 上还有一项 FA3 用到的功能，动态寄存器重分配（`setmaxnreg`）。GPU 每个 SM 的寄存器文件总量是固定的（65,536 个 32-bit 寄存器）。传统内核里所有线程必须均分寄存器，计算线程经常寄存器不够用，溢出到本地内存（Register Spilling）。FA3 在内核启动后，让活少的 Producer Warp 把自己的寄存器上限降下来（比如每线程只保留 24 到 40 个），省出来的寄存器分给 Consumer Warpgroup（每线程可以分到 $\sim 232$ 个），累加器 $O$ 和中间分数 $S$ 就能一直待在寄存器文件里，不再溢出到本地内存。

### 第二项 Warpgroup Ping-Pong 交错调度与块内双阶段重叠

搬数据等计算的问题解决之后，剩下的是 Tensor Core 等 MUFU 的 250 倍差距。前面算出，单个分块的 GEMM 时间和 Softmax 时间差不多长，而且它们在芯片上是两套独立的电路。FA3 让两个 Consumer Warpgroup 交错使用这两套电路，这就是 Ping-Pong Scheduling。

两个 Consumer Warpgroup（WG 1 和 WG 2）各自负责不同的 Query 分块 $Q_1$ 和 $Q_2$，在时间轴上错开半个节拍，通过显式硬件屏障协调资源占用。

```
时间轴 ──►
Warpgroup 1 (Q_1): [ WGMMA: Q1·K^T ] ──► [ MUFU: Softmax ] ──► [ WGMMA: P1·V ] ──► [ MUFU: Softmax ]
Warpgroup 2 (Q_2): [ MUFU: Softmax ] ──► [ WGMMA: Q2·K^T ] ──► [ MUFU: Softmax ] ──► [ WGMMA: P2·V ]
                     ▲ Tensor Core 满载    ▲ Tensor Core 满载    ▲ Tensor Core 满载
```

WG 1 在 Tensor Core 上执行 WGMMA 时，WG 2 在 MUFU 上算自己上一轮的 `exp2` 和归约。下一拍两者互换。只要这两个阶段的耗时大致匹配，Tensor Core 就几乎不会有空泡。

在单个 Warpgroup 内部，FA3 还做了 2-stage GEMM-Softmax 细粒度流水线。Hopper 的 WGMMA 本身是异步发射的。Warpgroup 可以先把上一轮 $P_{j-1} \cdot V_{j-1}$ 矩阵乘发出去，Tensor Core 在后台算乘加，前台同时用 MUFU 算当前轮 $S_j$ 的 Softmax。只要在最后合并进累加器 $O$ 之前，等上一轮 WGMMA 写完就行。

算一下流水线重叠后的理想耗时。原本串行需要 $\sim 1.67\,\mu\text{s}$ 的单块计算，Softmax 的 $0.55\,\mu\text{s}$ 和相邻的 WGMMA 重叠掉了，有效周期回到 $\sim 1.12\,\mu\text{s}$，接近纯 Tensor Core 耗时。实测中，只靠 TMA 异步预取和 Ping-Pong 调度，FA3 就把 H100 上 BF16 注意力的实际吞吐从 FA2 的三百多 TFLOPS 推到了 $\sim 740$ TFLOPS，峰值利用率 75% 左右。

### 第三项 Block-wise FP8 与 Hadamard 非相干处理

Hopper 的 FP8 Tensor Core 峰值算力有 $\sim 1979$ TFLOPS。FA3 要用上它，得先处理低精度量化里最大的障碍，通道离群值（Outliers）。

H100 的 `FP8 E4M3` 格式只有 1 位符号、4 位指数、3 位尾数（最大表示值 448），动态范围和尾数精度都远不如 BF16。真实的大模型里，$Q$ 和 $K$ 的少数几个特征通道经常出现比均值大出几十倍的尖峰。如果直接对整块张量做量化，缩放因子会被这几个尖峰撑得极大，其余 95% 正常通道的数值全部被四舍五入成 0，注意力分布就失真了。

FA3 的做法是非相干处理（Incoherent Processing）。它用到一个线性代数性质。对于任意正交矩阵 $M$（满足 $M M^{T} = I$），向量内积在正交变换下不变。

$$
\begin{aligned}
Q K^{T} &= (Q M)(K M)^{T} \\
&= Q\, \underbrace{M M^{T}}_{= \, I}\, K^{T} && \text{展开转置} \\
&= Q K^{T} && \text{代入 } M M^{T} = I
\end{aligned}
$$

FA3 选用的正交变换是带随机符号翻转的快速 Walsh-Hadamard 变换 $M = D \cdot H$，其中 $D$ 是对角线随机取 $\pm 1$ 的对角阵，$H$ 是归一化阿达马矩阵。拿一个 8 维的极端离群向量 $q = [16, 0, 0, 0, 0, 0, 0, 0]$ 算一下变换效果。

$$
\begin{aligned}
q &= \underbrace{\begin{bmatrix} 16.00 & 0.00 & 0.00 & 0.00 & 0.00 & 0.00 & 0.00 & 0.00 \end{bmatrix}}_{\text{原始向量，最大值 } 16.00} \\[10pt]
q H_8 &= \underbrace{\begin{bmatrix} 5.66 & 5.66 & 5.66 & 5.66 & 5.66 & 5.66 & 5.66 & 5.66 \end{bmatrix}}_{\text{最大值骤降到 } 5.66} \\[10pt]
\text{乘以 } H_8 \text{ 之后每个分量} &= 16 \times \frac{1}{\sqrt{8}} \approx 5.66 && \text{代入}
\end{aligned}
$$

推广到 $d = 128$，单个通道上的尖峰能量会被均匀摊到全部 128 个维度上，最大幅值按 $1 / \sqrt{d}$ 缩小（超过 11 倍），张量的相干性（Coherence）也被抹平。快速 Hadamard 变换不需要做矩阵乘法，只需要 $O(d \log d)$ 次寄存器内的蝶形加减法，在 GPU 上几乎不花时间，可以直接融进前一步算子或注意力入口里。

再配合块级量化（Block-wise Quantization），也就是每个 `[B_r, d]` / `[B_c, d]` 分块在 SRAM 里独立维护自己的局部 scale，不整个序列共用一个全局缩放因子，并在跨块累加时保留 FP32 精度。FA3 把 FP8 注意力的数值误差压低了数倍，精度几乎不掉，在 H100 上跑出了超过 1.2 PFLOPS 的吞吐。

### 第四项 因果掩码带来的负载不均与 Persistent Kernel

TMA、Ping-Pong 和 FP8 之外，还有一个在真实大语言模型和多模态自回归训练里影响很大、却常被忽略的瓶颈，因果掩码（Causal Mask）导致的 SM 负载倾斜。

在因果注意力里，第 1 个 Query 分块只需要和第 1 个 Key 分块做计算（工作量 $1$ 个分块），最后一个 Query 分块需要和前面全部 $N / B_c$ 个 Key 分块做计算（工作量满载）。如果像传统 CUDA 内核那样，每个 Thread Block 固定负责一个 Query 分块，由硬件调度器按顺序派发，就会出现尾部效应（Wave Quantization / Tail Effect）。在最后一个计算波次里，分到前面短行的 SM 几微秒就干完活，开始空转，分到最后几行长序列的少数 SM 还在算，整张卡的实际吞吐被最后几个长尾块拖住。

FA3 在 Hopper 上普遍采用 Persistent Kernel（常驻内核）加动态瓦片调度（Tile Scheduling）。一次性启动恰好等于 SM 数量（H100 为 132 个）的常驻 Thread Block，内核启动后不退出，自己去领下一个待算的 `(head, q_block)` 任务。调度顺序也做了重排，优先派发计算量最重的底部长行，把最轻的顶部短行留到最后填空（LPT，Longest Processing Time First 启发式）。这样一来，即使带的是严格的因果掩码，或者是多图变长打包（`varlen`）的场景，132 个 SM 也能几乎同时完工，尾延迟被压短。

反向传播（Backward Pass）也值得提一句。前向只需算 $Q K^{T}$ 和 $P V$ 两次矩阵乘，注意力的反向传播需要算 $5$ 次矩阵乘（重算 $S$、算 $dP$、$dV$、$dK$、$dQ$）。为了避免多个并行块同时更新 $dQ$ 时的写冲突，还要面对全局内存 `atomicAdd` 争用或跨线程块归约的开销。FA3 同样把 TMA 异步预取、Warp Specialization 和反向专用的寄存器切分延续到了反向内核里，所以在端到端训练里，FA3 的提速在反向阶段往往比前向阶段更明显。

## 读懂 FA3 之后，算法设计要注意什么

把 FA3 这笔账算清楚以后，再看论文里层出不穷的高效注意力方法，就多了一个判断的角度。过去做算法设计，大家习惯在草稿纸上数 FLOPs，觉得只要把乘加次数砍掉 40%，训练就能快 40%。到了 Hopper 及之后的异步 GPU 架构，这个算法不再成立，决定墙钟时间的是异构硬件单元的并发度，还有访存粒度对齐到什么程度。一个细粒度不规则稀疏注意力，理论上省了一半计算量，如果掩码过于零碎，没法按 $128 \times 128$ 的分块整块跳过（Block-Sparse Skipping），就会破坏 TMA 预取和 Warpgroup Ping-Pong 的节拍，实测跑起来大概率比稠密 FA3 还要慢。

反过来，在设计统一多模态的混合掩码（文本因果 + 图像双向）、变长序列打包，或者滑动窗口加 Sink 掩码时，从一开始就有意识地把切分边界和稀疏模式对齐到硬件分块粒度，就能几乎零改动地用上整套 Hopper 异步流水线。懂不懂硬件的异步执行模型，还直接决定一个算法想法能不能在真实算力预算里跑出来。

---

[← Back to Articles](./)
