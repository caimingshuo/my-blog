# FlashAttention-3 深度笔记：从算法融合到 Hopper 硬件异步流水线

*Published: November 26, 2026*

几乎每个做大模型的人都能流利背出 FlashAttention 为什么快：它通过分块（Tiling）和 Online Softmax，把 `N × N` 的注意力矩阵锁死在片上 SRAM 里，不再反复写回昂贵的 HBM，把访存复杂度从平方级降到了线性级。

听起来，注意力算子早就成功从 Memory-Bound 进化成了 Compute-Bound。但一个让不少人意外的实测事实是：把在 A100（Ampere）上已经打磨得炉火纯青的 **FlashAttention-2** 直接搬到 H100（Hopper）上跑，它在 BF16 下的实际算力利用率（MFU）往往只能卡在 **35% 到 40%** 左右——换句话说，一块标称接近 1000 TFLOPS 的顶级 GPU，在跑 Transformer 最核心的注意力算子时，有一大半时间 Tensor Core 其实在干坐着发呆。

明明已经算力受限了，为什么依然喂不饱 H100？答案不在注意力公式里，而藏在 Hopper 微架构里一组极其悬殊的硬件算力配比之中。

![FA2 同步串行与 FA3 Hopper 异步流水线对比](/diagrams/fa3-hopper-pipeline.svg)

## 一个致命的 250 倍算力剪刀差：算一笔 H100 的墙钟时间账

把 H100 SXM5 的微架构硬件规格摆在桌面上，有一组对比数字非常扎眼：

- **BF16 Tensor Core（通过 Hopper 新的 WGMMA 指令）**：全卡峰值算力 **~989 TFLOPS**（均摊到 132 个 SM，单 SM 约 `7.49 TFLOPS`）；
- **FP8 Tensor Core**：全卡峰值算力直接翻倍到 **~1979 TFLOPS**；
- **特殊函数单元（MUFU / SFU，负责 `exp2`、倒数、平方根等非矩阵运算）**：每个 SM 每周期仅能发射 16 条 SFU 指令，在 ~1.83 GHz 主频下，全卡峰值吞吐只有大约 **~3.9 TFLOPS**（单 SM 约 `29.5 GFLOPS`）。

Tensor Core 和 MUFU 之间，隔着足足 **~250 倍**的硬件吞吐鸿沟。

很多人直觉上觉得 Softmax 只是个“顺手算一下的小操作”，因为从复杂度看，它的计算量是 `O(N²)`，比 `Q K^T` 矩阵乘的 `O(N² d)` 少了一个头维度 `d` 的因子。但只要把真实的数字代进去算一笔墙钟时间账，这个直觉就会瞬间崩塌。

取一个最典型的分块尺寸：`B_r = 128`（Query 块大小）、`B_c = 128`（Key/Value 块大小）、头维度 `d = 128`，精度 BF16。我们在单个 SM 上逐项估算这个分块迭代的理想耗时：

```
1. Q K^T 矩阵乘 (Tensor Core / WGMMA)：
   FLOPs = 2 × B_r × B_c × d = 2 × 128 × 128 × 128 = 4,194,304 (4.19 MFLOPs)
   单 SM 理想耗时 ≈ 4.19 MFLOPs / 7.49 TFLOPS ≈ 0.56 μs

2. Softmax 中的 exp2 运算 (MUFU / SFU)：
   操作数 = B_r × B_c = 128 × 128 = 16,384 次指数运算
   单 SM 理想耗时 ≈ 16,384 / 29.5 GFLOPS ≈ 0.55 μs

3. P V 矩阵乘 (Tensor Core / WGMMA)：
   FLOPs = 2 × B_r × B_c × d = 4.19 MFLOPs
   单 SM 理想耗时 ≈ 0.56 μs
```

注意看 `2 × d = 256` 和硬件算力比 `~250` 的惊人重合！在 `d = 128` 时，**一个分块的 Softmax 指数计算所消耗的真实时间（`0.55 μs`），几乎和一整次 `Q K^T` 矩阵乘（`0.56 μs`）一模一样长**！如果换到 `d = 64` 的模型，Softmax 的耗时甚至是 `Q K^T` 的整整两倍！

现在再回头看 FlashAttention-2 的执行逻辑，为什么它吃不满 H100 就彻底明了了。先复习一下 FlashAttention 核心的 **Online Softmax** 单步递推（当前处理第 `j` 块 K/V）：

```
S_j   = Q_i · K_j^T                          # [B_r, B_c], WGMMA
m_new = max(m_old, rowmax(S_j))              # [B_r], 标量比较
P_j   = exp2( (S_j - m_new) · log2(e) )      # [B_r, B_c], MUFU (极慢!)
l_new = exp2((m_old - m_new) · log2(e)) · l_old + rowsum(P_j)
O_new = diag(exp2((m_old - m_new) · log2(e))) · O_old + P_j · V_j  # 缩放 + WGMMA
```

FlashAttention-2 依然是按 Ampere（A100）时代的**同步串行思维**写的：同一个线程束按顺序发出异步拷贝把 K/V 从 HBM 拉进 SRAM，等数据齐了，驱动 Tensor Core 算 `S_j = Q_i K_j^T`；等矩阵乘吐完结果，再把寄存器里的 `S_j` 交给 MUFU 算 `exp2`、归约 `rowsum`、顺便把 FP32 的 `P_j` 转回 BF16；等这些全做完，再把 Tensor Core 叫醒去算 `P_j V_j`。

算一下这笔串行总时间：仅仅计算部分就要 `0.56 + 0.55 + 0.56 = 1.67 μs`，其中 Tensor Core 实际干活的时间只占 `1.12 μs`；再叠加 `O_old` 的 FP32 缩放、类型转换、HBM 访存等待和线程块内同步开销，Tensor Core 有一多半时间都在干等 MUFU 和访存，利用率掉到 35%–40% 一点都不冤。

## FlashAttention-3 的三板斧：把异构硬件单元彻底解耦并拉满

**FlashAttention-3**（Shah et al., NeurIPS 2024）没有修改注意力机制的哪怕一个数学符号，它做的是针对 Hopper 微架构的一次彻底的**异步流水线重构**。核心由三项紧密咬合的硬件技术组成。

### 第一板斧：Producer-Consumer 异步分工、TMA 与动态寄存器重分配

在 Hopper 之前，GPU 把数据从 HBM 搬进 Shared Memory 需要大量普通计算线程去算地址、做越界判断、发射访存指令，既占指令槽又占寄存器。Hopper 专门加了一块硬件引擎叫做 **TMA（Tensor Memory Accelerator）**——只需要 1 个线程发一条多维张量描述符指令，TMA 就会在后台全自动把整块 `[B_c, d]` 的 K 或 V 从 HBM 搬进 Shared Memory，还能顺手处理非对齐边界的零填充，完成后自动拨动硬件屏障（`mbarrier`）。

利用 TMA，FA3 彻底抛弃了“所有 Warp 一起干所有活”的旧模式，而是把同一个 Thread Block 里的 Warp 拆成两个专职角色（**Warp Specialization**）：

- **Producer Warps（通常只需 1 个 Warpgroup）**：完全不做矩阵乘和 Softmax，专职盯着片上环形缓冲区（Ring Buffer）的 `mbarrier`，提前把未来几轮的 K/V 异步预取进来；
- **Consumer Warpgroups（通常 2 个 Warpgroup，每个 128 线程）**：完全不用操心地址计算和 HBM 访存，只管从已经就绪的 SRAM 缓冲区里抓数据，全力喂给异步的 **WGMMA** 指令和 MUFU。

这里还藏着一个非常硬核的 Hopper 专属绝活：**动态寄存器重分配（`setmaxnreg`）**。GPU 每个 SM 的寄存器文件总量是写死的（65,536 个 32-bit 寄存器）。传统内核里所有线程必须均分寄存器，经常导致计算线程寄存器不够用而溢出到本地内存（Register Spilling）。FA3 在内核启动后，让活少轻闲的 Producer Warp 主动把自己的寄存器上限降到极低（比如每线程仅保留 24–40 个），把省出来的大量寄存器全部“捐赠”给 Consumer Warpgroup（每线程可分到高达 ~232 个寄存器），让累加器 `O` 和中间分数 `S` 稳稳呆在最快的寄存器文件里，彻底消灭访存溢出。

### 第二板斧：Warpgroup Ping-Pong 交错调度与块内双阶段重叠

解决了“搬数据等计算”的问题之后，还剩下最核心的“Tensor Core 等 MUFU”的 250 倍剪刀差。既然前面算出来，单个分块的 GEMM 时间和 Softmax 时间恰好旗鼓相当，而且它们在硅片上走的是完全独立的两套电路，FA3 的解法简单得像一场双人乒乓球赛（**Ping-Pong Scheduling**）：

让两个 Consumer Warpgroup（WG 1 和 WG 2）各自负责不同的 Query 分块 `Q_1` 和 `Q_2`，但在时间轴上刻意错开半个节拍，通过显式硬件屏障协调资源占用：

```
时间轴 ──►
Warpgroup 1 (Q_1): [ WGMMA: Q1·K^T ] ──► [ MUFU: Softmax ] ──► [ WGMMA: P1·V ] ──► [ MUFU: Softmax ]
Warpgroup 2 (Q_2): [ MUFU: Softmax ] ──► [ WGMMA: Q2·K^T ] ──► [ MUFU: Softmax ] ──► [ WGMMA: P2·V ]
                     ▲ Tensor Core 满载    ▲ Tensor Core 满载    ▲ Tensor Core 满载
```

当 WG 1 正在霸占 Tensor Core 执行 WGMMA 时，WG 2 恰好在 MUFU 上消化自己上一轮的 `exp2` 和归约；下一拍两者立刻互换。只要这两个阶段的耗时大致匹配，昂贵的 Tensor Core 就几乎再也不会出现空泡！

不仅如此，在单个 Warpgroup 内部，FA3 还进一步做了 **2-stage GEMM-Softmax 细粒度流水线**：因为 Hopper 的 WGMMA 本身是异步发射的，Warpgroup 可以先异步发射上一轮的 `P_{j-1} · V_{j-1}` 矩阵乘，在 Tensor Core 后台默默算乘加的同时，立刻在前台用 MUFU 算当前轮 `S_j` 的 Softmax（只需在最后合并进累加器 `O` 之前等一下上一轮 WGMMA 写完即可）。

算一下流水线重叠后的理想耗时：原本串行需要 `~1.67 μs` 的单块计算，Softmax 的 `0.55 μs` 被彻底藏进了相邻的 WGMMA 背后，有效周期压缩回 `~1.12 μs`（逼近纯 Tensor Core 耗时）。实测中，仅靠 TMA 异步预取 + Ping-Pong 调度，FA3 就把 H100 上 BF16 注意力的实际吞吐从 FA2 的三百多 TFLOPS 一路推升到了 **~740 TFLOPS**（峰值利用率高达 75% 左右）。

### 第三板斧：Block-wise FP8 与 Hadamard 非相干处理

为了进一步撬动 Hopper 上高达 ~1979 TFLOPS 的 FP8 Tensor Core，FA3 必须跨过低精度量化的最大拦路虎：**通道离群值（Outliers）**。

H100 的 `FP8 E4M3` 格式只有 1 位符号、4 位指数、3 位尾数（最大表示值 448），动态范围和尾数精度都远不如 BF16。而在真实的大模型里，`Q` 和 `K` 的少数几个特征通道经常出现比均值大出几十倍的尖峰。如果直接对整块张量做量化，缩放因子会被这几个尖峰撑得极大，导致其余 95% 正常通道的数值全部被四舍五入成 0，注意力分布彻底失真。

FA3 用了一个在数学上极其优雅的技巧——**非相干处理（Incoherent Processing）**。它利用了一个高中就学过的线性代数性质：对于任意正交矩阵 `M`（满足 `M M^T = I`），向量内积在正交旋转下严格不变：

```
Q K^T = (Q M) (K M)^T
```

FA3 选用的正交变换是带随机符号翻转的快速 **Walsh-Hadamard 变换** `M = D · H`（其中 `D` 是对角线随机取 `±1` 的对角阵，`H` 是归一化阿达马矩阵）。我们拿一个 8 维的极端离群向量 `q = [16, 0, 0, 0, 0, 0, 0, 0]` 算一下变换效果：

```
原始向量 q       = [16.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00]   (最大值 16.00)
乘以 H_8 (1/√8)  = [ 5.66,  5.66,  5.66,  5.66,  5.66,  5.66,  5.66,  5.66]   (最大值骤降到 5.66!)
```

推广到 `d = 128` 时，单个通道上的尖峰能量会被均匀打散到全部 128 个维度上，最大幅值按 `1 / √d`（超过 **11 倍**）骤降，张量的相干性（Coherence）瞬间被抹平！更重要的是，快速 Hadamard 变换完全不需要做矩阵乘法，只需要 `O(d log d)` 次寄存器内的蝶形加减法，在 GPU 上几乎不花时间，就能直接融进前一步算子或注意力入口里。

再配合**块级量化（Block-wise Quantization）**——也就是不再整个序列共用一个全局缩放因子，而是每个 `[B_r, d]` / `[B_c, d]` 分块在 SRAM 里独立维护自己的局部 scale，并在跨块累加时保留 FP32 精度——FA3 把 FP8 注意力的数值误差压低了数倍，在几乎不掉点的前提下，在 H100 上跑出了超过 **1.2 PFLOPS** 的惊人吞吐。

### 被低估的第四个细节：因果掩码的“三角负载不均”与 Persistent Kernel

聊完 TMA、Ping-Pong 和 FP8，还有一个在真实大语言模型和多模态自回归训练里极其要命、却常被忽略的瓶颈：**因果掩码（Causal Mask）导致的 SM 负载严重倾斜**。

在因果注意力里，第 1 个 Query 分块只需要和第 1 个 Key 分块做计算（工作量 `1` 个分块），而最后一个 Query 分块需要和前面全部 `N / B_c` 个 Key 分块做计算（工作量满载）。如果像传统 CUDA 内核那样，每个 Thread Block 固定负责一个 Query 分块、由硬件调度器按顺序派发，就会出现明显的“尾部效应（Wave Quantization / Tail Effect）”：在最后一个计算波次里，分到前面短行的 SM 几微秒就干完活进入空转，而分到最后几行长序列的少数 SM 还在苦苦支撑，整张卡的实际吞吐被最后几个长尾块拖垮。

FA3 在 Hopper 上普遍采用 **Persistent Kernel（常驻内核）+ 动态瓦片调度（Tile Scheduling）**：一次性启动恰好等于 SM 数量（H100 为 132 个）的常驻 Thread Block，内核启动后不退出，而是自己去领下一个待算的 `(head, q_block)` 任务。并且调度顺序刻意做过重排——**优先派发计算量最重的底部长行，把最轻的顶部短行留到最后填空**（LPT，Longest Processing Time First 启发式）。这样一来，即使在带有严苛因果掩码、或者多图变长打包（`varlen`）的复杂场景里，132 个 SM 也能在几乎同一微秒齐刷刷完工，把尾延迟压缩到极致。

同样值得顺手提一句的是反向传播（Backward Pass）。相比前向只需算 `Q K^T` 和 `P V` 两次矩阵乘，注意力的反向传播需要算 `5` 次矩阵乘（重算 `S`、算 `dP`、`dV`、`dK`、`dQ`），而且为了避免多个并行块同时更新 `dQ` 时的写冲突，还要面对全局内存 `atomicAdd` 争用或跨线程块归约的开销。FA3 同样把 TMA 异步预取、Warp Specialization 和反向专用的寄存器切分延续到了反向内核里，这也是为什么在端到端训练里，FA3 的提速在反向阶段往往比前向阶段更让人惊喜。

## 读懂 FA3 之后，算法设计应该怎么变？

把 FA3 的这笔微架构账本算透之后，再去看论文里层出不穷的“高效注意力”创新，很容易多出一双 X 光眼。

过去做算法设计，大家习惯在草稿纸上数 FLOPs，觉得只要把乘加次数砍掉 40%，训练就能快 40%。但在 Hopper 及之后的异步 GPU 架构上，**决定墙钟时间的早就不再是纸面 FLOPs，而是异构硬件单元的并发度和访存粒度的对齐度**。一个理论上省了一半计算量的细粒度不规则稀疏注意力，如果因为掩码过于零碎，导致没法按 `128 × 128` 的分块粒度整块跳过（Block-Sparse Skipping），反而破坏了 TMA 预取和 Warpgroup Ping-Pong 的节拍，实测跑起来大概率比稠密的 FA3 还要慢。

反过来，如果我们在设计统一多模态的混合掩码（文本因果 + 图像双向）、变长序列打包，或者滑动窗口加 Sink 掩码时，从一开始就有意识地把切分边界和稀疏模式对齐到硬件分块粒度，就能几乎零改动地搭上整套 Hopper 异步流水线的顺风车。到了这个时代，懂不懂硬件的异步执行模型，已经不再只是系统工程师的加分项，而是直接决定了算法想法能不能在真实算力预算里跑出来的分水岭。

---

[← Back to Articles](./)
