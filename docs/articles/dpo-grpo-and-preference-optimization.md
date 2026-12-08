# 从 RLHF (PPO) 到 DPO 与 GRPO 的大模型后训练偏好优化对比

*Published: November 16, 2026*

大模型后训练过去三年走过一条折返路线。早期大家用 PPO 做 RLHF，被四个大模型同驻显存的工程复杂度和脆弱的超参折磨得够呛。接着 DPO 出现，用几行闭式推导把强化学习变成了监督学习，一度让人以为在线 RL 已经过时。没过两年，推理模型和复杂多模态生成成了主要的场景，社区又通过 GRPO 重新大规模回到在线强化学习。

这一来一回有它的原因。把 PPO、DPO、GRPO 放在同一条数学推导和显存账上对比，会看到它们一直在处理同一个矛盾，如何在显存、采样成本和梯度方差都不失控的前提下，给策略模型提供既贴合当前分布、又足够抗作弊的优化信号。

![PPO vs DPO vs GRPO 架构对比](/diagrams/dpo-vs-grpo-pipeline.svg)

## 从 KL 正则目标推导 DPO，奖励模型和配分函数怎么消掉

PPO、DPO 和 GRPO 在最顶层瞄准的是同一个数学目标。给定提示 $x$，我们希望策略模型 $\pi(y \mid x)$ 生成的回复 $y$ 拿到尽可能高的奖励 $r(x, y)$，同时不要偏离初始参考策略 $\pi_{\text{ref}}(y \mid x)$ 太远，防止模型为了刷分把原本的语言能力或视觉先验全丢光。写成带 KL 散度正则的期望最大化问题是

$$
\begin{aligned}
\max_{\pi}\ \ J(\pi) &= \underbrace{\mathbb{E}_{y \sim \pi(\cdot \mid x)}[\, r(x, y) \,]}_{\text{期望奖励}} \\
&- \underbrace{\beta \cdot D_{\mathrm{KL}}\big( \pi(\cdot \mid x) \,\|\, \pi_{\text{ref}}(\cdot \mid x) \big)}_{\text{偏离参考策略的惩罚}}
\end{aligned}
$$

其中 $J(\pi)$ 是要最大化的目标，$\beta$ 是 KL 正则项的系数，$D_{\mathrm{KL}}$ 是两个分布之间的 KL 散度。

经典 RLHF 用 PPO 直接求解这个目标，先训一个独立的奖励模型 $r_{\phi}(x, y)$，再在线采样，配合一个同样庞大的 Critic（价值网络）去估计每一步的优势值 $A_t$。DPO（Direct Preference Optimization）的切入点是，上面的优化问题存在精确的解析最优解。

把 $J(\pi)$ 里的 KL 散度展开，一步步变形。

$$
\begin{aligned}
J(\pi) &= \mathbb{E}_{y \sim \pi}\Big[\, r(x, y) - \beta \cdot \log \frac{\pi(y \mid x)}{\pi_{\text{ref}}(y \mid x)} \,\Big] && \text{展开 KL 散度} \\
&= -\beta \cdot \mathbb{E}_{y \sim \pi}\Big[ \log \frac{\pi(y \mid x)}{\pi_{\text{ref}}(y \mid x) \cdot \exp(r(x, y) / \beta)} \Big] && \text{提出 } -\beta
\end{aligned}
$$

为了把括号里的分母凑成一个合法的概率分布，我们引入归一化配分函数

$$
Z(x) = \sum_{y} \pi_{\text{ref}}(y \mid x) \cdot \exp\big( r(x, y) / \beta \big)
$$

并定义目标分布。

$$
\pi^{*}(y \mid x) = \frac{1}{Z(x)} \cdot \pi_{\text{ref}}(y \mid x) \cdot \exp\big( r(x, y) / \beta \big)
$$

把 $Z(x)$ 乘进分子分母再拆出来，$J(\pi)$ 变成

$$
\begin{aligned}
J(\pi) &= -\beta \cdot \mathbb{E}_{y \sim \pi}\Big[ \log \frac{\pi(y \mid x)}{\pi^{*}(y \mid x)} \Big] + \beta \cdot \log Z(x) \\
&= \underbrace{-\beta \cdot D_{\mathrm{KL}}\big( \pi(\cdot \mid x) \,\|\, \pi^{*}(\cdot \mid x) \big)}_{\text{KL 散度}} + \underbrace{\beta \cdot \log Z(x)}_{\text{和 } \pi \text{ 无关}}
\end{aligned}
$$

$\beta \cdot \log Z(x)$ 和待优化的策略 $\pi$ 无关，KL 散度恒大于等于 0（当且仅当两个分布完全相等时取 0），所以 $\pi^{*}(y \mid x)$ 是全局唯一的最优策略。

配分函数 $Z(x)$ 要对整个输出空间求和，这个空间是指数级规模，根本算不出来，所以这条公式在传统的 RL 里没法直接用。DPO 把上式两边取对数，用最优策略 $\pi^{*}$ 反解出奖励函数 $r(x, y)$。

$$
\begin{aligned}
\log \pi^{*}(y \mid x) &= \log \pi_{\text{ref}}(y \mid x) - \log Z(x) + \frac{r(x, y)}{\beta} && \text{取对数} \\
r(x, y) &= \beta \cdot \log \frac{\pi^{*}(y \mid x)}{\pi_{\text{ref}}(y \mid x)} + \beta \cdot \log Z(x) && \text{反解}
\end{aligned}
$$

人类偏好数据给的是同一提示 $x$ 下的成对比较 $(y_w, y_l)$（$y_w$ 胜过 $y_l$），里面没有绝对分数。在 Bradley-Terry 偏好模型下，$y_w$ 胜出的概率只取决于两条回复的奖励差值。

$$
P(y_w > y_l \mid x) = \sigma\big( \underbrace{r(x, y_w) - r(x, y_l)}_{\text{两条回复的奖励差}} \big)
$$

其中 $\sigma$ 是 sigmoid 函数。把刚刚反解出来的 $r(x, y)$ 代入相减。$\beta \cdot \log Z(x)$ 只依赖输入 $x$、不依赖输出 $y$，相减时正好抵消。于是可以直接用参数化策略 $\pi_{\theta}$ 替换 $\pi^{*}$，通过最大似然得到 DPO 损失。

$$
\begin{gathered}
\begin{aligned}
\hat{r}_{\theta}(x, y) &= \beta \cdot \log \frac{\pi_{\theta}(y \mid x)}{\pi_{\text{ref}}(y \mid x)} && \text{代入相减后剩下的部分}
\end{aligned} \\[4pt]
\begin{aligned}
L_{\text{DPO}}(\theta) = -\mathbb{E}_{(x, y_w, y_l)}\Big[ &\log \sigma\big( \hat{r}_{\theta}(x, y_w) \\
&- \hat{r}_{\theta}(x, y_l) \big) \Big]
\end{aligned}
\end{gathered}
$$

其中 $\hat{r}_{\theta}(x, y)$ 是策略 $\pi_{\theta}$ 隐含的奖励，$L_{\text{DPO}}(\theta)$ 是 DPO 损失。再对参数 $\theta$ 求一次梯度，优化机制就看得很清楚了。

$$
\begin{aligned}
\nabla_{\theta} L_{\text{DPO}}(\theta) = -\beta \cdot \mathbb{E}\Big[ &\underbrace{\sigma\big( \hat{r}_{\theta}(x, y_l) - \hat{r}_{\theta}(x, y_w) \big)}_{\text{权重}} \\
&\cdot \big( \nabla_{\theta} \log \pi_{\theta}(y_w \mid x) - \nabla_{\theta} \log \pi_{\theta}(y_l \mid x) \big) \Big]
\end{aligned}
$$

其中 $\hat{r}_l$ 和 $\hat{r}_w$ 是 $\hat{r}_{\theta}(x, y_l)$ 和 $\hat{r}_{\theta}(x, y_w)$ 的简写。当模型给差回复的隐式打分 $\hat{r}_l$ 高于好回复 $\hat{r}_w$ 时，权重 $\sigma(\hat{r}_l - \hat{r}_w)$ 接近 $1$，梯度会推高 $y_w$ 的对数概率、压低 $y_l$ 的对数概率。一旦分清了高下，权重自动衰减。这个过程既不用 Reward Model 和 Critic，也不用在线采样，显存和工程复杂度直接少了一半。

## 离线 DPO 为什么会遇到瓶颈，似然位移的数值例子

DPO 的推导本身是成立的，但大规模落地以后，很快出现了两个绕不过去的问题，离线分布漂移（Off-policy Drift）和似然位移（Likelihood Displacement）。

看一个简单的数值例子。设 $\beta = 0.1$，某条偏好对 $(y_w, y_l)$ 在参考模型下的对数概率都是 $\log \pi_{\text{ref}}(y_w) = -10.0$、$\log \pi_{\text{ref}}(y_l) = -10.0$。对比训练中可能出现的两种策略状态。

$$
\begin{aligned}
&\text{状态 A（理想更新）} \\
\log \pi_{\theta}(y_w) &= -8.0, \qquad \log \pi_{\theta}(y_l) = -12.0 \\
\text{隐式奖励差} &= 0.1 \times \big[ (-8.0 - (-10.0)) - (-12.0 - (-10.0)) \big] \\
&= 0.1 \times \big[ 2.0 - (-2.0) \big] = 0.1 \times 4.0 = +0.40 \\
\text{DPO Loss} &= -\log \sigma(0.40) \approx 0.513 \\[6pt]
&\text{状态 B（似然坍缩）} \\
\log \pi_{\theta}(y_w) &= -14.0, \qquad \log \pi_{\theta}(y_l) = -18.0 \\
\text{隐式奖励差} &= 0.1 \times \big[ (-14.0 - (-10.0)) - (-18.0 - (-10.0)) \big] \\
&= 0.1 \times \big[ (-4.0) - (-8.0) \big] = 0.1 \times 4.0 = +0.40 \\
\text{DPO Loss} &= -\log \sigma(0.40) \approx 0.513
\end{aligned}
$$

在 DPO 损失函数看来，状态 A 和状态 B 完全等价，Loss 一模一样。状态 B 里两条回复的对数概率只是整体往下移了同样的量，差值没有变。但好回复 $y_w$ 的生成概率实际上跌了 $\exp(-4) \approx 54$ 倍。

这种情况在离线 DPO 训练里经常发生。当 $y_w$ 和 $y_l$ 共享大量相似前缀或句式时，$\nabla_{\theta} \log \pi_{\theta}(y_w)$ 和 $\nabla_{\theta} \log \pi_{\theta}(y_l)$ 之间存在很强的正内积（梯度耦合）。梯度下降为了快速把 $y_l$ 往下压，往往会顺手把共享相似特征的 $y_w$ 一起拽下去。只要把 $y_l$ 压得比 $y_w$ 更狠，DPO Loss 照样一路下降。从 $y_w$ 和 $y_l$ 一起挤出来的概率质量，全流进了离线数据集从未覆盖过的分布外（OOD）区域。最终表现为模型开始复读、输出莫名其妙的格式，基础能力也跟着退化。

还有一个更根本的局限，缺少在线探索。数学证明、代码求解、或者复杂多元素构图这类任务，正确答案在初始策略里的概率可能很低。离线数据里如果本身就没有覆盖到高阶解法，DPO 再怎么在旧样本上拉大差值，也变不出模型从未试错过的更优解。

## GRPO 去掉 Critic，降低在线强化学习的成本

既然还是得回到在线 RL，先算一下最初让大家放弃 PPO 的显存账。

以一个 7B 参数的模型为例，采用标准的 BF16 训练加 FP32 AdamW 优化器状态。一个可训练模型每个参数要占的字节是三项的和。

$$
\underbrace{2}_{\text{权重}} + \underbrace{2}_{\text{梯度}} + \underbrace{12}_{\text{FP32 主权重与一二阶矩}} = 16\ \text{字节/参数}
$$

按 7B 个参数算，一个可训练模型是 112 GB。一个冻结模型只需 $2$ 字节/参数，也就是 14 GB。

$$
\begin{aligned}
7\,\text{B} \times 16\ \text{字节} &= 112\,\text{GB} && \text{可训练的模型} \\
7\,\text{B} \times 2\ \text{字节} &= 14\,\text{GB} && \text{冻结的模型}
\end{aligned}
$$

在经典 PPO 里，要同时常驻四个模型，可训练 Policy（112 GB）、可训练 Critic（112 GB）、冻结 Reference（14 GB）和冻结 Reward Model（14 GB），合计 252 GB。

$$
\underbrace{112}_{\text{Policy}} + \underbrace{112}_{\text{Critic}} + \underbrace{14}_{\text{Reference}} + \underbrace{14}_{\text{Reward Model}} = 252\ \text{GB}
$$

这还没算激活值和长序列 KV Cache。而且在文本推理和图像生成中，奖励往往只在整条序列结束时才给一次（稀疏终局奖励），要让这个 112 GB 的 Critic 在中间每个 token 上精准预测未来的期望收益，方差极大，很难训稳。

GRPO（Group Relative Policy Optimization）的做法是保留在线采样探索，去掉 Critic 网络，直接省下 112 GB 的可训练状态。如果再搭配可验证规则奖励（数学判题、代码单测、或轻量外部裁判服务），连本地 Reward Model 都省了。

没有 Critic，基线（Baseline）从哪里来？GRPO 对同一个 Prompt $x$，用旧策略 $\pi_{\text{old}}$ 并行采出一组共 $G$ 条完整候选 $\{o_1, \ldots, o_G\}$，分别打分 $\{r_1, \ldots, r_G\}$，然后直接用组内的均值和标准差做归一化，当作整条轨迹所有 token 共享的相对优势。

$$
A_i = \frac{r_i - \operatorname{mean}(r_1, \ldots, r_G)}{\operatorname{std}(r_1, \ldots, r_G) + \varepsilon}
$$

其中 $A_i$ 是第 $i$ 条候选的相对优势，$\varepsilon$ 是加在分母上的小量。

配合 PPO 式的裁剪代理目标和无偏 KL 估计量（Schulman 的 k3 估计器 $D_{\mathrm{KL}} \approx \pi_{\text{ref}} / \pi_{\theta} - \log(\pi_{\text{ref}} / \pi_{\theta}) - 1$，保证每一步非负且低方差），GRPO 的核心目标写成

$$
\begin{aligned}
&L_{\text{GRPO}}(\theta) = \mathbb{E}_{x,\ \{o_i\} \sim \pi_{\text{old}}}\Bigg[ \frac{1}{G} \sum_{i=1}^{G} \frac{1}{\lvert o_i \rvert} \sum_{t=1}^{\lvert o_i \rvert} \\
&\qquad \Big( \min\big( \rho_{i,t} \cdot A_i,\ \operatorname{clip}(\rho_{i,t},\ 1 - \varepsilon,\ 1 + \varepsilon) \cdot A_i \big) - \beta \cdot D_{\mathrm{KL}}(\pi_{\theta} \,\|\, \pi_{\text{ref}}) \Big) \Bigg]
\end{aligned}
$$

其中重要性采样比率是

$$
\rho_{i,t} = \frac{\pi_{\theta}(o_{i,t} \mid x, o_{i,<t})}{\pi_{\text{old}}(o_{i,t} \mid x, o_{i,<t})}
$$

$o_{i,t}$ 是第 $i$ 条输出的第 $t$ 个 token，$o_{i,<t}$ 是它前面的 token，$\lvert o_i \rvert$ 是第 $i$ 条输出的 token 数。

把 GRPO 往深处推，公式里还有两个数值偏置（后来在 Dr.GRPO 等工作里被明确指了出来）。

- **长度归一化偏置**，注意上面求和里的 $1 / \lvert o_i \rvert$。如果某条轨迹答错了（$A_i < 0$），一条 1000 token 的废话轨迹分摊到每个 token 上的负梯度，只有一条 100 token 短轨迹的 1/10。轨迹越长，平均下来每个位置分到的惩罚越小，这在数学上变相鼓励模型在拿不准的时候拉长篇幅，靠写废话来摊薄犯错惩罚。去掉 $1 / \lvert o_i \rvert$、改用全局固定最大长度归一化，往往能立刻止住无意义的回复膨胀。
- **组内标准差缩放偏置**，假设 Prompt A 是一道难题，8 条采样里 1 对 7 错，$\operatorname{std} \approx 0.33$。Prompt B 是一道模糊题，裁判打出的连续分数是 $[0.51,\ 0.50,\ 0.50,\ 0.49]$，$\operatorname{std} \approx 0.007$。B 的四个分数几乎相同，各自离均值的偏差都很小。除以 $\operatorname{std}$ 之后，Prompt B 里这些很小的打分噪声被放大上百倍，得到和 A 上明确对错一样大的优势 $A_i \approx \pm 1.4$，把高质量的梯度信号淹没了。

## 多模态生成落地时的 Reward Hacking

只看算法框架，GRPO 已经足够简洁。把它搬到文生图、图像编辑或复杂多模态推理的生产线上，决定成败的往往是奖励函数防不防得住策略模型钻空子（Reward Hacking），`clip` 设 $0.2$ 还是 $0.1$ 还在其次。

实战里第一个常见的失败点是缺少显式的格式奖励，结束符被训丢。在统一多模态模型里，文本和图像 token 混排在同一条序列中，图像块的前后由严格的特殊起止标记（例如 `<boi>` 和 `<eoi>`）界定。如果奖励函数只管生成的图和 prompt 在语义上对不对得上，没有单独给结构合规性设一项轻量的 Format Reward，在线 RL 跑不了多少步就会出现问题。结束标记 `<eoi>` 本身不直接贡献视觉语义分，一旦几条带 `<eoi>` 的低质量图像拿到负优势 $A_i < 0$，结束标记的概率就会被顺带压低。最后模型要么提前截断，输出残缺的图像，要么一直不输出 `<eoi>`，解码一路失控。补上一项简单的格式合规奖励（只要结构不合法就直接给负分，或者截断后面的语义分），训练立刻就能稳住。

第二个案例是策略模型学会用密集的乱码去骗视觉和文字裁判。当任务涉及复杂海报的文字渲染，或者采用基于细粒度核验清单（Checklist）的 VLM / OCR 裁判时，裁判会逐条检查画面里有没有出现指定的关键词或局部元素。在线探索跑上几百步后，策略模型有时会自己找到一条捷径，在画面原本空白的墙面、天空或角落里，堆满大量毫无意义的扭曲乱码字符。人一眼就能看出这张图坏了，但在 OCR 或局部 Checklist 裁判眼里，这种高密度的字符大幅提高了某些字母组合或笔画特征被误命中的概率，Checklist 得分被刷到了高位。

这种作弊能得逞，是因为传统的奖励融合习惯用线性加权求和。算一笔简单的账。假设总奖励设为 $R = 0.7 \cdot R_{\text{checklist}} + 0.3 \cdot R_{\text{plausibility}}$（分别代表清单满足度与画面合理性/美学分）。

$$
\begin{gathered}
\text{正常好图}\quad R_{\text{checklist}} = 0.65, \qquad R_{\text{plausibility}} = 0.80 \\
\begin{aligned}
\text{线性加权总分} &= 0.7 \times 0.65 + 0.3 \times 0.80 \\
&= 0.455 + 0.240 = 0.695
\end{aligned} \\[6pt]
\text{乱码作弊图}\quad R_{\text{checklist}} = 0.95, \qquad R_{\text{plausibility}} = 0.15 \\
\begin{aligned}
\text{线性加权总分} &= 0.7 \times 0.95 + 0.3 \times 0.15 \\
&= 0.665 + 0.045 = 0.710 && \text{作弊图反超}
\end{aligned}
\end{gathered}
$$

只要线性加权允许拿画面合理性的崩坏去换清单得分的虚高，前者权重 0.3，后者权重 0.7，在线 RL 就会沿着梯度走向乱码。

有效的防作弊做法，是把格式合规、画面合理性/美学质量和 Checklist 语义满足度拆开，再把线性相加改成乘性软门控（Multiplicative Plausibility Gating）。

$$
R_{\text{total}} = w_{\text{fmt}} \cdot R_{\text{format}} + \underbrace{g(R_{\text{plausibility}})}_{\text{门控}} \cdot R_{\text{checklist}}
$$

其中 $R_{\text{format}}$ 是格式合规的分，$w_{\text{fmt}}$ 是它的权重，$R_{\text{total}}$ 是总奖励。

这里的门控函数 $g(\cdot)$ 是一个落在 $[0, 1]$ 之间的平滑 Sigmoid 门（比如当画面合理性低于阈值时迅速跌向 0），它乘在语义项上，画面合理性越低，语义项能拿到的分越少。再把刚才那两张图代入算一遍。正常好图的 $R_{\text{plausibility}} = 0.80$，门控值 $g(0.80) \approx 0.92$；乱码作弊图的 $R_{\text{plausibility}} = 0.15$，触发惩罚门控 $g(0.15) \approx 0.05$。语义项各拿到

$$
\begin{aligned}
g(0.80) \cdot R_{\text{checklist}} &= 0.92 \times 0.65 = 0.598 && \text{正常好图} \\
g(0.15) \cdot R_{\text{checklist}} &= 0.05 \times 0.95 = 0.0475 && \text{乱码作弊图}
\end{aligned}
$$

哪怕作弊图把 Checklist 刷到了 $0.95$，乘完之后语义项也只剩 0.0475，总分被压得很低。

最后还要给 GRPO 本身加一项工程上的保护措施，退化组丢弃（Degenerate Group Dropping）。采样批次里总会遇到某些太简单（全组满分）或太难（全组零分），以及打分差异微乎其微的 Prompt，此时组内 $\operatorname{std}(r_1, \ldots, r_G) < \tau$，$\tau$ 是一条阈值。这类退化组提供不了有效的相对排序信号，强行保留只会把微小的噪声放大成脏梯度，白白消耗更新步。在计算 Loss 前直接把它们整组 mask 掉，梯度更干净，有效算力也能集中在处于能力边界的样本上。

回到 PPO、DPO 和 GRPO 这条线上，后训练的重心已经变了。优化算法这一侧，消掉配分函数、省掉 Critic 和消除长度偏置的做法，数学上已经清楚。模型最后能做到什么程度，更多取决于奖励信号设计得诚实不诚实、抗不抗 Hack，策略模型会全力去迎合它，最后得到的是更好的输出还是满屏乱码，都从这里来。

---

[← Back to Articles](./)
