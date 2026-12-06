---
layout: doc
---

<style>
.VPDoc h2 {
  font-family: 'Playfair Display', 'Noto Serif SC', serif !important;
  font-weight: 500;
  font-size: 1.5rem;
  margin-top: 48px;
  margin-bottom: 16px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.VPDoc h2:first-of-type {
  margin-top: 24px;
}
</style>

# Articles

所有文章列表。

## AI & 技术

- [告别独立 VAE？可逆表征自编码器（R²AE）与语义直连像素的共享速度场探索](./reversible-representation-autoencoder-r2ae.md) - *Dec 2, 2026* - 用单一共享速度场实现双向编码与解码，解析双峰端点锚定、Reflow 轨迹拉直与单步加噪适配

- [模型更新之后什么会留下来？多模态评测、视觉判别与 VLM 后训练修复的思考](./vlm-post-train-repair-lora.md) - *Oct 28, 2026* - 剖析代理指标 Hack、参照式评测闭环、几何/精排数据工程与 VLM Repair LoRA 下的能力存留

- [多模态联合训练的底层 Infra 实践：mask-scatter 变长打包、FA3 Block Mask 与 MFU/HFU 拆解](./multimodal-training-infra-mask-scatter-fa3.md) - *Sep 12, 2026* - 从 `concat/split` 到 `mask-scatter` 统一打包、FA3 块掩码融合、MFU/HFU 口径与异构算力精度对齐

- [统一多模态理解与生成架构演进：从离散 VQ 自回归到稀疏 MoE + 单流 Transfusion](./unified-multimodal-transfusion-moe.md) - *Jul 26, 2026* - 梳理多模态生成架构四代演进、单塔混训中的掩码/mRoPE 陷阱与理解/扩散梯度博弈

- [从多视角 Light Stage 到 3DGS 情感数字人：影棚光场采集、动态网格追踪与风格解耦](./light-stage-3dgs-talking-avatar.md) - *May 18, 2026* - 记录多视角光场影棚数据构建、UV 绑定 3DGS 人头重建、情感口型解耦与低延迟推理实践

- [Consistency Model 与 Latent Consistency Model：扩散模型的少步生成革命](./lcm-consistency-model.md) - *Apr 23, 2026* - 从单步生成的理论基石到 LCM-LoRA 的即插即用加速，解析扩散模型的少步生成范式

- [Harness AI Agent：DevOps 智能化的下一代范式](./harness-ai-agent.md) - *Apr 22, 2026* - Harness 平台的 AI Agent 体系，从 Pipeline 自动生成到自主运维的 DevOps 智能化实践

- [从 Tool Use 到 World Model：Agent 为什么开始需要“内在模拟器”](./tool-use-to-world-model.md) - *Apr 19, 2026* - 讨论 Agent 从被动调用工具走向主动预测环境、规划长期行动的关键转折

- [Computer-Using Agent 进入实战期：GUI 自动化为什么重新变热](./computer-using-agent.md) - *Apr 14, 2026* - 从浏览器操作到桌面控制，分析“会点按钮的 Agent”背后的能力跃迁与现实约束

- [MCP、工具调用与 Agent 基建：2026 年的关键不再只是模型参数](./mcp-agent-infrastructure.md) - *Apr 8, 2026* - 为什么 Agent 的竞争力越来越取决于工具接口、上下文管理和执行框架

- [世界模型回归：为什么大家又开始认真谈论 World Model](./world-model-return.md) - *Apr 3, 2026* - 从感知到行动闭环，梳理 world model 在新一代 Agent 语境中的重新崛起

- [SoulX-FlashTalk & FlashHead：消费级 GPU 实时数字人技术](./soulx-flashtalk-flashhead.md) - *Mar 30, 2026* - Soul App AI Lab 开源的两个实时数字人项目，14B 云端高质量与 1.3B 消费级实时方案

- [AutoResearch: 让 AI Agent 自主进行深度学习研究](./autoresearch-karpathy.md) - *Feb 15, 2026* - Andrej Karpathy 的实验性项目，探索让 AI Agent 自主进行深度学习研究

- [Building AI Agents: A Comprehensive Guide](./agent-development-guide.md) - *Feb 28, 2026* - 深入探讨 AI Agent 架构，包括 ReAct、Plan-and-Execute 和 Multi-Agent 模式

## 工具 & 教程

- [如何使用 VitePress 搭建个人博客](./building-blog.md) - *Dec 15, 2025* - 从零开始使用 VitePress 搭建一个简洁高效的静态博客

## 杂记

- [我的桌面装备 2026](./my-desk-setup-2026.md) - *Mar 28, 2026* - 一个研究生的桌面EDC分享：MacBook、4K显示器、机械键盘、降噪耳机等

- [Weekly Reading #1 - 有趣的链接分享](./weekly-reading.md) - *Jan 10, 2026* - 本周阅读的一些有趣文章、工具和资源分享

---

 [← Back to Home](../)
