# 稀疏 MoE 架构核心原理：Top-K 路由、无辅助损失负载均衡与 Expert Parallelism

*Published: August 15, 2026*

稀疏混合专家（Sparse MoE）之所以成了大语言模型和多模态基座扩容的标配，核心原因就一句话：**它把“模型能装多少知识（总参数）”和“每步要花多少算力（激活参数）”拆开了。**

![稀疏 MoE 路由与 Expert Parallelism 通信流](/diagrams/sparse-moe-ep-flow.svg)

## 一、从稠密 FFN 到细粒度稀疏 MoE

在标准 Transformer 中，每个 token 都要经过完整的 FFN 层；而 MoE 将 FFN 替换为 `N` 个独立的专家网络（Experts）和一个轻量门控路由器（Router）：

```
输入 token x ──► Router (Linear + Softmax) ──► 选出得分最高的 Top-K 个专家
                                              ──► 加权求和输出 y = Σ g_i * E_i(x)
```

近年来（如 DeepSeekMoE 等公开架构）的两个关键演进方向是：
1. **细粒度专家切分（Fine-grained Experts）**：把原本的大 FFN 拆成更多小尺寸专家并提高激活个数（如 64 选 4 或 256 选 8），极大丰富了专家组合的表达空间；
2. **共享专家隔离（Shared Experts）**：保留少数始终被所有 token 激活的共享专家吸收通用共性知识，让路由专家更专注于领域或模态特化。

## 二、路由坍缩与 Auxiliary-Loss-Free 负载均衡

如果放任路由器自由训练，极易出现“马太效应”——少数热门专家拿到几乎全部 token，其余专家长期闲置（Routing Collapse），同时在分布式训练中引发严重的长尾卡顿。

- **传统做法（Auxiliary Load Balancing Loss）**：在总损失里加一项负载均衡惩罚项，强迫各专家被选中的概率与实际负载趋于均匀。但辅助损失过大会直接干扰主任务梯度，造成模型效果下降；
- **无辅助损失负载均衡（Auxiliary-Loss-Free Balancing）**：在路由打分上为每个专家维护一个**不参与梯度反传的动态偏置项 `b_i`**。每步统计各专家实际负载：过载专家微微调低 `b_i`，欠载专家微微调高 `b_i`。这样既保持了各卡负载均衡，又完全不污染主任务的梯度方向。

## 三、分布式训练中的 Expert Parallelism（EP）

当总参数达到数十亿乃至数千亿时，通常将不同专家切分到不同计算卡上，即 **Expert Parallelism（EP）**：
1. **Dispatch（All-to-All）**：各卡根据路由结果，把 token 发送到对应目标专家所在的卡；
2. **Grouped GEMM**：每张卡对本地收到的变长 token 组执行分组矩阵乘法；
3. **Combine（All-to-All）**：计算完成后再通过一次 All-to-All 把结果发回原卡并加权合并。

EP 的主要性能瓶颈在于 All-to-All 通信延迟以及单专家 token 数量偏少导致的低效小矩阵乘，因此现代训练栈普遍通过通信-计算重叠（Overlap）与专用融合 Grouped GEMM 算子来拉高吞吐。

---

[← Back to Articles](./)
