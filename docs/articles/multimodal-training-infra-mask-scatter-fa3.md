# 多模态联合训练的 Infra 笔记，mask-scatter 打包、Block Mask 与 MFU/HFU

*Published: September 12, 2026*

把一个单纯的文生图或者纯文本训练框架，改造成理解、生图和多图编辑放在一起训练的统一多模态架构时，模型公式一般不会先出问题。最先出问题的往往是很具体的底层工程环节，比如不同模态的 token 怎么拼进同一条变长打包序列、混合注意力掩码怎么不在显存和速度上拖后腿，以及训练监控面板上那几个算力利用率数字到底在算什么账。

这几件事如果没从内存布局、内核分块和 FLOPs 口径上算清楚，代码很快就会长满按任务类型分叉的 `if / else`，显存碎片把吞吐砍掉一大截，最后对着一份看着挺高的硬件利用率报表，却找不到真实的训练瓶颈。

![mask-scatter 打包与 FA3 Block Mask 示意](/diagrams/mask-scatter-and-block-mask.svg)

## 序列组装，从 `concat / split` 到 `mask-scatter` 的内存与复杂度账

早期结构固定的多模态训练里（比如每条样本永远是固定 256 个图像 token 加一段文本），直接用 `torch.cat` 把视觉特征和文本嵌入首尾一拼，过完 Transformer 再按固定下标 `torch.split` 拆开算 Loss，直观又省事。

一旦进入统一多模态混训，加上提升吞吐必开的 Variable-Length Packing（变长打包），序列形态会立刻变得很不规则。来看一个真实的单卡微批次例子。假设把多条不同任务的样本打包成一条长度 $L = 16{,}384$、隐藏维度 $D = 4096$（bf16，每元素 2 字节）的长序列，单层隐藏态张量大小是

$$
\underbrace{16{,}384}_{L\text{，序列长度}} \times \underbrace{4096}_{D\text{，隐藏维度}} \times \underbrace{2}_{\text{bf16 每个元素的字节数}} \approx 134.2\ \text{MB}
$$

这条序列里可能混着 6 条样本，2 条纯文本对话、2 条不同宽高比的文生图样本（图像分别占 $256$ 和 $576$ 个 patch），以及 2 条各自包含 3 张参考图的多图编辑样本。整条序列里文本段和图像段交替出现，总共切成 $S = 24$ 个不规则片段。

如果继续沿用 `concat / split`，代码在工程和性能上都要付代价。

1. **显存拷贝与碎片化**。要按每条样本的元信息，把文本嵌入张量和各个图像特征张量逐段切片，再用 `torch.cat` 重新拼出 `[16384, 4096]`。每次拼接都会向 CUDA 分配器申请一整块新的 $134.2\ \text{MB}$ 连续显存，并触发 $O(S)$ 次零碎的 HBM 读写拷贝。到了反向传播，PyTorch 的 `CatBackward` 还要按原来的 24 段切回去分配梯度张量。每个训练 step 打包进来的样本组合和图像分辨率都在动态变化，反复申请和释放各种不规则大小的显存块，很容易把 CUDA 缓存分配器切碎，总显存明明还有余量，却突然报 OOM。
2. **代码分支爆炸**。纯文本、单图理解、文生图、多图编辑的拼接顺序各不相同，前向和 Loss 计算被迫维护多套分支逻辑，很难维护。

`mask-scatter` 这种写法用一种很规整的数据布局把这些问题一起解决了。数据加载器在 CPU 侧打包好一维 `input_ids`（长度 $L = 16{,}384$），文本部分填真实词表 ID，所有图像槽位统一填特殊的占位符 token（如 `<image>`），同时生成几个很轻量的布尔掩码（每个仅占 $16\ \text{KB}$），`cond_img_mask`（条件参考图槽位）、`gen_img_mask`（待生成图像槽位）和 `text_loss_mask`（需要计算语言交叉熵的槽位）。

前向计算变成三步。

1. 文本词表查表，一次性分配好完整的主序列张量 `H = embed_tokens(input_ids)`，形状 `[16384, 4096]`；
2. 把当前批次里所有条件图和生成图分别打包，通过视觉编码器或 VAE patchify 一次前向算出紧凑的视觉特征张量 `cond_feats`（形状 `[N_cond, 4096]`）和 `gen_feats`（形状 `[N_gen, 4096]`）；
3. 直接用 `H.masked_scatter_(cond_img_mask.unsqueeze(-1), cond_feats)`（或非原地版本保证 autograd 版本号安全）把视觉特征按顺序填进预留槽位。

这里有一个 PyTorch 底层细节。在需要求导的张量上，如果直接写 `H[cond_img_mask] = cond_feats`，底层调用的是 `index_put_`，会隐式触发一次 `nonzero()` 同步，把布尔掩码转成整数索引，带来 CPU-GPU 同步停顿。如果提前把布尔掩码转成无同步的静态索引，或使用支持融合的 `masked_scatter` / Triton 写入内核，就能完全消除同步气泡。主干 Transformer 看到的永远是一条规整的一维序列，输出端同样按 `text_loss_mask` 和 `gen_img_mask` 路由到 LM Head 和 Diffusion / Flow Head。一套前向代码可以兼容 LLM、VLM、T2I 与任意多图编辑。

## 混合注意力与 Block Mask，三条可见性规则压进一次融合内核

序列统一打包好了，紧接着要解决注意力掩码。在 Transfusion 这类单流架构里，同一条打包序列内同时叠加了三条可见性规则。记第 $i$ 个 token 所属的样本编号为 $\text{doc\_id}[i]$，所属的图像编号为 $\text{img\_id}[i]$（文本 token 记为 $0$，同一张图像内的所有 patch 共享同一个正整数 ID），那么 token $i$ 能不能看到 token $j$，记作 $M(i, j)$，由下面这个条件决定。

$$
\begin{aligned}
M(i, j) = {} & \big( \underbrace{\text{doc\_id}[i] = \text{doc\_id}[j]}_{\text{同一个样本}} \big) \ \text{AND} \\
& \Big( \big( i \ge j \big) \ \text{OR} \\
& \qquad \big( \underbrace{\text{img\_id}[i] = \text{img\_id}[j] \ \text{AND}\ \text{img\_id}[i] > 0}_{\text{同一张图像内部}} \big) \Big)
\end{aligned}
$$

换成大白话。不同样本之间完全隔离（Document Masking）。同一样本内，文本遵循单向因果（Causal）。图像是另一回事，同一张图像内部的所有 patch 之间互相可见（Bidirectional），因为二维图像块没有天然的从左到右因果顺序。

如果图省事，把 $M(i, j)$ 物化成一张完整的 `[L, L]` 浮点偏置矩阵传给普通 SDPA，代价很大。当 $L = 32{,}768$ 时，单张 bf16 掩码矩阵就要占

$$
\underbrace{32768^{2}}_{L \times L} \times \underbrace{2}_{\text{bf16 每个元素的字节数}} = 2.15\ \text{GB 显存}
$$

而且逐元素加偏置会让内核把所有被屏蔽的位置也算一遍矩阵乘，浪费绝大多数算力。另一种拆法是把因果注意力和图像双向注意力拆成两次内核调用，两次遍历 QKV 又会让 HBM 访存翻倍。

解法是 Block Mask（块级稀疏掩码），例如 FlashAttention-3 的块稀疏机制或 PyTorch FlexAttention 的 block-sparse 编译路径。FlashAttention 的核心原理本来就是把 Q、K、V 按 $B_r \times B_c$ 的分块（比如 $128 \times 128$）搬进高速 SRAM 里做分块矩阵乘和在线 Softmax。只需要在分块粒度上，提前把 $M(i, j)$ 压缩成一张很小的块状态表。

- `EMPTY`（全 0 块），块内所有元素都不可见，内核直接跳过，连 K、V 都不从 HBM 往 SRAM 搬；
- `FULL`（全 1 块），块内所有元素都可见，内核直接全速跑 Tensor Core GEMM，连逐元素 mask 判断都省了；
- `PARTIAL`（边界混合块），只有压在对角线或图像起止边界上的少数块，才在 SRAM 里按精确的 $M(i, j)$ 逐元素填 `-inf`。

算一笔账就知道收益。同样是 $L = 32{,}768$，按 $128 \times 128$ 分块，整张块网格只有 $256 \times 256 = 65{,}536$ 个块，元数据不到 $128\ \text{KB}$。假设这条序列里平均打包了 4 条等长样本（每条 $8{,}192$ token），单是跨样本隔离就把

$$
\frac{\overbrace{4 \times 4 - 4}^{\text{跨样本的大块}}}{\underbrace{4 \times 4}_{\text{大块总数}}} = \frac{12}{16} = 75\%
$$

的非对角大块标成了 `EMPTY`，直接跳过。剩下的 $25\%$ 样本内部块里，纯文本区域的上三角又跳过接近一半。单次融合内核既满足了三重混合注意力语义，实际做的有效矩阵乘还不到全序列稠密注意力的 $15\%$。

## MFU 与 HFU 的推导和区别

模型跑起来之后，紧接着就要盯算力利用率。很多团队的监控面板上同时挂着 MFU 和 HFU，两者常常差出十几个百分点。口径没搞清，很容易做出方向相反的优化决策。

我们先从头推一遍稠密 Transformer 的 FLOPs。对于一个形状为 `[D, d_in]` 的输入矩阵 $X$ 乘以权重 $W$（形状 `[d_in, d_out]`），前向 $Y = XW$ 中每个输出元素要做 $d_{\text{in}}$ 次乘法和 $d_{\text{in}}$ 次加法，一共

$$
\begin{aligned}
&\underbrace{D \cdot d_{\text{out}}}_{\text{输出元素的个数}} \cdot \underbrace{(d_{\text{in}} + d_{\text{in}})}_{\text{每个元素的乘法和加法}} \\
&= 2 \cdot D \cdot d_{\text{in}} \cdot d_{\text{out}}\ \text{FLOPs}
\end{aligned}
$$

把网络里所有非嵌入线性层的参数量加起来记作 $N$，处理 $D$ 个 token 的前向矩阵乘总量就是 $2ND$。

到了反向传播，给定上游梯度 $dY$，需要算两项矩阵乘。

- 对输入的梯度 $dX = dY\,W^{T}$，消耗 $2ND$ FLOPs；
- 对权重的梯度 $dW = X^{T}\,dY$，消耗 $2ND$ FLOPs。

所以不含重计算时，训练一步的理论有效计算量是

$$
\underbrace{2ND}_{\text{前向}} + \underbrace{4ND}_{\text{反向的两项矩阵乘}} = 6ND
$$

这就是 MFU（Model FLOPs Utilization）的分子，分母里的 $\text{step\_time}$ 是每步的耗时，$\text{hardware\_peak\_FLOPS}$ 是加速卡的峰值算力。

$$
\mathrm{MFU} = \frac{6 \cdot N \cdot D / \text{step\_time}}{\text{hardware\_peak\_FLOPS}}
$$

（如果序列很长，还需要把 Attention 里 $QK^{T}$ 和 $PV$ 的二次项 $12 \cdot L_{\text{layers}} \cdot d_{\text{model}} \cdot \sum_{k} s_{k}^{2}$ 加进分子里，其中 $L_{\text{layers}}$ 是层数，$d_{\text{model}}$ 是隐藏维度，$s_k$ 是第 $k$ 条样本的长度。比如 7B 模型 $L_{\text{layers}} = 32$、$d_{\text{model}} = 4096$，当单样本长度 $s = 2{,}048$ 时，Attention 项占 $6ND$ 的比例不到 8%，可以忽略。但当长视频或超多图编辑把单样本拉到 $s = 32{,}768$ 时，Attention 项的 FLOPs 就会升到线性层的 1 倍以上，此时不算 Attention 项会把 MFU 严重低估。）

HFU（Hardware FLOPs Utilization）是另一个口径。长序列多模态训练显存极其吃紧，为了装下激活值，通常开启 Activation Checkpointing（激活重计算）。前向传播时只存每个 Transformer 层的输入，把中间激活全扔掉，反向传播退回该层时再把前向重新算一遍。硬件实际多算了 $2ND$，总执行量变成

$$
\begin{aligned}
&\underbrace{2ND}_{\text{前向}} + \underbrace{2ND}_{\text{重算的前向}} + \underbrace{4ND}_{\text{反向}} = 8ND \\[6pt]
&\mathrm{HFU} = \frac{8 \cdot N \cdot D / \text{step\_time}}{\text{hardware\_peak\_FLOPS}}
\end{aligned}
$$

看一组具体数字就能体会两者的区别。假设在单卡峰值 bf16 算力 $1000\ \text{TFLOPS}$ 的加速卡上训一个 $N = 7\,\text{B}$ 参数的模型，单卡每步处理 $D = 32{,}768$ 个 token。

- 理论有效计算量 $6ND = 6 \times 7 \times 10^{9} \times 32{,}768 \approx 1376.3\ \text{TFLOPs}$；
- 全量重计算下实际硬件计算量 $8ND \approx 1835.0\ \text{TFLOPs}$。

如果实测每步耗时 $\text{step\_time} = 2.8\,\text{s}$，那么

$$
\begin{aligned}
\mathrm{MFU} &= \frac{1376.3}{\underbrace{2.8 \times 1000}_{\text{step\_time} \times \text{峰值算力}}} = 49.15\% \\[6pt]
\mathrm{HFU} &= \frac{1835.0}{2.8 \times 1000} = 65.54\%
\end{aligned}
$$

两者比值正好是 $4 / 3$。这里多出来的 $16.4\%$ 来自重计算，是为了省显存多付给硬件的计算量，不算有效吞吐。

现在假设优化了显存，把全量重计算改成选择性重计算（Selective Checkpointing），只重算显存占用大、计算量轻的 Attention 和 Norm，保留昂贵的线性层激活，重计算开销从 $2ND$ 降到 $0.5ND$（总硬件计算量 $6.5ND \approx 1491.0\ \text{TFLOPs}$），步耗时随之从 $2.8\,\text{s}$ 降到 $2.35\,\text{s}$。再算一遍指标。

- $\mathrm{HFU} = 1491.0 / (2.35 \times 1000) = 63.45\%$（比刚才的 $65.54\%$ 还降了两个点）；
- $\mathrm{MFU} = 1376.3 / (2.35 \times 1000) = 58.56\%$（真实有效吞吐涨了将近 20%）。

优化训练吞吐始终要以 MFU 和真实 tokens/s 为准，HFU 只用来诊断算子本身写得够不够满。

## Profiler 里另外三个容易忽略的吞吐问题

实际抓多模态训练的 Profiler 轨迹时，除了打包、注意力掩码和重计算，还有三个容易被忽略的地方。

第一是稀疏 MoE 里的 Small-M Grouped GEMM 陷阱。对于一个 `[M, K] × [K, N]` 的矩阵乘，计算量是 $2MNK$，而从 HBM 搬运权重和激活的字节数是 $2(MK + KN + MN)$（bf16）。当单卡分配到某个专家的 token 数 $M$ 掉到只有 $8$ 或 $16$ 时，算术强度 $2MNK / (2KN) \approx M$ 远低于现代硬件的拐点（通常在 $150 \sim 300\ \text{FLOPs/Byte}$ 左右），整个专家层从算力受限变成访存受限，硬件大部分时间都在等权重搬完。多模态混训里，如果图像 token 和文本 token 路由极度不均，个别冷门专家的 $M$ 极小，Grouped GEMM 的效率会被拖得很低，必须结合容量因子、负载均衡辅助损失或序列并行来稳住每个专家的有效 $M$。

第二是大词表下的 Cross-Entropy 显存尖峰。现代多模态模型词表动辄 $V = 152{,}064$，在 $L = 16{,}384$ 的打包序列上，单是把最终线性层输出的 fp32 logits 完整物化出来，就需要

$$
\underbrace{16{,}384}_{L\text{，序列长度}} \times \underbrace{152{,}064}_{V\text{，词表大小}} \times \underbrace{4}_{\text{fp32 每个元素的字节数}} \approx 9.96\ \text{GB 显存}
$$

仅仅为了算一个标量 Loss 就占掉近 10 GB 峰值显存，不得不开全量重计算。换成融合的 Chunked Cross-Entropy（例如 Liger Kernel 的实现，沿序列维度分块在线算 log-sum-exp 和梯度，不物化完整 `[L, V]` 矩阵），再把 RMSNorm、SwiGLU、RoPE 也融合进单次访存内核，省下来的十几 GB 显存可以直接用来关掉部分重计算，MFU 就能上去。

第三是变长打包下的显存碎片、通信重叠与 Loss 归一化。在 PyTorch 里打开 `PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True`，能极大缓解动态序列长度造成的虚拟地址空间碎片和 `cudaMalloc` 同步卡顿。在 FSDP / ZeRO 与张量并行中，要把 AllGather 和 ReduceScatter 与矩阵乘重叠起来，才能避免通信把算力切碎。变长打包还有一个很容易写错的数学细节。每个微批次里包含的文本有效 token 数和生成图像 patch 数都在动态波动，如果直接对每个微批次先求局部均值再做梯度累加（`mean of means`），token 数少的微批次里每个 token 就会被隐式赋予更大的梯度权重，跨卡归约时同样如此。严谨的做法是在整个全局批次内按总有效 token 数做统一归一化（`sum / global_valid_tokens`），确保打包与不打包在梯度数学上严格等价。

---

[← Back to Articles](./)
