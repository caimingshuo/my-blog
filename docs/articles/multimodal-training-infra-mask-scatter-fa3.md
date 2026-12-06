# 多模态联合训练的底层 Infra 知识点：mask-scatter 打包、Block Mask 与 MFU/HFU

*Published: September 12, 2026*

多模态模型一旦从单纯文生图扩展到“理解 + 生图 + 多图编辑”混训，代码里最先崩掉的往往不是模型公式，而是序列打包方式、混合注意力 Kernel 和算力监控口径。

![mask-scatter 打包与 FA3 Block Mask 示意](/diagrams/mask-scatter-and-block-mask.svg)

## 一、序列组装：`concat / split` 与 `mask-scatter` 对比

当一条训练样本仅包含固定结构（例如“一段文本 + 一张图像”）时，直接用 `torch.cat` 拼接文本与图像嵌入、前向后再 `split` 拆分计算 Loss 非常直观。

但在**多图参考、图像编辑、多轮图文穿插**以及 **Variable-Length Packing（变长打包）** 场景下，同一条打包序列里会以任意顺序穿插多段文本和多张不同分辨率的图像：

- **`concat / split` 痛点**：需要逐段切分与多次拼接，触发大量中间张量拷贝与显存碎片，且很难在不同任务间复用统一的前向接口；
- **`mask-scatter` 范式**：预先分配统一长度的主序列隐藏状态张量（文本 Embedding + 图像占位符），配合轻量的布尔掩码（如 `cond_img_mask`、`gen_img_mask`），将编码后的视觉特征通过 `masked_scatter` 原地填入对应槽位；输出端同样按掩码索引隐藏状态分别送入 LM Head 与 Diffusion Head。一套前向逻辑即可无缝兼容 LLM、VLM、T2I 与多图编辑。

## 二、混合注意力的 Block Mask 融合

在 Transfusion 类单流架构中，注意力掩码同时包含三种规则：
1. 文本 token 之间遵循单向因果（Causal）；
2. 同一张图像内部的 patch 之间采用双向全注意力（Bidirectional）；
3. 同一条打包序列中不同样本之间严格隔离（Document Masking）。

若将因果注意力与图像块双向注意力拆成两次独立 Kernel 调用，会引入额外的显存读写与调度开销。利用 **FlashAttention-3 Block Mask**（或等价块稀疏掩码机制），可将上述混合规则编码进统一的块级掩码矩阵，在单次融合 Kernel 中完成全部注意力计算，减少访存并提升吞吐。

## 三、MFU 与 HFU 的定义与口径差异

在分布式训练性能分析中，常同时引用两个算力利用率指标：

- **MFU（Model FLOPs Utilization）**：仅统计模型前向与反向传播的**理论有效计算量**除以硬件峰值算力，不包含重计算开销；
- **HFU（Hardware FLOPs Utilization）**：统计硬件**实际执行的全部算子计算量**（包含长序列训练中为了节省显存开启的 **Activation Checkpointing 激活重计算**）除以硬件峰值算力。

因此，在开启重计算的长序列训练中，HFU 必然高于 MFU；两者之间的差值直接反映了重计算所消耗的硬件算力占比。分析训练瓶颈时，除了关注 Attention 占比，还应结合 Profiler 关注：
- 稀疏 MoE 中因单专家 token 数偏少导致的**小矩阵乘（Small-M Grouped GEMM）**效率；
- 变长打包下的**显存分配器碎片化**（可通过异步内存池或 `expandable_segments` 缓解）；
- 算子融合（如 Liger Kernel 的 Fused RMSNorm / SwiGLU / Chunked Cross-Entropy）与通信-计算重叠（Overlap）。

---

[← Back to Articles](./)
