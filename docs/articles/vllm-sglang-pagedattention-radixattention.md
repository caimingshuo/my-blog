# 大模型推理加速框架解析：vLLM PagedAttention、SGLang RadixAttention 与 CUDA Graph

*Published: August 26, 2026*

离线批量打标、自动化评测和在线交互服务，很多人第一次用原生 HuggingFace `generate()` 在一张 80GB GPU 上拉起一个 32B 模型时，都会遇到一幅极其分裂的监控画面：`nvidia-smi` 里显存已经快顶到天花板，并发才加到七八路就直接 OOM；可把并发压低之后，吞吐慢得像蜗牛爬，GPU 算力利用率长期在个位数和低两位数之间晃荡。

80GB 显存到底被谁吃光了？几百 TFLOPS 的算力又为什么使不上劲？把 **KV Cache 显存账本** 和 **Decode 阶段的 Roofline 带宽账本** 算清楚，就能一眼看透 vLLM 的 PagedAttention、SGLang 的 RadixAttention 以及 CUDA Graph 各自到底在打哪一座物理堡垒。

![PagedAttention 与 RadixAttention 对比](/diagrams/vllm-sglang-kv-cache.svg)

## 先算两笔物理账：显存去哪了？算力为什么空转？

第一笔账是 **KV Cache 的显存占用**。在自回归解码中，为了避免每生成一个新 token 都把前面所有历史 token 重新算一遍，推理引擎会把每一层注意力算出来的 Key 和 Value 张量缓存下来。对于采用分组查询注意力（GQA）的 `bf16 / fp16`（2 字节）模型，单个 token 占用的 KV Cache 字节数可以精确写出来：

```
单 token KV 显存 = 2 (K 和 V) × L (层数) × n_kv (KV 头数) × d_head (单头维度) × 2 bytes
```

代一组常见的 32B 级模型参数进去算：`L = 64` 层、`n_kv = 8` 个 KV 头、`d_head = 128`：

```
单 token KV 显存 = 2 × 64 × 8 × 128 × 2 = 262,144 bytes = 256 KB
```

这看起来不大，但乘上上下文长度立刻惊人：一条 `8192` token 的序列，仅 KV Cache 就要吃掉 `256 KB × 8192 = 2.0 GB`！如果是 70B 级模型（`L = 80, n_kv = 8, d_head = 128`），单 token 就是 `320 KB`，一条 8K 序列直接吃掉 `2.56 GB`。

回到刚才那张 80GB GPU：32B 模型的 `bf16` 权重本身已经占去 `64 GB`，扣除框架上下文和激活缓冲，留给 KV Cache 的净空间只剩大约 `12 ~ 14 GB`。原生 HuggingFace `generate()` 为了方便张量索引，要求为批次里的每条请求按 `max_seq_len`（比如 `8192`）**静态预分配一整块物理连续显存**。结果 `14 GB / 2 GB = 7`，并发 Batch Size 刚到 7 就 OOM 了——哪怕你这批请求的平均实际长度只有 `512` 个 token，整整 **`93.75%`** 预留出来的连续显存都在白白躺平！

第二笔账解释了**为什么 Batch Size 上不去，吞吐就彻底没救**。大语言模型推理分为两个截然不同的阶段：一次性吞掉全部输入提示词的 **Prefill**，以及逐个吐出输出 token 的 **Decode**。

在 Decode 阶段，假设当前并发批次大小为 `B`，每生成 1 个新 token，每个线性层都要做一次 `(B, K) × (K, N)` 的矩阵乘。对于 32B 模型（权重总量 `64 GB`），每步解码必须把整整 `64 GB` 模型权重从 HBM 完整读进计算单元一遍，而对应的线性层浮点运算总量大约是 `2 × B × 32 × 10^9` FLOPs。忽略相对较小的 KV 读取开销，Decode 阶段的算术强度（Arithmetic Intensity）极其简洁：

```
AI_decode ≈ (2 × B × 32 × 10^9 FLOPs) / (64 × 10^9 Bytes) = B  (FLOPs/Byte)
```

看这个惊人的结论：**Decode 阶段的算术强度在数值上几乎就等于你的并发 Batch Size `B`！**

把现代高性能 GPU 的硬件指标摆在旁边（例如 `bf16` 峰值算力 `~989 TFLOPS`，HBM 带宽 `3.35 TB/s`，计算-带宽拐点约 `295 FLOPs/Byte`）：
- 当 `B = 1` 时，算术强度只有 `1 FLOP/Byte`，比 GPU 拐点低了将近 **300 倍**！GPU 花 `64 GB / 3.35 TB/s ≈ 19.1 ms` 把权重从显存搬一遍，只换回区区 1 个 token（`~52 tok/s`），99.7% 的 Tensor Core 都在干瞪眼。
- 如果能把并发 `B` 从 `1` 推到 `64`（依然远未触及 `295` 拐点），搬运权重的 HBM 时间几乎还是 `19 ms` 左右，但每步产出的 token 变成了 64 个——**系统总吞吐几乎白白翻了 64 倍！**

这两笔账一合龙，推理加速的第一性原理就水落石出了：**KV Cache 的显存利用率直接决定了可承载的并发 Batch Size `B`，而 `B` 直接决定了 Decode 阶段能榨出多少系统吞吐。**

## vLLM：用操作系统虚拟内存打穿显存碎片与木桶效应

看懂了上面的物理瓶颈，再看 **vLLM** 的两项核心设计，会觉得顺理成章。

第一刀砍向**显存碎片**：**PagedAttention** 直接借用了操作系统管理物理内存的“虚拟内存分页”思想。它不再要求单条请求的 KV Cache 在显存里物理连续，而是把全部可用 KV 显存预先切成固定大小的物理块（KV Block，例如每块存 `16` 个 token，对应 32B 模型就是 `4 MB` 一块），同时为每条请求维护一张极轻量的逻辑块到物理块的映射表（**Block Table**）。

生成过程中，请求需要新空间时才按块动态申请；哪怕相邻的逻辑 token 落在显存里天南海北的物理页上，自定义 PagedAttention CUDA 内核也能通过查 Block Table 直接把它们拼起来算注意力。这样一来，每条请求的内部显存浪费被死死锁在**最后一个未填满的尾块**里（最多 15 个 token），整体显存浪费率从原生静态分配的 `60% ~ 90%` 骤降至不足 `4%`，同样一张卡的并发 Batch Size 瞬间成倍暴涨。顺带还白赚了类似操作系统的 **Copy-on-Write（写时复制）** 能力：做 Beam Search 或多路采样（`n > 1`）时，所有分支共享同一份物理提示词 KV Block，只增加引用计数，直到分叉生成不同 token 时才分配新块。

第二刀砍向**静态批处理木桶效应**：**Continuous Batching（迭代级调度）**。原生静态批处理把 16 条请求绑死在同一个张量里，哪怕其中 15 条在 50 个 token 就吐出了 `<eos>`，它们也必须继续陪着第 16 条长请求空转到第 2000 步，白白消耗算力和显存槽位。Continuous Batching 把调度粒度细化到了**单个解码步**：只要任何一条请求在当前步输出 `<eos>`，框架立刻回收它的物理 KV Block，并在下一个解码步无缝把排队中的新请求插进空槽，让 GPU 的有效并发度始终维持在高位。

## SGLang RadixAttention：把跨请求重复 Prefill 变成零成本命中

PagedAttention 解决了单批次内的显存碎片，但在真实生产负载里，还有一座巨大的算力浪费黑洞它默认没管：**跨请求的公共前缀重复计算**。

想想最常见的几种真实场景：多轮对话里，第 5 轮请求的输入包含了前 4 轮的全部历史；Agent 工作流和长 System Prompt 评测里，成千上万条请求顶着一模一样的几千字系统指令和 Few-shot 示例；批量视觉打标或图文判别任务里，针对同一张高分辨率图像连问十几个不同问题。如果每条请求进来都老老实实重算一遍 Prefill，哪怕 90% 的前缀 token 一字不差，GPU 也要白白重做海量 Compute-bound 计算，首字延迟（TTFT）居高不下。

**SGLang** 提出的 **RadixAttention** 把 KV Cache 从“请求结束就销毁的临时缓冲”升级成了**跨请求持久化、可复用的全局前缀缓存**。它用一棵**基数树（Radix Tree，压缩前缀树）**统一索引显存里所有历史请求的 KV Block：树上的每条边存着一段变长的 token 序列及其对应的物理 KV 块指针。

新请求抵达时，调度器从根节点往下做最长前缀匹配：
- 命中的所有前缀边直接复用现成的物理 KV Block，彻底跳过这部分的 Prefill 计算；
- 只对未命中的增量后缀执行 Prefill，并把新算出来的 KV Block 作为一条新子节点边挂到树上。

显存总有写满的时候，RadixAttention 采用**基于引用计数的叶子节点 LRU 驱逐策略**：正在运行的请求会锁住其路径上的节点引用计数；当空闲块不足时，优先回收引用计数为零且最久未被访问的**叶子节点**。这样一来，位于树根附近的热门公共前缀（如共享 System Prompt 或参考图像视觉 token）永远稳居显存，不会因为偶发的冷门长尾后缀被顶出去。再配合**缓存感知调度**（优先把与当前树上缓存前缀重合度最高的排队请求拼在一起执行），跨请求前缀命中率往往能轻松推高到 80% 以上。

## CUDA Graph：干掉 Decode 阶段被低估的 CPU 发射墙

把显存碎片和重复 Prefill 都收拾干净之后，在中小模型或低并发低延迟场景下，你拿 Nsight Systems 抓一份时间线，往往还会看到第三个让人意外的瓶颈：GPU 算子条之间布满了密密麻麻的白色空隙——GPU 明明早就算完了上一个核函数，却在干等 CPU 把下一个核函数发下来。

算一笔微秒级的时间账就明白了。一个 64 层的 Transformer 每跑完 1 个 Decode 步，每层包含 RMSNorm、QKV 线性乘、RoPE、PagedAttention、Output 投影、残差加、门控 MLP 等大约 8 到 10 个独立 CUDA Kernel，整轮前向累计要发射 **`500 ~ 600` 次 Kernel**。在 Python Eager 模式下，每走一遍 Python 解释器、PyTorch 算子分发（ATen）和 CUDA 驱动发射，CPU 侧大概要花 `5 ~ 15 μs`。乘起来就是 `500 × 10 μs = 5 ms` 的纯 CPU 发射开销！

对于 7B/14B 模型，或者切分到 8 张卡上做 Tensor Parallel 的 70B 模型（单卡每步只需读约 `17.5 GB` 权重，HBM 耗时仅 `~5.2 ms`），这 `5 ms` 的 CPU 发射延迟几乎和 GPU 实际干活的时间一样长，直接把推理速度腰斩。

**CUDA Graph** 正是专治这堵 CPU 发射墙的手术刀。因为 Decode 阶段每步都只推进 1 个 token，给定一个补齐后的静态批次大小 `B`（框架通常会提前为 `B ∈ {1, 2, 4, 8, 16, 32, 64, ...}` 等分桶各录一张图），整个前向传播的算子拓扑和张量形状完全固定。框架在预热期把这五六百个 CUDA Kernel 及其精确的显存指针录制进一张静态执行图里；实际线上解码时，CPU 只需要做一次极轻量的 `cudaGraphLaunch` 系统调用（耗时仅几微秒），整张图就在 GPU 内部一气呵成地无缝重放，彻底抹平 Python 和驱动调度气泡。

当然，CUDA Graph 也有严格的工程约束：录制期必须锁定静态输入输出显存地址，且图内部绝不能出现依赖 GPU 计算结果的动态 CPU 分支（比如 `if tensor.item() > 0`）。因此现代推理引擎在重放前，会先在预分配好的固定 GPU 缓冲区里原地刷新当前的 Block Table、序列长度和槽位映射索引，再一键拉起整图执行。

## 最后一块拼图：Chunked Prefill 与 PD 分离

即使开齐了 PagedAttention、RadixAttention 和 CUDA Graph，线上高并发服务依然会碰到一个典型的**队头阻塞（Head-of-Line Blocking）**问题：假设当前 GPU 上正稳稳跑着 64 条请求的 Decode，每步耗时约 `25 ms`（用户肉眼感觉丝滑流畅，每秒 40 字）；突然进来一条带着 `8192` token 长文档的新请求要做 Prefill。

如果调度器把整条 `8192` token 的 Prefill 一次性塞进计算队列，这单个 Prefill 步可能直接霸占 GPU `250 ~ 400 ms`。结果正在解码的那 64 个在线用户集体卡顿近半秒，TPOT（单 token 生成延迟）曲线瞬间拉出一根难看的毛刺！

现代推理引擎用两套逐级递增的架构解开了这个死结：

第一套是 **Chunked Prefill（分块预填充）**。既然 `8192` token 一次性算太卡人，那就把它切成若干个 `512` token 的小块，每次只取 1 块，直接和当前正在跑的 64 条 Decode 请求拼成同一个 `512 + 64 = 576` token 的混合批次送进 GPU！算一下这招有多妙：单独跑 64 条 Decode 时，算术强度只有 `64`，远没吃满 Tensor Core；把 `512` 个 Prefill token 搭便车拼进来后，线性层的总 token 数立刻跃升到 `576`，跨过了 GPU 的 `295` 算术强度拐点——**相当于顺手把 Decode 阶段白白闲置的 Tensor Core 算力拿来免费算了 Prefill**，既没让在线用户的单步延迟明显恶化，又把整卡算力利用率推到了高位。

第二套面向超大规模集群的终极形态是 **Prefill-Decode 分离（PD Disaggregation）**。既然 Prefill 天生是 Compute-bound（需要高算力、低并发）、Decode 天生是 Memory-bandwidth-bound（需要大显存、高并发），把两者硬塞在同一台机器上互相抢占资源终究是妥协。PD 分离直接把集群拆成专门负责算 Prefill 的 P 节点和专门负责跑 Decode 的 D 节点：新请求先在 P 节点一口气吃满算力算完 Prefill，再通过高速 RDMA 网络把生成的 KV Cache 异步传输到 D 节点的空闲 KV Block 里，由 D 节点专心做高并发低抖动解码。

把这些技术拼回一张全景图，分工其实异常清晰：**PagedAttention + Continuous Batching** 扫清显存碎片与木桶效应，把并发 `B` 拉向带宽收益区；**RadixAttention** 跨请求复用前缀 KV，砍掉冗余 Prefill 算力；**CUDA Graph** 抹平逐层 Kernel 发射气泡，压榨小 Batch 低延迟极限；**Chunked Prefill 与 PD 分离** 则彻底化解了长提示词 Prefill 对在线 Decode 延迟的干扰。下次线上推理慢了，先看 `B` 有多大、前缀重合率高不高、Nsight 里有没有白缝、TPOT 有没有被长 Prefill 捅穿，对症下药一眼就能切中要害。

---

[← Back to Articles](./)
