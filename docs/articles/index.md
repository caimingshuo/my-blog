---
layout: glass-list
pageClass: page-articles
---

# Articles

所有文章列表。

<!-- This list is written by hand, and the page is built from it while the site is
     (theme/data/articles.data.ts): a "## …" line starts a section, and each article is one line,

       - [Title](./file.md) - *Month D, YYYY* - one line on what the article is about

     The section is the tab the article is filed under on the page. -->

## AI & 技术

- [同一份代码换了芯片，loss 为什么对不上：浮点舍入、归约顺序与跨硬件数值对齐](./fp-determinism-cross-hardware-alignment.md) - *Dec 7, 2026* - 从浮点加法不满足结合律出发，拆解 kernel 分块、算子分派、通信归约和算子实现四个误差来源，给出区分正常漂移与真实 bug 的量化指标和排错流程

- [一步训练的时间都花在哪：从 profile 出发，把十项吞吐优化归成四类浪费](./training-step-throughput-four-kinds-of-waste.md) - *Dec 7, 2026* - 把一次约 30% 的步时优化归成搬数据、算子效率、暴露通信与负载不均四类，逐项算清融合算子、FSDP 调度和动态打包代价函数的收益

- [FSDP、专家并行、上下文并行到底各切了什么：一笔显存账，一笔通信账](./fsdp-ep-cp-memory-and-communication-accounting.md) - *Dec 7, 2026* - 用显存和通信两笔账讲清三种并行各切什么、引入哪种通信、通信量多大，以及专家 GEMM 的算术强度为什么决定了要开 EP

- [GPU 为什么在等数据：从 Parquet row group 和对象存储查训练数据加载的周期性停顿](./dataloader-parquet-row-group-fetch-spike.md) - *Dec 7, 2026* - 从周期性长步入手，沿数据加载链路定位到过大的 row group 与对象存储的隐式列目录，并查清 set 迭代顺序导致的不可复现

- [Diffusion Bridge 与 Schrödinger Bridge：当生成不再必须从纯高斯噪声出发](./diffusion-bridges-and-schrodinger-bridge.md) - *Dec 2, 2026* - 从 DDBM、布朗桥到动态最优传输，聊聊“分布 A 到分布 B”直接传输的数学直觉与端点边界

- [FlashAttention-3 深度笔记：从算法融合到 Hopper 硬件异步流水线](./flashattention-3-and-hopper-hardware-optimization.md) - *Nov 26, 2026* - 为什么 FA2 在 H100 上吃不满算力，以及 FA3 如何靠 TMA、WGMMA 和 Ping-Pong 调度榨干硬件

- [从 RLHF (PPO) 到 DPO 与 GRPO：大模型后训练偏好优化的演进逻辑](./dpo-grpo-and-preference-optimization.md) - *Nov 16, 2026* - 对比三代后训练算法在显存、在线探索与防 Reward Hacking 上的底层取舍

- [Transformer 中的 Attention Sink：为什么模型总爱盯着第一个无关紧要的 Token？](./attention-sink-and-streaming-llm.md) - *Nov 5, 2026* - 从 Softmax 概率质量守恒拆解 Attention Sink 成因、StreamingLLM 与多模态图文注意力稀释

- [多模态后训练与 LoRA 微调知识点：视觉判别保持、偏好对齐与评测防 Hack](./vlm-post-train-repair-lora.md) - *Oct 28, 2026* - 讨论 LoRA 定向微调下的能力漂移、Goodhart 定律与参照式评测闭环

- [大规模多模态数据工程：去重、质量过滤与“数据分布决定上限”](./multimodal-data-curation-dedup-and-filtering.md) - *Oct 18, 2026* - 梳理 SSCD 语义去重防雪球、多维解耦质量过滤以及 PT→CT→SFT 的数据漏斗逻辑

- [从 DUSt3R 到 VGGT：前馈式 3D 几何重建到底省掉了什么，又把代价转到了哪里？](./vggt-and-multi-view-3d-geometry.md) - *Oct 8, 2026* - 对比传统 SfM 与前馈式 Alternating-Attention 3D 重建的精度、算力转移与下游价值

- [图像生成评测指标全景：FID、CLIPScore、GenEval 与 VLM-as-a-Judge 的优缺点](./t2i-evaluation-benchmarks-fid-clip-geneval.md) - *Sep 24, 2026* - 拆解分布距离、组合指令验证、Reward Model 与 Checklist 裁判各自的适用边界

- [多模态联合训练的底层 Infra 知识点：mask-scatter 打包、Block Mask 与 MFU/HFU](./multimodal-training-infra-mask-scatter-fa3.md) - *Sep 12, 2026* - 从 `concat/split` 到 `mask-scatter` 变长打包、FA3 块掩码融合，以及 MFU 与 HFU 的口径差异

- [现代视觉基础模型对比：CLIP、SigLIP 与 DINOv2 的表征差异与选型直觉](./siglip-and-dinov2-visual-representations.md) - *Sep 3, 2026* - 为什么语言监督擅长抽象语义与文字、纯视觉自蒸馏擅长局部空间几何

- [大模型推理加速框架解析：vLLM PagedAttention、SGLang RadixAttention 与 CUDA Graph](./vllm-sglang-pagedattention-radixattention.md) - *Aug 26, 2026* - 拆解分页 KV Cache、基数树前缀复用和 CUDA Graph 如何解决推理显存与调度瓶颈

- [稀疏 MoE 架构核心原理：Top-K 路由、无辅助损失负载均衡与 Expert Parallelism](./sparse-moe-routing-and-load-balancing.md) - *Aug 15, 2026* - 细粒度专家切分、Auxiliary-Loss-Free 动态偏置均衡与 All-to-All 通信优化

- [从像素 MSE 到 LPIPS 与 PatchGAN：图像重建解码器的感知损失原理](./perceptual-loss-lpips-and-gan-in-vae.md) - *Aug 4, 2026* - 为什么纯 MSE 必然发糊，以及特征空间感知损失与局部判别器如何找回高频纹理

- [统一多模态理解与生成架构演进：从外挂 DiT、离散 VQ 到单流 Transfusion](./unified-multimodal-transfusion-moe.md) - *Jul 26, 2026* - 梳理四代多模态架构的演进逻辑、单流混合注意力与稀疏专家软分工

- [多任务与多模态联合训练中的梯度冲突：尺度失衡、PCGrad 与损失配比知识点](./multimodal-loss-balancing-and-gradient-conflict.md) - *Jul 15, 2026* - 理解离散交叉熵与连续回归在共享主干上的梯度量级差、方向冲突与解耦策略

- [Muon 优化器与 Newton-Schulz 正交化：大模型训练中的收益与数值稳定性](./muon-optimizer-and-numerical-stability.md) - *Jul 6, 2026* - 从梯度矩阵谱结构看 Muon 为何收敛更快，以及正交化迭代对底层数值扰动的敏感性

- [重建 PSNR 越高就越好生成吗？浅谈 VAE 的可扩散性（Diffusability）](./vae-diffusability-vs-reconstruction.md) - *Jun 27, 2026* - 解析像素重建与隐空间可扩散性的背离，以及 VF 语义对齐与代理指标交叉验证

- [Representation Forcing：当自回归先预测视觉表征再驱动扩散生成](./representation-forcing-and-unified-generation.md) - *Jun 16, 2026* - 探讨用语义表征 token 桥接自回归规划与扩散渲染的序列组织与训练稳定机制

- [多模态大模型的位置编码设计：从 1D RoPE 到视觉交错 mRoPE](./mrope-multimodal-positional-encoding.md) - *Jun 5, 2026* - 解析时间/高/宽三轴频率通道分配陷阱，以及交错排布为何能稳定单塔多模态收敛

- [视觉 Tokenizer 的码本坍缩诊断：利用率、局部跳变率与单图归一化熵](./vq-codebook-collapse-and-metrics.md) - *May 28, 2026* - 为什么只看全局利用率容易误判，以及 VQ Bottleneck 与三阶段渐进训练思路

- [从多视角 Light Stage 到 3DGS 数字人：光场采集、动态网格追踪与表情解耦原理](./light-stage-3dgs-talking-avatar.md) - *May 18, 2026* - 梳理多视角光场影棚、FLAME 拓扑动态网格追踪、UV 绑定 3DGS 与口型情绪解耦

- [Flow Matching 与 Rectified Flow：为什么新一代图像生成都在告别 DDPM](./flow-matching-and-rectified-flow.md) - *May 6, 2026* - 从弯曲 SDE 路径到线性插值速度场，解析 Flow Matching 与 Reflow 轨迹拉直

- [Consistency Model 与 Latent Consistency Model：扩散模型的少步生成革命](./lcm-consistency-model.md) - *Apr 23, 2026* - 从单步生成的理论基石到 LCM-LoRA 的即插即用加速，解析扩散模型的少步生成范式

- [Harness AI Agent：DevOps 智能化的下一代范式](./harness-ai-agent.md) - *Apr 22, 2026* - Harness 平台的 AI Agent 体系，从 Pipeline 自动生成到自主运维的 DevOps 智能化实践

- [从 Tool Use 到 World Model：Agent 为什么开始需要“内在模拟器”](./tool-use-to-world-model.md) - *Apr 19, 2026* - 讨论 Agent 从被动调用工具走向主动预测环境、规划长期行动的关键转折

- [Computer-Using Agent 进入实战期：GUI 自动化为什么重新变热](./computer-using-agent.md) - *Apr 14, 2026* - 从浏览器操作到桌面控制，分析“会点按钮的 Agent”背后的能力跃迁与现实约束

- [MCP、工具调用与 Agent 基建：2026 年的关键不再只是模型参数](./mcp-agent-infrastructure.md) - *Apr 8, 2026* - 为什么 Agent 的竞争力越来越取决于工具接口、上下文管理和执行框架

- [世界模型回归：为什么大家又开始认真谈论 World Model](./world-model-return.md) - *Apr 3, 2026* - 从感知到行动闭环，梳理 world model 在新一代 Agent 语境中的重新崛起

- [SoulX-FlashTalk & FlashHead：消费级 GPU 实时数字人技术](./soulx-flashtalk-flashhead.md) - *Mar 30, 2026* - Soul App AI Lab 开源的两个实时数字人项目，14B 云端高质量与 1.3B 消费级实时方案

- [Building AI Agents: A Comprehensive Guide](./agent-development-guide.md) - *Feb 28, 2026* - 深入探讨 AI Agent 架构，包括 ReAct、Plan-and-Execute 和 Multi-Agent 模式

- [AutoResearch: 让 AI Agent 自主进行深度学习研究](./autoresearch-karpathy.md) - *Feb 15, 2026* - Andrej Karpathy 的实验性项目，探索让 AI Agent 自主进行深度学习研究

## 工具 & 教程

- [如何使用 VitePress 搭建个人博客](./building-blog.md) - *Dec 15, 2025* - 从零开始使用 VitePress 搭建一个简洁高效的静态博客

## 杂记

- [我的桌面装备 2026](./my-desk-setup-2026.md) - *Mar 28, 2026* - 一个研究生的桌面EDC分享：MacBook、4K显示器、机械键盘、降噪耳机等

- [Weekly Reading #1 - 有趣的链接分享](./weekly-reading.md) - *Jan 10, 2026* - 本周阅读的一些有趣文章、工具和资源分享
