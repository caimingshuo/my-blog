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

- [已经能提交 GPU Job 了，为什么还要写 Ray？](./ray-job-task-actor.md) - *Dec 27, 2026* - 同一批任务从 Job 拆到进程和线程，拿六条实测时间线比较等待、像素计数和压缩各用了几个核

- [从 Qwen3-8B 的一层算起，Decode 多读的 1 GiB 在哪里？](./roofline-prefill-decode.md) - *Dec 27, 2026* - 从一层读取的 1 GiB 旧 KV 算到混合专家，动手改路由，看每个 token 只用 8 个专家时整批要读几份权重

- [给图里的邮票编个号，为什么还是改错了明信片？](./visual-prompt-set-of-mark.md) - *Dec 27, 2026* - 从一枚邮票的掩码追到两枚邮票的配对，亲手分配编号，看看逐个挑最高分为什么会让另一枚扑空

- [MHA 切头少写一次 transpose，为什么能偷看下一个 token？](./mha-reshape-stride.md) - *Dec 27, 2026* - 两张 3 × 3 的表，一张按键打分，一张按通道打分。点开每一格，追查换轴和双线性运算中的错位

- [这批数据里没有「帆」，它的词向量为什么还有梯度？](./softmax-embedding-gradient.md) - *Dec 27, 2026* - 从全词表的分母追到 LoRA，冻结原来的词表后，低秩更新还会不会改变从未出现的「帆」的分数

- [同一个站号 1234，两条不同的 Agent 采样路径](./agent-token-roundtrip.md) - *Dec 27, 2026* - 同样查两次站号，改一个抽样参数，第二次的查对率就从 15% 变成 19.42%。点开联合概率表看原因

- [工具说了一个「7」，模型又说了一遍，哪一个算进 loss？](./agent-rollout-loss-mask.md) - *Dec 27, 2026* - 沿着模型写下的「7」反向查梯度，看看掩码、重算、半精度写入和裁剪顺序分别能在哪一步改掉结果

- [从 RLOO 到 GRPO，四份回答怎样分配一次更新？](./rloo-grpo-baseline.md) - *Dec 27, 2026* - 四份回答按组比较以后，再给 42 和 41 配上偏好票，看看 DPO 的参考策略和正则系数怎样影响最终选择

- [给 Agent 加一个工具，9,216 个缓存 token 去了哪里？](./agent-prefix-cache-tools.md) - *Dec 27, 2026* - 同一个工具并行查三次，三份结果全配错了，模型输入却逐字相同。切换返回顺序，找出调用 ID 在哪一步消失

- [模型给了 95% 的把握，十道题为什么只对七道？](./confidence-calibration-ece.md) - *Dec 27, 2026* - 同样十张图答对七张，为什么一种评分鼓励报 100%，另一种偏爱 70%？拖动报分，再比较两组 ECE 为零的预测

- [vLLM-Ascend 入门，为什么有了 48 个 token，却只有 47 个位置的 KV？](./vllm-ascend-first-request-kv-cache.md) - *Dec 24, 2026* - 从 910B3 上的第一条请求读到 AscendStore，动手回放四组推测解码，找出一个 16 个位置的缓存块为什么发出了空事件

- [MoT 拆开了图文参数，画图时怎么读到「红色」？](./unified-mot-joint-attention.md) - *Dec 23, 2026* - 用四个 token 动手验证跨模态注意力和梯度回传，对照 BAGEL 源码与 MoE 消融，算清训练 FLOPs 和实际耗时的区别

- [当图像、视频甚至声音都退回纯文本代码，从 Unlimited-SVG、Qwen-SVG 到 StructSVG](./generative-svg-code-as-generation-interface.md) - *Dec 21, 2026* - 串讲十二月最新开源与发布的 Unlimited-SVG、Qwen-SVG 和 StructSVG，拆解 0.57B 稀疏 MoE 长代码解码、CSS 动态图层与 C-DCT 纯代码音频，以及 Tree-Graph 遮挡拓扑规划

- [一步训练的时间都花在哪，从 profile 出发看十项吞吐优化](./training-step-throughput-four-kinds-of-waste.md) - *Dec 7, 2026* - 把一次约 30% 的步时优化拆开，逐项算清融合算子、FSDP 调度和动态打包代价函数各自对付的是哪一种浪费

- [Diffusion Bridge 与 Schrödinger Bridge，当生成的起点可以不是纯高斯噪声](./diffusion-bridges-and-schrodinger-bridge.md) - *Dec 2, 2026* - 从 DDBM、布朗桥到动态最优传输，聊聊“分布 A 到分布 B”直接传输的数学直觉与端点边界

- [FlashAttention-3 笔记，从算法融合讲到 Hopper 硬件异步流水线](./flashattention-3-and-hopper-hardware-optimization.md) - *Nov 26, 2026* - FA2 在 H100 上利用率偏低的原因，以及 FA3 用 TMA、Ping-Pong 调度和 FP8 提高利用率的做法

- [FSDP、专家并行、上下文并行各切了什么，显存和通信各算一笔账](./fsdp-ep-cp-memory-and-communication-accounting.md) - *Nov 21, 2026* - 用显存和通信两笔账讲清 FSDP、EP、CP 各切什么、通信量多大，以及专家 GEMM 的算术强度为什么要开 EP

- [从 RLHF (PPO) 到 DPO 与 GRPO 的大模型后训练偏好优化对比](./dpo-grpo-and-preference-optimization.md) - *Nov 16, 2026* - 对比 PPO、DPO、GRPO 三代后训练算法在显存、在线探索和防 Reward Hacking 上的取舍

- [同一份代码换了芯片，loss 为什么对不上，从浮点舍入和归约顺序查起](./fp-determinism-cross-hardware-alignment.md) - *Nov 10, 2026* - 从浮点加法不满足结合律出发，拆解 kernel 分块、算子分派、通信归约和算子实现四个误差来源，给出区分正常漂移与真实 bug 的量化指标和排错流程

- [Transformer 中的 Attention Sink，模型为什么把大量注意力放在第一个 Token 上](./attention-sink-and-streaming-llm.md) - *Nov 5, 2026* - 从 Softmax 概率质量守恒拆解 Attention Sink 成因、StreamingLLM 与多模态图文注意力稀释

- [多模态后训练与 LoRA 微调里的视觉判别保持、偏好对齐与评测防 Hack](./vlm-post-train-repair-lora.md) - *Oct 28, 2026* - 讨论 LoRA 定向微调下的能力漂移、Goodhart 定律与参照式评测的做法

- [GPU 为什么在等数据，从 Parquet row group 和对象存储查训练数据加载的周期性停顿](./dataloader-parquet-row-group-fetch-spike.md) - *Oct 23, 2026* - 从周期性长步入手，沿数据加载链路定位到过大的 row group 与对象存储的隐式列目录，并查清 set 迭代顺序导致的不可复现

- [大规模多模态数据工程的去重、质量过滤，以及数据分布为什么决定上限](./multimodal-data-curation-dedup-and-filtering.md) - *Oct 18, 2026* - 讲多模态数据里的 SSCD 语义去重、多维质量过滤，以及 PT 到 SFT 各阶段的数据配比教训

- [从 DUSt3R 到 VGGT，前馈式 3D 几何重建省掉了什么，代价又落在哪里](./vggt-and-multi-view-3d-geometry.md) - *Oct 8, 2026* - 对比传统 SfM 与前馈式 Alternating-Attention 3D 重建的精度、算力转移与下游价值

- [图像生成评测指标，FID、CLIPScore、GenEval 与 VLM-as-a-Judge 的优缺点](./t2i-evaluation-benchmarks-fid-clip-geneval.md) - *Sep 24, 2026* - 拆解分布距离、组合指令验证、Reward Model 与 Checklist 裁判各自的适用边界

- [多模态联合训练的 Infra 笔记，mask-scatter 打包、Block Mask 与 MFU/HFU](./multimodal-training-infra-mask-scatter-fa3.md) - *Sep 12, 2026* - 从 `concat/split` 到 `mask-scatter` 变长打包、FA3 块掩码融合，以及 MFU 与 HFU 的口径差异

- [现代视觉基础模型对比，CLIP、SigLIP 与 DINOv2 的表征差异和选型直觉](./siglip-and-dinov2-visual-representations.md) - *Sep 3, 2026* - 为什么语言监督擅长抽象语义与文字、纯视觉自蒸馏擅长局部空间几何

- [大模型推理加速框架笔记，vLLM PagedAttention、SGLang RadixAttention 与 CUDA Graph](./vllm-sglang-pagedattention-radixattention.md) - *Aug 26, 2026* - 拆解分页 KV Cache、基数树前缀复用和 CUDA Graph 如何解决推理显存与调度瓶颈

- [稀疏 MoE 架构笔记，Top-K 路由、无辅助损失负载均衡与 Expert Parallelism](./sparse-moe-routing-and-load-balancing.md) - *Aug 15, 2026* - 细粒度专家切分、Auxiliary-Loss-Free 动态偏置均衡与 All-to-All 通信优化

- [从像素 MSE 到 LPIPS 与 PatchGAN，图像重建解码器的感知损失原理](./perceptual-loss-lpips-and-gan-in-vae.md) - *Aug 4, 2026* - 为什么纯 MSE 必然发糊，以及特征空间感知损失与局部判别器如何找回高频纹理

- [统一多模态理解与生成架构的演进，从外挂 DiT、离散 VQ 到单流 Transfusion](./unified-multimodal-transfusion-moe.md) - *Jul 26, 2026* - 梳理四代多模态架构的演进逻辑、单流混合注意力与稀疏专家软分工

- [多任务与多模态联合训练中的梯度冲突、尺度失衡与 PCGrad 损失配比](./multimodal-loss-balancing-and-gradient-conflict.md) - *Jul 15, 2026* - 理解离散交叉熵与连续回归在共享主干上的梯度量级差、方向冲突与解耦策略

- [Muon 优化器的 Newton-Schulz 正交化为什么收敛快，又为什么对数值误差敏感](./muon-optimizer-and-numerical-stability.md) - *Jul 6, 2026* - 从梯度矩阵谱结构看 Muon 为何收敛更快，以及正交化迭代对底层数值扰动的敏感性

- [重建 PSNR 越高就越好生成吗？浅谈 VAE 的可扩散性（Diffusability）](./vae-diffusability-vs-reconstruction.md) - *Jun 27, 2026* - 解析像素重建与隐空间可扩散性的背离，以及 VF 语义对齐与代理指标交叉验证

- [Representation Forcing，让自回归先预测视觉表征，再驱动扩散生成](./representation-forcing-and-unified-generation.md) - *Jun 16, 2026* - 探讨用语义表征 token 桥接自回归规划与扩散渲染的序列组织与训练稳定机制

- [多模态大模型的位置编码设计，从 1D RoPE 到视觉交错 mRoPE](./mrope-multimodal-positional-encoding.md) - *Jun 5, 2026* - 解析时间、高、宽三轴频率通道的分配问题，以及交错排布为何能稳定单塔多模态收敛

- [用利用率、局部跳变率与单图归一化熵诊断视觉 Tokenizer 的码本坍缩](./vq-codebook-collapse-and-metrics.md) - *May 28, 2026* - 为什么只看全局利用率容易误判，以及 VQ Bottleneck 与三阶段渐进训练思路

- [从多视角 Light Stage 到 3DGS 数字人，光场采集、动态网格追踪与表情解耦的原理](./light-stage-3dgs-talking-avatar.md) - *May 18, 2026* - 梳理多视角光场影棚、FLAME 拓扑动态网格追踪、UV 绑定 3DGS 与口型情绪解耦

- [Flow Matching 与 Rectified Flow 笔记，从 DDPM 的弯轨迹算到 Reflow 和 Time Shift](./flow-matching-and-rectified-flow.md) - *May 6, 2026* - 从弯曲 SDE 路径到线性插值速度场，解析 Flow Matching 与 Reflow 轨迹拉直

- [Consistency Model 与 Latent Consistency Model 笔记，扩散模型怎样做到少步生成](./lcm-consistency-model.md) - *Apr 23, 2026* - Consistency Model 和 LCM 的原理与训练方法，LCM-LoRA 的用法，以及 CTM 的改进和少步生成的问题

- [Harness AI Agent 体系，从 Pipeline 自动生成到自主运维](./harness-ai-agent.md) - *Apr 22, 2026* - Harness 平台的 AI Agent 体系，从 Pipeline 自动生成到自主运维的 DevOps 智能化实践

- [从 Tool Use 到 World Model，Agent 为什么需要内在模拟器](./tool-use-to-world-model.md) - *Apr 19, 2026* - 讨论 Agent 从被动调用工具走向主动预测环境、规划长期行动的关键转折

- [GUI 自动化为什么重新变热，Computer-Using Agent 还难在哪里](./computer-using-agent.md) - *Apr 14, 2026* - 从浏览器操作到桌面控制，讲 Computer-Using Agent 为什么重新变热、还难在哪里、会先在哪些场景落地

- [2026 年做 Agent，MCP、工具调用和基建为什么这么重要](./mcp-agent-infrastructure.md) - *Apr 8, 2026* - 为什么 Agent 的竞争力越来越取决于工具接口、上下文管理和执行框架

- [世界模型回归，为什么大家又开始认真谈论 World Model](./world-model-return.md) - *Apr 3, 2026* - 讲 world model 指什么、长上下文为什么替代不了它、它在 Agent 里有哪些形态，以及眼下难在哪里

- [SoulX-FlashTalk 和 FlashHead，消费级 GPU 上的实时数字人](./soulx-flashtalk-flashhead.md) - *Mar 30, 2026* - Soul App AI Lab 开源的两个实时数字人项目，14B 云端高质量与 1.3B 消费级实时方案

- [A Guide to Building AI Agents](./agent-development-guide.md) - *Feb 28, 2026* - 深入探讨 AI Agent 架构，包括 ReAct、Plan-and-Execute 和 Multi-Agent 模式

- [AutoResearch，让 AI Agent 自己做深度学习研究](./autoresearch-karpathy.md) - *Feb 15, 2026* - Andrej Karpathy 的实验性项目，探索让 AI Agent 自主进行深度学习研究

## 工具 & 教程

- [如何使用 VitePress 搭建个人博客](./building-blog.md) - *Dec 15, 2025* - 从零开始使用 VitePress 搭建一个简洁高效的静态博客

## 杂记

- [我的桌面装备 2026](./my-desk-setup-2026.md) - *Mar 28, 2026* - 一个研究生的桌面装备清单，包括 MacBook、4K 显示器、机械键盘、降噪耳机等

- [Weekly Reading #1 - 有趣的链接分享](./weekly-reading.md) - *Jan 10, 2026* - 本周阅读的一些有趣文章、工具和资源分享
