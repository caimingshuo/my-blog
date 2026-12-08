# 大模型推理加速框架笔记，vLLM PagedAttention、SGLang RadixAttention 与 CUDA Graph

*Published: August 26, 2026*

做离线批量打标、自动化评测和在线交互服务，很多人第一次用原生 HuggingFace `generate()` 在一张 80GB GPU 上拉起一个 32B 模型时，都会遇到一幅对不上的监控画面。`nvidia-smi` 里显存已经快占满，并发才加到七八路就直接 OOM。可把并发压低之后，吞吐又很慢，GPU 算力利用率长期在个位数和低两位数之间。

80GB 显存被谁占满了？几百 TFLOPS 的算力又为什么使不上劲？把 KV Cache 显存账和 Decode 阶段的 Roofline 带宽账算清楚，就能看出 vLLM 的 PagedAttention、SGLang 的 RadixAttention 以及 CUDA Graph 各自在解决哪一个物理限制。

![PagedAttention 与 RadixAttention 对比](/diagrams/vllm-sglang-kv-cache.svg)

## 先算两笔账，显存去哪了，算力为什么空转

第一笔账是 KV Cache 的显存占用。在自回归解码中，为了避免每生成一个新 token 都把前面所有历史 token 重新算一遍，推理引擎会把每一层注意力算出来的 Key 和 Value 张量缓存下来。对于采用分组查询注意力（GQA）的 `bf16 / fp16`（2 字节）模型，单个 token 占用的 KV Cache 字节数可以精确写出来。

$$
\text{单 token KV 显存} = \underbrace{2}_{\text{K 和 V}} \times L \times n_{\text{kv}} \times d_{\text{head}} \times \underbrace{2}_{\text{每个元素 2 字节}}
$$

其中 $L$ 是层数，$n_{\text{kv}}$ 是 KV 头数，$d_{\text{head}}$ 是单头维度。代一组常见的 32B 级模型参数进去算，$L = 64$ 层、$n_{\text{kv}} = 8$ 个 KV 头、$d_{\text{head}} = 128$。

$$
\begin{aligned}
\text{单 token KV 显存} &= 2 \times 64 \times 8 \times 128 \times 2 && \text{代入上面的三个参数} \\
&= 262{,}144\ \text{bytes} = 256\ \text{KB} && \text{除以 1024，换成 KB}
\end{aligned}
$$

这看起来不大，乘上上下文长度就很大了。一条 $8192$ token 的序列，仅 KV Cache 就要占 $256\ \text{KB} \times 8192 = 2.0\ \text{GB}$。如果是 70B 级模型（$L = 80,\ n_{\text{kv}} = 8,\ d_{\text{head}} = 128$），单 token 就是 $320\ \text{KB}$，一条 8K 序列要占 $2.56\ \text{GB}$。

回到刚才那张 80GB GPU。32B 模型的 `bf16` 权重本身已经占去 $64\ \text{GB}$，扣除框架上下文和激活缓冲，留给 KV Cache 的净空间只剩大约 $12 \sim 14\ \text{GB}$。原生 HuggingFace `generate()` 为了方便张量索引，要求为批次里的每条请求按 `max_seq_len`（比如 $8192$）静态预分配一整块物理连续显存。结果 $14\ \text{GB} / 2\ \text{GB} = 7$，并发 Batch Size 刚到 7 就 OOM 了，哪怕这批请求的平均实际长度只有 $512$ 个 token，预留出来的连续显存有整整 $93.75\%$ 空着没用。

第二笔账解释 Batch Size 上不去时，吞吐为什么上不来。大语言模型推理分为两个阶段，一次性处理全部输入提示词的 Prefill，以及逐个输出 token 的 Decode。

在 Decode 阶段，假设当前并发批次大小为 $B$，每生成 1 个新 token，每个线性层都要做一次 `(B, K) × (K, N)` 的矩阵乘。对于 32B 模型（权重总量 $64\ \text{GB}$），每步解码必须把 $64\ \text{GB}$ 模型权重从 HBM 完整读进计算单元一遍，对应的线性层浮点运算总量大约是 $2 \times B \times 32 \times 10^{9}$ FLOPs。忽略相对较小的 KV 读取开销，Decode 阶段的算术强度（Arithmetic Intensity）可以这样写。

$$
\begin{aligned}
\mathrm{AI}_{\text{decode}} &\approx \frac{2 \times B \times 32 \times 10^{9}\ \text{FLOPs}}{64 \times 10^{9}\ \text{Bytes}} \\
&= \frac{2 \times B \times \underbrace{32 \times 10^{9}}_{\text{参数量}}}{\underbrace{2 \times 32 \times 10^{9}}_{\text{参数量的两倍}}} && \text{字节数是参数量的两倍} \\
&= B\ \text{FLOPs/Byte} && \text{分子分母的参数量约掉}
\end{aligned}
$$

Decode 阶段的算术强度在数值上几乎就等于并发 Batch Size $B$。权重是两个字节的精度，字节数正好是参数量的两倍，分子和分母里的参数量约掉以后，只剩下批次大小。

再摆上现代高性能 GPU 的硬件指标（例如 `bf16` 峰值算力 $\sim 989\ \text{TFLOPS}$，HBM 带宽 $3.35\ \text{TB/s}$，计算-带宽拐点约 $295\ \text{FLOPs/Byte}$）。
- 当 $B = 1$ 时，算术强度只有 $1\ \text{FLOP/Byte}$，比 GPU 拐点低了将近 300 倍。GPU 花 $64\ \text{GB} / 3.35\ \text{TB/s} \approx 19.1\ \text{ms}$ 把权重从显存搬一遍，只换回 1 个 token（$\sim 52\ \text{tok/s}$），99.7% 的 Tensor Core 都在闲着。
- 如果能把并发 $B$ 从 $1$ 推到 $64$（依然远未触及 $295$ 拐点），搬运权重的 HBM 时间几乎还是 $19\ \text{ms}$ 左右，每步产出的 token 却变成了 64 个，系统总吞吐几乎翻了 64 倍。

把这两笔账合起来看，KV Cache 的显存利用率决定了可承载的并发 Batch Size $B$，$B$ 又决定了 Decode 阶段的系统吞吐。

## vLLM 用操作系统的虚拟内存思路处理显存碎片和批内等待

有了上面两笔账，再看 vLLM 的两项核心设计就顺理成章。

第一项针对显存碎片。PagedAttention 借用了操作系统管理物理内存的虚拟内存分页思路。单条请求的 KV Cache 不再要求在显存里物理连续，全部可用 KV 显存预先切成固定大小的物理块（KV Block，例如每块存 $16$ 个 token，对应 32B 模型就是 $4\ \text{MB}$ 一块），每条请求只维护一张很轻量的 Block Table，记着每个逻辑块对应哪个物理块。

生成过程中，请求需要新空间时才按块动态申请。哪怕相邻的逻辑 token 落在显存里不相连的物理页上，自定义 PagedAttention CUDA 内核也能通过查 Block Table 直接把它们拼起来算注意力。每条请求的内部显存浪费只发生在最后一个未填满的尾块里（最多 15 个 token）。整体显存浪费率因此从原生静态分配的 $60\% \sim 90\%$ 降到不足 $4\%$，同样一张卡的并发 Batch Size 成倍增加。它还顺带带来了类似操作系统的 Copy-on-Write（写时复制）能力。做 Beam Search 或多路采样（$n > 1$）时，所有分支共享同一份物理提示词 KV Block，只增加引用计数，直到分叉生成不同 token 时才分配新块。

第二项针对静态批处理。原生静态批处理把 16 条请求绑在同一个张量里，哪怕其中 15 条在 50 个 token 就输出了 `<eos>`，它们也必须继续陪着第 16 条长请求空转到第 2000 步，白白消耗算力和显存槽位。Continuous Batching（迭代级调度）把调度粒度细化到单个解码步。只要任何一条请求在当前步输出 `<eos>`，框架立刻回收它的物理 KV Block，并在下一个解码步把排队中的新请求插进空槽，GPU 的有效并发度一直维持在高位。

## SGLang RadixAttention 复用跨请求的前缀 KV

PagedAttention 解决了单批次内的显存碎片。真实生产负载里还有一处很大的算力浪费它默认没管，跨请求的公共前缀重复计算。

常见的场景有这几种。多轮对话里，第 5 轮请求的输入包含了前 4 轮的全部历史。Agent 工作流和长 System Prompt 评测里，成千上万条请求带着一模一样的几千字系统指令和 Few-shot 示例。批量视觉打标或图文判别任务里，针对同一张高分辨率图像连问十几个不同问题。如果每条请求进来都重算一遍 Prefill，哪怕 90% 的前缀 token 一字不差，GPU 也要重做海量 Compute-bound 计算，首字延迟（TTFT）居高不下。

SGLang 提出的 RadixAttention 把 KV Cache 从请求结束就销毁的临时缓冲，改成跨请求持久、可复用的全局前缀缓存。它用一棵基数树（Radix Tree，压缩前缀树）统一索引显存里所有历史请求的 KV Block。树上每条边存一段变长 token 序列，以及这段序列对应哪个物理 KV 块。

新请求抵达时，调度器从根节点往下做最长前缀匹配。

- 命中的所有前缀边直接复用现成的物理 KV Block，跳过这部分的 Prefill 计算；
- 只对未命中的增量后缀执行 Prefill，并把新算出来的 KV Block 作为一条新子节点边挂到树上。

显存总有写满的时候，RadixAttention 采用基于引用计数的叶子节点 LRU 驱逐策略。正在运行的请求会锁住其路径上的节点引用计数。空闲块不足时，优先回收引用计数为零且最久未被访问的叶子节点。位于树根附近的热门公共前缀（如共享 System Prompt 或参考图像视觉 token）因此一直留在显存里，不会因为偶发的冷门长尾后缀被顶出去。再配合缓存感知调度（优先把与当前树上缓存前缀重合度最高的排队请求拼在一起执行），跨请求前缀命中率往往能推高到 80% 以上。

## CUDA Graph 减少 Decode 阶段的 CPU 发射开销

显存碎片和重复 Prefill 都处理掉之后，在中小模型或低并发低延迟场景下，拿 Nsight Systems 抓一份时间线，往往还会看到第三个瓶颈。GPU 算子条之间布满了白色空隙，GPU 早就算完了上一个核函数，却在等 CPU 把下一个核函数发下来。

算一笔微秒级的时间账。一个 64 层的 Transformer 每跑完 1 个 Decode 步，每层包含 RMSNorm、QKV 线性乘、RoPE、PagedAttention、Output 投影、残差加、门控 MLP 等大约 8 到 10 个独立 CUDA Kernel，整轮前向累计要发射 $500 \sim 600$ 次 Kernel。在 Python Eager 模式下，每走一遍 Python 解释器、PyTorch 算子分发（ATen）和 CUDA 驱动发射，CPU 侧大概要花 $5 \sim 15\ \mu\text{s}$。乘起来就是 $500 \times 10\ \mu\text{s} = 5\ \text{ms}$ 的纯 CPU 发射开销。

对于 7B/14B 模型，或者切分到 8 张卡上做 Tensor Parallel 的 70B 模型（单卡每步只需读约 $17.5\ \text{GB}$ 权重，HBM 耗时仅 $\sim 5.2\ \text{ms}$），这 $5\ \text{ms}$ 的 CPU 发射延迟几乎和 GPU 实际干活的时间一样长，推理速度直接减半。

CUDA Graph 专门处理这部分开销。Decode 阶段每步只推进 1 个 token，给定一个补齐后的静态批次大小 $B$（框架通常会提前为 $B \in \{1, 2, 4, 8, 16, 32, 64, \dots\}$ 等分桶各录一张图），整个前向传播的算子拓扑和张量形状完全固定。框架在预热期把这五六百个 CUDA Kernel 及其精确的显存指针录制进一张静态执行图里。实际线上解码时，CPU 只需要做一次很轻量的 `cudaGraphLaunch` 系统调用（耗时仅几微秒），整张图在 GPU 内部一次重放完，Python 和驱动调度的气泡就没有了。

CUDA Graph 也有严格的工程约束。录制期必须锁定静态输入输出显存地址，图内部不能出现依赖 GPU 计算结果的动态 CPU 分支（比如 `if tensor.item() > 0`）。所以现代推理引擎在重放前，会先在预分配好的固定 GPU 缓冲区里原地刷新当前的 Block Table、序列长度和槽位映射索引，再启动整图执行。

## Chunked Prefill 与 PD 分离

PagedAttention、RadixAttention 和 CUDA Graph 都开齐之后，线上高并发服务依然会碰到队头阻塞（Head-of-Line Blocking）问题。假设当前 GPU 上正跑着 64 条请求的 Decode，每步耗时约 $25\ \text{ms}$（用户感觉流畅，每秒 40 字），突然进来一条带着 $8192$ token 长文档的新请求要做 Prefill。

如果调度器把整条 $8192$ token 的 Prefill 一次性塞进计算队列，这单个 Prefill 步可能占用 GPU $250 \sim 400\ \text{ms}$。正在解码的那 64 个在线用户集体卡顿近半秒，TPOT（单 token 生成延迟）曲线上出现一根毛刺。

现代推理引擎用两套办法处理这个问题。第一套是 Chunked Prefill（分块预填充）。$8192$ token 一次性算太耽误别人，就把它切成若干个 $512$ token 的小块，每次只取 1 块，和当前正在跑的 64 条 Decode 请求拼成同一个 $512 + 64 = 576$ token 的混合批次送进 GPU。单独跑 64 条 Decode 时，算术强度只有 $64$，远没吃满 Tensor Core。把 $512$ 个 Prefill token 拼进来后，线性层的总 token 数到了 $576$，跨过了 GPU 的 $295$ 算术强度拐点。相当于把 Decode 阶段闲置的 Tensor Core 算力拿来算了 Prefill，在线用户的单步延迟没有明显变差，整卡算力利用率也上去了。

第二套面向超大规模集群，是 Prefill-Decode 分离（PD Disaggregation）。Prefill 天生是 Compute-bound（需要高算力、低并发），Decode 天生是 Memory-bandwidth-bound（需要大显存、高并发），两者放在同一台机器上会互相抢资源。PD 分离把集群拆成专门负责算 Prefill 的 P 节点和专门负责跑 Decode 的 D 节点。新请求先在 P 节点用满算力算完 Prefill，再通过高速 RDMA 网络把生成的 KV Cache 异步传输到 D 节点的空闲 KV Block 里，由 D 节点做高并发低抖动解码。

下次线上推理慢了，可以按这几项技术各自管的部分去查。先看并发 $B$ 有多大。$B$ 上不去，查 KV Cache 的显存利用率，这是 PagedAttention 和 Continuous Batching 管的部分。再看前缀重合率高不高，高了就看 RadixAttention 的命中情况。拿 Nsight 看算子条之间有没有白缝，白缝来自等 CPU 发射 Kernel 的时间，归 CUDA Graph 管。最后看 TPOT 有没有被长 Prefill 拖高，这要靠 Chunked Prefill 和 PD 分离。

---

[← Back to Articles](./)
