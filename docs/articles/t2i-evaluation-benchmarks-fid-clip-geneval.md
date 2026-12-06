# 图像生成评测指标全景：FID、CLIPScore、GenEval 与 VLM-as-a-Judge 的优缺点

*Published: September 24, 2026*

> 怎么科学地判断一个图像生成模型“变好了”？从经典的分布距离指标到现代多模态大模型裁判，每种评测方法都只照亮了真实画质的某一个侧面。


![图像生成分层评测体系](/diagrams/t2i-eval-stratified.svg)

## 一、分布统计类指标：FID 与 rFID

**FID（Fréchet Inception Distance）** 用预训练 Inception-v3 提取真实图像集与生成图像集的特征，假设两者服从多元高斯分布并计算 Fréchet 距离。
- **优点**：计算全自动、对整体分布多样性与模式坍缩敏感，适合作为图像重建（rFID）和类条件生成（ImageNet-256 gFID）的基准尺子；
- **局限**：Inception-v3 特征空间偏旧，对现代高美学、强指令遵循的开放域文生图模型区分度很差——很多肉眼极度惊艳的模型在 COCO-FID 上反而分数一般。

## 二、图文相似度与组合指令基准：CLIPScore 与 GenEval

- **CLIPScore**：计算生成图与 Prompt 的 CLIP 余弦相似度，简单快速，但呈现经典的“词袋（Bag-of-Words）”盲区——面对“红苹果在蓝杯子左边”与“蓝苹果在红杯子左边”，CLIPScore 往往分不清空间关系和属性绑定。
- **GenEval**（Ghosh et al., NeurIPS 2023）：针对上述痛点，引入目标检测器（Mask2Former）+ 属性分类器，按**单物体、双物体、计数、颜色、相对位置、颜色属性绑定**六个维度做自动化结构化验证，已成为衡量文生图组合指令遵循能力的核心开源基准之一。

## 三、美学与人类偏好模型：Reward Models 与 VLM-as-a-Judge

为了衡量构图美感、物理常识、文字排版与复杂指令满足度，近年评测全面走向 **Reward Model（如 PickScore、HPSv2、ImageReward、UnifiedReward）** 和 **VLM-as-a-Judge**：

1. **Checklist 拆解评测**：先根据 Prompt 自动拆出若干原子化检查项（例如“主体数量是否为 3”、“招牌文字是否准确无乱码”、“人物手部是否自然”），让 VLM 逐项做二元视觉核验，大幅降低笼统打分的幻觉与方差；
2. **Pairwise Arena（盲测胜率 / GSB）**：将两个模型的生成结果匿名并排展示给人类或强裁判模型，输出 Good / Same / Bad 胜率，是最接近真实用户体验的终极准绳。

## 四、实用评测原则

没有任何单一指标可以通吃全部维度。成熟的评测体系通常是分层的：**重建与分布看 PSNR/rFID，组合控制看 GenEval，文字看 OCR F1/NED，复杂美学与人类偏好则靠 Checklist 裁判 + 盲测 Arena 兜底**。

---

[← Back to Articles](./)
