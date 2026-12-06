# 大模型推理加速框架解析：vLLM PagedAttention、SGLang RadixAttention 与 CUDA Graph

*Published: August 26, 2026*

离线批量打标、自动化评测和在线交互服务，说到底都是在跟显存碎片和调度延迟较劲。把 **vLLM** 和 **SGLang** 底层怎么管 KV Cache 看明白，很多推理慢的问题一眼就能定位。

![PagedAttention 与 RadixAttention 对比](/diagrams/vllm-sglang-kv-cache.svg)

## 一、为什么原生 HuggingFace `generate()` 在生产中太慢？

直接使用原生 PyTorch 推理通常存在三大浪费：
1. **KV Cache 显存碎片**：按最大序列长度预先静态分配连续显存，导致大量显存闲置，Batch Size 根本拉不上去；
2. **静态批处理木桶效应**：同一批请求必须等最长的那条生成完毕才能释放槽位；
3. **Python 调度开销**：在 Decode 阶段（每步只算 1 个 token，属于 Memory-bound），CPU 侧逐层发射 CUDA Kernel 的开销甚至会超过 GPU 实际计算时间。

## 二、vLLM 的核心：PagedAttention 与 Continuous Batching

**vLLM** 借鉴了操作系统的虚拟内存分页思想：
- **PagedAttention**：将每条请求的 KV Cache 切分成固定大小的物理块（KV Blocks），不再要求显存物理连续，通过块表（Block Table）做逻辑到物理的映射。显存浪费率从 60%+ 骤降至不足 4%，并发 Batch Size 成倍提升；
- **Continuous Batching（迭代级调度）**：只要某条请求输出了 EOS，下一个解码步立即腾出槽位塞入新请求，GPU 利用率始终维持高位。

## 三、SGLang 的核心：RadixAttention 与前缀缓存复用

在多轮对话、长 System Prompt 评测、以及带统一模板的批量视觉打标/判别任务中，不同请求之间往往共享大量完全相同的前缀（如几千 token 的系统提示词或参考图像特征）。

**SGLang** 提出的 **RadixAttention** 用一棵**基数树（Radix Tree）**统一管理所有历史请求的 KV Cache：
- 只要新请求与历史请求的 Prompt 前缀匹配，直接命中树上的已有 KV Block，跳过重复的 Prefill 计算；
- 配合 LRU 驱逐策略，在显存紧张时优先回收最久未访问的叶子节点。

## 四、CUDA Graph：干掉 Decode 阶段的 CPU 发射瓶颈

在解码阶段，模型每步执行的计算图形状非常规整。开启 **CUDA Graph** 后，框架会在预热阶段把整轮前向传播的数百个 CUDA Kernel 序列录制成一张静态执行图；实际推理时 CPU 只需一次 API 调用即可整图重放，几乎彻底消除 Python 解释器与 Kernel Launch 开销，对小 Batch 低延迟场景尤其立竿见影。

---

[← Back to Articles](./)
