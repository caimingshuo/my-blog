# 多任务与多模态联合训练中的梯度冲突、尺度失衡与 PCGrad 损失配比

*Published: July 15, 2026*

把自回归语言建模（Cross-Entropy）和连续视觉生成（Flow Matching / 扩散速度回归 MSE）放进同一个共享 Transformer 主干里联合训练，最容易犯的第一个错是顺手写下 $L = L_{\text{CE}} + L_{\text{MSE}}$。训练脚本跑得很顺，总 loss 曲线也在稳步往下掉，可只要把两个子任务的验证指标拆开看，经常会出现两边差得很远的情况。要么文本理解稳步上升，图像去噪曲线却几乎不动；要么视觉生成勉强能看，语言能力却比单训基线掉了一大截。

两个任务在进入共享主干之前，就已经在梯度量级和梯度方向上冲突了，模型容量往往不是主要原因。这两笔数学账不算清楚，调损失权重就只能靠猜。

![多模态梯度冲突与 PCGrad 法平面投影](/diagrams/pcgrad-gradient-projection.svg)

## CE 和 MSE 的梯度量级为什么差一个数量级

推动参数移动的是反向传播到共享主干隐状态 $h$ 上的梯度 L2 范数，损失函数的数值大小本身说明不了什么。很多初学者看 loss 数值调权重，见 Cross-Entropy 在 `3.0` 左右、MSE 在 `0.5` 左右，就觉得两者也就差个几倍，实际的差距要大得多。把两个分支的梯度推一遍，代几个真实维度进去，就能看出量级差距有多大。

先看词表大小为 $V$（比如 $V = 128000$）的自回归交叉熵。设模型输出的 logits 为 $z = W_{\text{lm}} h$，经过 Softmax 得到概率分布 $p$，真实标签为 one-hot 向量 $y$。单个文本 token 的损失对 logits 的梯度是

$$
\frac{\partial L_{\text{CE}}}{\partial z} = p - y
$$

其中 $W_{\text{lm}}$ 是输出投影矩阵，$h$ 是共享主干的隐状态。计算这个梯度向量的 L2 范数平方。

$$
\begin{aligned}
\lVert p - y \rVert_2^2 &= \sum_{i=1}^{V} (p_i - y_i)^2 && \text{按分量展开} \\
&= (1 - p_y)^2 + \sum_{i \neq y} p_i^2 && \text{代入 one-hot 的 } y
\end{aligned}
$$

其中 $p_y$ 是模型分给正确词的概率，$p_i$ 是分给第 $i$ 个词的概率。代几个训练阶段的典型数字进去。

- 训练初期，模型接近均匀预测，$p_i \approx 1/V \approx 8 \times 10^{-6}$，此时 $\lVert p - y \rVert_2 \approx 1.00$；
- 训练中期，模型对正确词已经有了 $p_y = 0.5$ 的把握，其余概率分散在多个候选词上，此时 $\lVert p - y \rVert_2 \approx 0.50$；
- 哪怕到训练后期 $p_y = 0.8$，$\lVert p - y \rVert_2$ 依然有 $0.20$ 以上。

再乘上输出投影矩阵的转置 $W_{\text{lm}}^{T}$，反传到主干隐状态 $h$ 上的梯度是

$$
\frac{\partial L_{\text{CE}}}{\partial h} = W_{\text{lm}}^{T} \cdot (p - y)
$$

文本分支给到共享层的单 token 梯度始终比较强，并且随训练进程缓慢平稳地衰减。

再看连续视觉速度回归（Flow Matching / Diffusion MSE）。假设视觉 VAE 潜变量经过 $2 \times 2$ patchify 之后，单个视觉 token 的通道维度为 $D$（实际架构里常见 $D = 64$、$128$ 甚至 $256$）。标准实现按通道维度取均值计算均方误差。

$$
L_{\text{MSE}} = \underbrace{\frac{1}{D}}_{\text{按通道取均值}} \cdot \lVert v_{\theta} - v^{*} \rVert_2^2
$$

其中 $v_{\theta}$ 是视觉预测头的输出，$v^{*}$ 是目标速度。对视觉预测头输出 $v_{\theta}$ 求导。

$$
\begin{aligned}
\frac{\partial L_{\text{MSE}}}{\partial v_{\theta}} &= \frac{1}{D} \cdot 2 \cdot (v_{\theta} - v^{*}) && \text{对平方的模长求导} \\
&= \frac{2}{D} \cdot (v_{\theta} - v^{*}) && \text{合并系数}
\end{aligned}
$$

假设潜空间已做单位方差归一化，每个通道的典型速度预测误差均方根为 $\sigma$（一般在 $0.5 \sim 0.8$ 之间）。$D$ 个通道拼起来的误差向量模长是 $\lVert v_{\theta} - v^{*} \rVert_2 \approx \sqrt{D} \cdot \sigma$，代回上面一式，单 token 的输出梯度 L2 范数是

$$
\begin{aligned}
\left\lVert \frac{\partial L_{\text{MSE}}}{\partial v_{\theta}} \right\rVert_2 &\approx \frac{2}{D} \cdot \lVert v_{\theta} - v^{*} \rVert_2 && \text{对上一式取模长} \\
&\approx \frac{2}{D} \cdot \sqrt{D} \cdot \sigma && \text{代入 } \lVert v_{\theta} - v^{*} \rVert_2 \approx \sqrt{D} \cdot \sigma \\
&= \frac{2}{\sqrt{D}} \cdot \sigma
\end{aligned}
$$

和文本分支相比，分母上多了一个 $\sqrt{D}$。代具体数字算一下。$D = 64$、$\sigma = 0.7$ 时，

$$
\begin{aligned}
\left\lVert \frac{\partial L_{\text{MSE}}}{\partial v_{\theta}} \right\rVert_2 &= \frac{2}{\sqrt{D}} \cdot \sigma \\
&= \frac{2}{\sqrt{64}} \cdot 0.7 = \frac{2}{8} \cdot 0.7 = 0.175
\end{aligned}
$$

潜变量更宽，$D = 256$、$\sigma = 0.5$ 时，这个范数只有

$$
\frac{2}{\sqrt{D}} \cdot \sigma = \frac{2}{\sqrt{256}} \cdot 0.5 = \frac{2}{16} \cdot 0.5 = 0.0625
$$

这比同时期 Cross-Entropy 的梯度小了一个数量级。

除此之外还有两个因素，时间步之间的异方差性，以及模态 token 数量带来的归约分母问题。先看第一个。在 Flow Matching 里，输入是 $x_t = (1 - t) \cdot x_0 + t \cdot x_1$，目标速度是 $v^{*} = x_1 - x_0$。在不同噪声时间步 $t$ 上，最优预测的条件方差差异很大。高噪声区（接近纯噪声）只能猜均值，误差方差大。低噪声区（接近清晰图）误差小，但对高频很敏感。

批次归约分母还会带来量级错位，这一处更难注意到。假设一个多模态微批次里包含 $512$ 个文本 token 和 $4096$ 个视觉 patch token（图文比例 $1 : 8$）。很多代码习惯把两个任务的损失各自按本模态的 token 数取平均

$$
\begin{aligned}
L_{\text{CE}} &= \frac{1}{N_{\text{txt}}} \sum l_{\text{txt}} \\
L_{\text{MSE}} &= \frac{1}{N_{\text{img}}} \sum l_{\text{img}}
\end{aligned}
$$

再直接相加。其中 $N_{\text{txt}}$、$N_{\text{img}}$ 是一个微批次里文本 token、视觉 token 的个数。$l_{\text{txt}}$、$l_{\text{img}}$ 是单个 token 上的损失，求和遍及本模态的全部 token。算一下单个样本反传到共享层时的总梯度贡献，文本分支的梯度被除以 $512$，视觉分支的梯度被除以 $4096$。哪怕每个 token 的原始梯度完全一样，光是分母就把视觉分支每个 token 的权重压低了 8 倍。

$$
\begin{aligned}
&\underbrace{\frac{1}{N_{\text{img}}}}_{\text{视觉 token 的权重}} \Big/ \underbrace{\frac{1}{N_{\text{txt}}}}_{\text{文本 token 的权重}} \\
&= \frac{N_{\text{txt}}}{N_{\text{img}}} = \frac{512}{4096} = \frac{1}{8}
\end{aligned}
$$

反过来，如果把所有 token 混在同一个分母 $N_{\text{txt}} + N_{\text{img}}$ 下求和平均，当某个批次恰好塞进几条纯长文本数据时，视觉分支的有效学习率又会剧烈抖动。所以在做尺度对齐之前，必须先把分母口径定下来，明确任务权重是按样本级均等还是按 token 级均等来定义。

## 尺度对齐之后，动态加权在扩散任务里为什么不稳

知道了症结，最务实的第一步是在共享主干的交汇层挂前反向钩子，直接统计两个任务各自反传到同一组共享参数上的梯度 L2 范数 $\lVert g_{\text{CE}} \rVert_2$ 和 $\lVert g_{\text{MSE}} \rVert_2$，这一步不用盯着 loss 曲线拍脑袋。先用一个静态缩放系数把两者的梯度范数对齐到同一数量级，再结合单训基线微调。

文献里也提出过不少自动调权方案，最著名的两个是同方差不确定性加权（Homoscedastic Uncertainty Weighting）和 GradNorm。前者把任务权重参数化成可学习的观测噪声方差 $\sigma_i$。

$$
L_{\text{total}} = \underbrace{\frac{1}{2 \sigma_1^2} \cdot L_1}_{\text{任务 1 的项}} + \underbrace{\frac{1}{2 \sigma_2^2} \cdot L_2}_{\text{任务 2 的项}} + \log(\sigma_1 \cdot \sigma_2)
$$

其中 $L_1$、$L_2$ 是两个任务各自的损失，$\sigma_1$、$\sigma_2$ 是它们可学习的观测噪声方差，前两项的系数就是任务权重。

后者实时追踪每个任务的相对下降进度

$$
r_i(t) = \frac{L_i(t) \,/\, L_i(0)}{\operatorname{mean}_j \left( L_j(t) \,/\, L_j(0) \right)}
$$

其中 $L_i(t)$ 是任务 $i$ 训练到 $t$ 时的损失，$L_i(0)$ 是它一开始的损失，$\operatorname{mean}_j$ 是对所有任务取平均。反过来对权重本身求梯度，让各任务在共享层的梯度范数朝 $G_{\text{avg}} \cdot r_i(t)^{\alpha}$ 靠拢，进度落队的任务权重要加大。

这两套方法在图像分类加语义分割这类平稳多任务上很管用，搬到 LLM 加扩散的联合训练里经常不适用。原因是扩散 MSE 随时间步 $t$ 采样的单步方差太大。某一步恰好采到一堆高噪样本，$L_{\text{MSE}}(t)$ 突然飙高，GradNorm 会以为视觉任务退步了，把权重大幅拉高。下一步采到低噪样本，又大幅降下来。不给统计量加上很重的指数滑动平均（EMA），也不限制权重变化的上下界，动态加权反而会带来剧烈的震荡。

## 方向冲突与 PCGrad 的数值例子

就算把两个任务的梯度范数拉到一样大，还有方向冲突（Gradient Conflict）的问题。

设共享参数 $\theta$ 上，文本任务和视觉任务的梯度向量分别为 $g_1$ 和 $g_2$。只要内积 $g_1 \cdot g_2 < 0$（夹角超过 $90^\circ$），沿 $g_1$ 方向迈步就会让任务 2 的损失上升。在多模态场景里，这种冲突来自两边对表征的需求本身有矛盾。语言理解追求语义不变性，一只猫无论在画面左上角还是右下角、偏暗还是偏亮，中间特征最好尽量归一化到同一个猫概念里。连续视觉生成追求空间与纹理等变性，猫的胡须偏了一像素、光影暖了一度，潜变量必须如实编码出来。同一套稠密权重被要求同时满足不变性和等变性，梯度夹角频频超过 $90^\circ$ 是必然的。

PCGrad（Projecting Conflicting Gradients）的做法是，$g_1$ 里有一部分分量和 $g_2$ 方向相反，就把这部分负投影去掉，把 $g_1$ 投影到 $g_2$ 的法平面上，反过来也一样。

$$
\begin{aligned}
&\text{若 } g_1 \cdot g_2 < 0 \\[2pt]
g_1' &= g_1 - \underbrace{\frac{g_1 \cdot g_2}{\lVert g_2 \rVert^2} \cdot g_2}_{\text{要去掉的负投影}} \\
g_2' &= g_2 - \frac{g_2 \cdot g_1}{\lVert g_1 \rVert^2} \cdot g_1 && \text{反过来一样} \\
g_{\text{pc}} &= g_1' + g_2' && \text{合成更新梯度}
\end{aligned}
$$

其中 $g_1'$、$g_2'$ 是投影后的梯度，$g_{\text{pc}}$ 是合成的更新梯度。

代一组具体数字，看 PCGrad 在尺度失衡叠加方向冲突时解决了什么，又在什么地方失效。

假设某一步 $\lVert g_1 \rVert = 10$（文本），$\lVert g_2 \rVert = 1$（视觉），两者夹角 $\theta$ 约 $143^\circ$（$\cos\theta = -0.8$），因此内积为

$$
\begin{aligned}
g_1 \cdot g_2 &= \lVert g_1 \rVert \cdot \lVert g_2 \rVert \cdot \cos\theta \\
&= 10 \cdot 1 \cdot (-0.8) = -8 && \text{代入}
\end{aligned}
$$

- 如果直接相加 $g_{\text{sum}} = g_1 + g_2$，算它和视觉梯度的内积，$g_{\text{sum}} \cdot g_2 = g_1 \cdot g_2 + \lVert g_2 \rVert^2 = -8 + 1 = -7 < 0$。视觉任务的损失没有下降，还被文本梯度往反方向推了一把。
- 现在套用 PCGrad，结果如下。

  $$
  \begin{aligned}
  g_1' &= g_1 - \frac{-8}{1} \cdot g_2 && \text{代入 } -8 \text{ 和 } 1 \\
       &= g_1 + 8 \cdot g_2 \\
  g_2' &= g_2 - \frac{-8}{100} \cdot g_1 && \text{代入 } \lVert g_1 \rVert^2 = 100 \\
       &= g_2 + 0.08 \cdot g_1 \\
  g_{\text{pc}} &= g_1' + g_2' \\
       &= 1.08 \cdot g_1 + 9 \cdot g_2
  \end{aligned}
  $$

  验证合成方向和两个原梯度的内积，代入 $g_1 \cdot g_1 = 100$、$g_2 \cdot g_2 = 1$ 和 $g_1 \cdot g_2 = -8$。

  $$
  \begin{aligned}
  g_{\text{pc}} \cdot g_1 &= 1.08 \cdot 100 + 9 \cdot (-8) \\
                          &= 108 - 72 = +36 > 0 \\
  g_{\text{pc}} \cdot g_2 &= 1.08 \cdot (-8) + 9 \cdot 1 \\
                          &= -8.64 + 9 = +0.36 > 0
  \end{aligned}
  $$

  两个内积都变成了正数。PCGrad 自动放大了弱势任务 $g_2$ 的系数，把视觉任务从 $-7$ 拉回到 $+0.36$。

PCGrad 有两个绕不开的上限。

第一个是几何上的退化。算一下投影后梯度的模长。对于任意冲突夹角 $\theta \in (90^\circ, 180^\circ)$，把 $g_1$ 投影到 $g_2$ 的法平面上以后，模长变成 $\lVert g_1' \rVert = \lVert g_1 \rVert \cdot \sin(\theta)$。如果两个任务只是偶尔冲突（比如 $\theta \approx 100^\circ$，$\sin(100^\circ) \approx 0.98$），PCGrad 几乎无损地消除了干扰。如果某几层的表征目标完全相反，夹角常年接近 $170^\circ$ 甚至 $180^\circ$（$\sin(170^\circ) \approx 0.17$），投影完之后 $g_1'$ 和 $g_2'$ 的有效模长都缩小近九成。两个任务确实互不干扰了，代价是它们都几乎停在原地。

第二个是分布式显存。标准 PCGrad 要求分别执行每个子任务的反向传播，在内存中同时保存多份完整参数规模的梯度张量，再做全局内积与逐参数投影。在百亿参数、叠满 ZeRO/FSDP 切分的集群训练里，要多存一份全量梯度缓冲，还要额外的跨卡通信，代价往往高到不能接受。

同家族的还有 MGDA（Multiple Gradient Descent Algorithm）和 CAGrad。MGDA 在所有任务梯度的凸包里找一个模长最小的向量

$$
g^{*} = \min_{\alpha \in [0, 1]} \, \lVert \alpha \, g_1 + (1 - \alpha) \, g_2 \rVert_2^2
$$

理论上能严格保证帕累托最优的下降方向，其中 $\alpha$ 是两个梯度做凸组合的系数。但对它做一下一维求导，会看到一个关键的边界条件。

$$
\begin{aligned}
&\lVert \alpha g_1 + (1 - \alpha) g_2 \rVert_2^2 \\
&= \lVert g_2 \rVert_2^2 + 2 \alpha \, g_2 \cdot (g_1 - g_2) + \alpha^2 \lVert g_1 - g_2 \rVert_2^2 && \text{展开} \\
&\frac{\mathrm{d}}{\mathrm{d} \alpha}\,(\text{上式}) = 2 \, g_2 \cdot (g_1 - g_2) + 2 \alpha \lVert g_1 - g_2 \rVert_2^2
\end{aligned}
$$

当 $\lVert g_1 \rVert \gg \lVert g_2 \rVert$ 时，凸包里模长最小的点几乎贴在模长更小的那个梯度 $g_2$ 上（$\alpha^{*} \to 0$，$\alpha^{*}$ 是让模长最小的那个系数）。不先做梯度归一化，MGDA 就会几乎抛弃大梯度任务，完全偏向弱梯度任务。所以无论用 PCGrad、MGDA 还是 CAGrad，都要先对齐尺度，再处理方向。

## 什么时候该从调优化器转向改架构

优化器之外还有架构这一侧。在多模态联合训练中逐层统计 $\cos(g_1, g_2)$，通常会看到一个层级上的规律。越靠近跨模态交互的注意力层，文本和视觉梯度往往越温和，甚至正相关，因为两边都需要精准对齐上下文。负余弦冲突剧烈的层几乎都集中在中深层的稠密 FFN 权重上，因为 FFN 承担了大部分模态特异的非线性特征变换与知识存储。如果拉平了尺度以后，核心 FFN 层的 $\cos(g_1, g_2)$ 依然长期停在显著负值区间，靠优化器就解决不了了，是共享参数空间的自由度本身不够用。

现代多模态大模型普遍转向架构级的解耦，就是为了绕开这个问题。
- **硬隔离路线**（如 Mixture-of-Transformers，MoT），只在注意力计算层让文本和视觉共享同一条序列上下文，在冲突最剧烈的 QKV 投影和 FFN 层给两个模态分配彼此独立的参数矩阵。两个任务的梯度在 FFN 里碰不到，冲突直接归零。
- **软隔离路线**（如细粒度稀疏 MoE），把稠密 FFN 拆成几十上百个小专家，让路由器在训练中自己学会把语义抽象的 token 送到一组专家、把高频去噪的 token 送到另一组专家，既留出跨模态协作的通道，又大幅降低了参数争抢。

工程落地时，要判断当前是正协同还是负冲突，最可靠的办法是做一组严格的置零对照消融，靠猜不行。保持完全相同的数据流、batch 结构和训练步数，分别把理解任务或生成任务的损失权重置为 `0`，跑两条单训基线，再和联合训练对比。如果混训指标明显低于单训，说明当前共享方式下负向梯度冲突已经压过了跨模态收益。这时不要再在损失权重小数点后两位上纠缠，该调整数据采样配比就调整采样，该在架构里加参数隔离就拆层，这样才能解决根本问题。

---

[← Back to Articles](./)
