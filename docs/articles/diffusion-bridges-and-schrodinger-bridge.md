# Diffusion Bridge 与 Schrödinger Bridge，当生成的起点可以不是纯高斯噪声

*Published: December 2, 2026*

经典的 DDPM，还有如今在视觉生成里很常见的 Flow Matching，都有一个默认前提，几乎被当成了公理，生成过程的起点必须是纯高斯白噪声 $\mathcal{N}(0, I)$。

做无条件生成或者纯文本生图时，这个假设很自然，手里本来就没有像素先验，从一团各向同性的白噪声出发最干净。换到图像去模糊、超分辨率、局部重绘、跨风格翻译，或者把一种模态的潜空间特征映射到另一种潜空间的任务上，疑问就来了。我手里明明已经有一张和目标高度相关的输入图 $x_0$，为什么非要先把它变成一团毫无信息量的纯高斯噪声，再费事把 $x_0$ 塞进 Cross-Attention 或通道拼接里，指望网络把它从零猜回来？

跳过纯噪声，直接在两个任意数据分布 $\pi_0$ 和 $\pi_1$ 之间架一座概率桥，听起来顺理成章。真要把这座桥在数学上搭稳、在代码里训好，会遇到几个标准扩散模型里没有的问题，边界奇异性、端点速度发散，还有确定性均值模糊。Diffusion Bridge（扩散桥）与 Schrödinger Bridge（薛定谔桥）处理的就是这些问题。

![布朗桥随机轨迹与方差包络](/diagrams/diffusion-bridge-envelope.svg)

## 给自由扩散加上终点约束，从贝叶斯公式推出 Doob's h-transform

标准扩散的前向过程是一条自由演化的随机微分方程（SDE）。

$$
dx_t = \underbrace{f(x_t, t)}_{\text{漂移项}} \, dt + \underbrace{g(t)}_{\text{噪声系数}} \, dW_t, \quad t \in [0, T]
$$

其中 $x_t$ 是随机轨迹在时刻 $t$ 的位置，$W_t$ 是布朗运动，时间 $t$ 的范围是 $[0, T]$。从 $x_0$ 出发，它随时间加噪，最后忘掉起点，变成一个无结构的先验分布。现在要加一个终点约束，规定这条随机轨迹在 $t = T$ 时刻必须准确地落到给定的目标样本 $x_T$ 上。原本的漂移项 $f(x_t, t)$ 应该怎么改？

随机分析里的标准答案是 Doob's h-transform，它也是 DDBM，即 Denoising Diffusion Bridge Models 的数学基础。这个名字看着吓人，用最基础的贝叶斯公式和一阶泰勒展开，几行就能把它推出来。

考察从时刻 $t$ 到 $t + dt$ 这一小步的转移概率。已知终点必须落在 $x_T$，利用马尔可夫性和贝叶斯定理，条件转移密度满足下面的式子。

$$
p(x_{t + dt} \mid x_t, x_T) = \underbrace{p(x_{t + dt} \mid x_t)}_{\text{无条件的转移核}} \cdot \underbrace{\left[ \frac{p(x_T \mid x_{t + dt})}{p(x_T \mid x_t)} \right]}_{\text{比值}}
$$

其中 $p(x_T \mid x_t)$ 是从 $x_t$ 出发、最后落到 $x_T$ 上的概率。把中括号里的比值写成指数和对数差的形式，再对 $dx_t = x_{t + dt} - x_t$ 做一阶泰勒展开。

$$
\begin{aligned}
&\frac{p(x_T \mid x_{t + dt})}{p(x_T \mid x_t)} \\
&\quad = \exp\big[\log p(x_T \mid x_{t + dt}) - \log p(x_T \mid x_t)\big] && \text{写成指数} \\
&\log p(x_T \mid x_{t + dt}) - \log p(x_T \mid x_t) \\
&\quad \approx \underbrace{\nabla_{x_t} \log p(x_T \mid x_t) \cdot dx_t}_{\text{线性项}} && \text{一阶泰勒展开}
\end{aligned}
$$

原本无条件的转移核 $p(x_{t + dt} \mid x_t)$ 是一个均值为 $x_t + f \, dt$、方差为 $g(t)^2 \, dt \cdot I$ 的高斯分布，对数密度里有一项二次项 $-\lVert dx_t - f \, dt \rVert^2 / (2 g(t)^2 \, dt)$。把上面多出来的线性项 $\nabla_{x_t} \log p(x_T \mid x_t) \cdot dx_t$ 合并进去，对二次项配一次方，高斯核的均值就会偏移一项。折算成漂移，多出来的就是噪声系数的平方乘上这个对数梯度。

$$
\begin{aligned}
&-\frac{\lVert dx_t - f \, dt \rVert^2}{2 g(t)^2 \, dt} + \nabla_{x_t} \log p(x_T \mid x_t) \cdot dx_t && \text{合并线性项} \\
&= -\frac{\big\lVert dx_t - \big(f + g(t)^2 \nabla_{x_t} \log p(x_T \mid x_t)\big) dt \big\rVert^2}{2 g(t)^2 \, dt} \\
&\quad + \text{常数} && \text{对二次项配一次方} \\[4pt]
&\text{均值}\ \ x_t + f \, dt \ \to\ x_t + \big(f + g(t)^2 \nabla_{x_t} \log p(x_T \mid x_t)\big) dt && \text{偏移一项} \\[4pt]
&f_{\text{bridge}}(x_t, t) = f(x_t, t) + g(t)^2 \cdot \nabla_{x_t} \log p(x_T \mid x_t) && \text{折算成漂移}
\end{aligned}
$$

于是就得到固定住两端的 Diffusion Bridge 前向 SDE。

$$
dx_t = \Big[ f(x_t, t) + \underbrace{g(t)^2 \cdot \nabla_{x_t} \log p(x_T \mid x_t)}_{\text{条件牵引力}} \Big] dt + g(t) \, dW_t
$$

多出来的 $g(t)^2 \cdot \nabla_{x_t} \log p(x_T \mid x_t)$ 是一股指向目标 $x_T$ 的条件牵引力。它来自一个条件概率，也就是前面贝叶斯公式里那个从当前点出发、最后落到 $x_T$ 上的概率。对它求对数梯度，得到的方向让这个概率上升最快。离终点越近，容错空间越小，这股牵引力越强，所以不管中间怎么随机晃动，最后一定落到 $x_T$ 上。

## 布朗桥的闭式解与两端的边界奇异性

把 Doob's h-transform 特化到最简单的情形，纯布朗运动（$f = 0,\ g(t) = \sigma$，时间归一化到 $t \in [0, 1]$），每个细节都能直接算出来。

对于纯布朗运动，从 $x_t$ 出发经过剩余时间 $1 - t$ 落到 $x_1$ 的无条件转移核就是标准高斯分布 $\mathcal{N}(x_1;\ x_t,\ \sigma^2 (1 - t) I)$。直接对 $x_t$ 求对数梯度。

$$
\begin{aligned}
\log p(x_1 \mid x_t) &= -\frac{\lVert x_1 - x_t \rVert^2}{2 \sigma^2 (1 - t)} + \text{常数} && \text{高斯转移核取对数} \\
\nabla_{x_t} \log p(x_1 \mid x_t) &= \frac{x_1 - x_t}{\sigma^2 (1 - t)} && \text{对 } x_t \text{ 求梯度}
\end{aligned}
$$

把它代回 Doob's h-transform 里的漂移修正项 $g(t)^2 \cdot \nabla_{x_t} \log p(x_1 \mid x_t)$，分子上的 $\sigma^2$ 和分母上的 $\sigma^2$ 正好抵消，于是得到很简洁的布朗桥（Brownian Bridge）SDE。

$$
\begin{aligned}
g(t)^2 \cdot \nabla_{x_t} \log p(x_1 \mid x_t) &= \sigma^2 \cdot \frac{x_1 - x_t}{\sigma^2 (1 - t)} && \text{代回，} g(t) = \sigma \\
&= \frac{x_1 - x_t}{1 - t} && \sigma^2 \text{ 抵消} \\[4pt]
dx_t &= \Big[ \underbrace{\frac{x_1 - x_t}{1 - t}}_{\text{牵引漂移}} \Big] dt + \sigma \, dW_t && \text{布朗桥的 SDE}
\end{aligned}
$$

进而可以解出它在任意中间时刻 $t \in [0, 1]$ 的闭式边缘分布。

$$
x_t = \underbrace{(1 - t) \cdot x_0 + t \cdot x_1}_{\text{均值}} + \underbrace{\sigma \cdot \sqrt{t(1 - t)} \cdot \varepsilon}_{\text{随机项}}, \quad \varepsilon \sim \mathcal{N}(0, I)
$$

其中 $\varepsilon$ 是高斯白噪声，$x_0$ 和 $x_1$ 是桥的起点和终点。这个公式里，均值的轨迹是从 $x_0$ 到 $x_1$ 的笔直连线，条件方差包络是 $\mathrm{Var}(x_t \mid x_0, x_1) = \sigma^2 \cdot t(1 - t)$。在 $t = 0$ 和 $t = 1$ 两个端点，方差严格坍缩为 $0$，轨迹在这两处没有随机性，只能落在起点和终点上。在正中点 $t = 0.5$ 时，方差达到峰值 $\sigma^2 / 4$，整个随机轨迹族两头收拢，中间张开。

对噪声包络函数 $s(t) = \sqrt{t(1 - t)}$ 求一次关于时间 $t$ 的导数，两端的问题就露出来了。

$$
\begin{aligned}
\frac{ds(t)}{dt} &= \frac{1}{2\sqrt{t(1 - t)}} \cdot (1 - 2t) && \text{对 } s(t) \text{ 求导} \\
&= \frac{1 - 2t}{2 \cdot \sqrt{t(1 - t)}} && \text{合并成一个分式}
\end{aligned}
$$

代几个具体的 $t$ 值进去算一遍，看靠近端点时变化有多剧烈。

| $t$ | $\sqrt{t(1 - t)}$ | $\lvert ds / dt \rvert$ | |
| --- | --- | --- | --- |
| $0.500$ | $0.5000$ | $0.00$ | 中段极其平缓 |
| $0.100$ | $0.3000$ | $1.33$ | |
| $0.010$ | $0.0995$ | $4.92$ | |
| $0.001$ | $0.0316$ | $15.80$ | 急剧发散! |

布朗桥实现里很多看起来莫名其妙的 Bug，能从这组数字里找到解释。

1. 在 $t \to 0$ 和 $t \to 1$ 附近，$ds / dt$ 以 $1 / \sqrt{t}$ 和 $1 / \sqrt{1 - t}$ 的速率发散，同时 SDE 的牵引漂移 $(x_1 - x_t) / (1 - t)$ 里还挂着一个 $1 / (1 - t)$。瞬时速度场和分数函数（Score）在两个端点附近非常陡峭，这是它天然的边界奇异性。
2. 所以在写桥式模型的训练目标时，参数化方式的选择比标准扩散敏感得多。直接让神经网络去预测发散的 Score 或瞬时速度 $v_t$，靠近 $t = 0$ 和 $t = 1$ 的样本梯度往往比中段大出一个数量级，把整个训练带偏。改成直接预测有界、尺度恒为 $O(1)$ 的干净终点 $x_1$，或者仿照 EDM / DDBM 引入随 $t(1 - t)$ 变化的预条件缩放系数 $c_{\text{skip}}(t)$，$c_{\text{out}}(t)$，网络本身的数值动态范围就能保持稳定。

## Schrödinger Bridge，没有逐点配对，再把 `σ` 压到 `0` 会怎样？

DDBM 和布朗桥默认我们手里已经有成对数据 $(x_0, x_1)$，或者先按某种规则把两端配好对。如果两个分布 $\pi_0$ 和 $\pi_1$ 之间根本没有现成的逐点对应，比如无配对的画风迁移，或者跨模态隐空间对齐，这个前提就没有了。就算有配对，也可以问，在所有能把分布 $\pi_0$ 搬运到 $\pi_1$ 的随机过程里，哪一条路径的总能量耗散最小、最省力？这个能量具体是什么，要等下面的变分问题写出来才清楚，它对应控制速度场的动能。

这就是 Schrödinger Bridge（薛定谔桥）要处理的问题。

1931 年薛定谔最早提出这个问题时，问的是一个统计物理里的思想实验。一团布朗粒子在 $t = 0$ 时的分布是 $\pi_0$，按自由扩散演化到 $t = 1$ 本该变成高斯分布，实验人员却在 $t = 1$ 时观测到了一个意料之外的分布 $\pi_1$。那么这团粒子中间最有可能经历了怎样的随机演化路径？

换成现代变分优化的语言来写。设 $Q_\sigma$ 是一个参考布朗运动路径测度，扩散系数为 $\sigma$。薛定谔桥就是在所有满足首尾边缘分布 $P_0 = \pi_0,\ P_1 = \pi_1$ 的路径测度 $P$ 中，离参考过程 KL 散度最近的那个。

$$
\underbrace{P^{*}}_{\text{薛定谔桥}} = \arg\min_{P:\ P_0 = \pi_0,\ P_1 = \pi_1}\ D_{\mathrm{KL}}\big(P \,\big\|\, Q_\sigma\big)
$$

接下来一步转换很关键。根据随机分析里的 Girsanov 定理，如果路径测度 $P$ 相比参考布朗运动 $Q_\sigma$ 多施加了一个控制速度场 $u_t(x_t)$，即 $dx_t = u_t(x_t) \, dt + \sigma \, dW_t$，那么两个路径测度之间的 KL 散度恰好等于这个控制场的期望动能。

$$
D_{\mathrm{KL}}\big(P \,\big\|\, Q_\sigma\big) = \underbrace{\frac{1}{2 \sigma^2}}_{\text{常数}} \cdot \underbrace{\mathbb{E}_P\Big[ \int_0^1 \lVert u_t(x_t) \rVert^2 \, dt \Big]}_{\text{控制场的期望动能}}
$$

把常数 $2 \sigma^2$ 乘到一边，薛定谔桥就等价于一个带约束的优化问题，约束是 Fokker-Planck 密度演化方程

$$
\partial_t p_t + \nabla \cdot (p_t \cdot u_t) = \underbrace{\frac{\sigma^2}{2} \cdot \Delta p_t}_{\text{拉普拉斯扩散项}}, \quad \underbrace{p_0 = \pi_0,\ p_1 = \pi_1}_{\text{首尾边缘分布的约束}}
$$

其中 $p_t$ 是过程在时刻 $t$ 的密度，$u_t$ 是控制速度场，$\Delta$ 是拉普拉斯算子。目标是总动能 $\int_0^1 \mathbb{E}\big[\lVert u_t(x_t) \rVert^2\big] dt$ 最小。这在数学上严格等价于带熵正则的动态最优传输（Entropy-Regularized Optimal Transport）。

看方程右边那一项 $(\sigma^2 / 2) \cdot \Delta p_t$，把 $\sigma$ 当成一个连续旋钮来回调，生成模型里的两条路线就统一在同一个方程里。

- **当 $\sigma \to 0$ 时**，拉普拉斯扩散项 $(\sigma^2 / 2) \Delta p_t$ 消失，Fokker-Planck 方程退化成纯粹的连续性方程 $\partial_t p_t + \nabla \cdot (p_t u_t) = 0$。整个问题还原为经典的 Benamou-Brenier 动态最优传输，粒子沿着总动能最小的笔直直线匀速滑行，这正是 Rectified Flow / OT-Flow Matching 追求的理想确定性轨迹。
- **当 $\sigma > 0$ 时**，拉普拉斯项保留了受控的随机扩散。在静态配对视角下，这等价于对最优传输耦合矩阵加了一个熵正则项，也就是 Sinkhorn 算法求解的问题。适度的随机性柔化了高维复杂流形之间的剧烈折叠，让神经网络更容易拟合密度演化。代价是求解通常需要迭代式的 Iterative Proportional Fitting（IPF）或 Diffusion Schrödinger Bridge Matching（DSBM），并且训练稳定性对噪声尺度 $\sigma$ 的选择高度敏感。

## 复现桥式生成时的两个问题，时间步调度和噪声大小

Doob's h-transform 和薛定谔桥的理论看懂之后，真要动手把这类模型写进代码库跑实验，还有两个问题。它们在论文里常常一笔带过，却直接决定生成出来的图怎么样。

第一个是**端点监督密度与时间步调度**。布朗桥的方差包络 $\sigma^2 t(1 - t)$ 在两端急剧坍缩，速度场在那里变化最剧烈，训练时却照搬最朴素的均匀时间步采样 $t \sim \mathcal{U}(0, 1)$，落在 $[0, 0.05]$ 和 $[0.95, 1.0]$ 这两个关键边界区间里的梯度预算总共只占 10%。模型在中段学得四平八稳，一到推理落地前的最后几步，因为训练时见得太少，要么边缘高频纹理收不紧发糊，要么在贴近 $t = 1$ 时出现轻微的色偏和语义漂移。实践里，桥式模型通常用**两端加密的时间步采样分布**，例如 U 型 Beta 分布，或者在采样器里对靠近 $t = 0, 1$ 的步长做非线性加密，再配合干净目标 $x_1$ 预测，往往能把落地锐度提升一个档次。

第二个是一个信息论上的直觉，当起点 $x_0$ 已经丢失高频信息时，零噪声的确定性桥必然退化成模糊均值。

举一个极端的例子。假设你在做 $4 \times$ 图像超分辨率，输入 $x_0$ 是一张糊成马赛克的低清草地。给定这张 $x_0$，真实世界里对应的高清草地纹理 $x_1$ 不止一种。向左倒的草叶 $x_1^{(a)}$ 和向右倒的草叶 $x_1^{(b)}$ 下采样之后都能得到一模一样的 $x_0$，条件后验 $p(x_1 \mid x_0)$ 是高度多模态的。如果把 $\sigma$ 设为 0，在成对数据上直接训练一个确定性的直线 ODE 桥去最小化均方误差，网络在 $t = 0$ 出发时没有任何随机种子来决定往 $x_1^{(a)}$ 走还是往 $x_1^{(b)}$ 走。为了最小化期望 L2 损失，它唯一能给出的最优解就是所有可能高频纹理的条件期望

$$
\underbrace{\mathbb{E}[x_1 \mid x_0]}_{\text{条件期望}} = \underbrace{0.5 \cdot x_1^{(a)} + 0.5 \cdot x_1^{(b)}}_{\text{两种草叶各占一半}}
$$

落在画面上是一片涂抹感的模糊。

反过来，把 $\sigma$ 调到一个恰当的正值，布朗桥中段的那部分随机方差 $\sigma^2 t(1 - t)$ 就提供了随机性，打破了对称，轨迹可以在中段偏离确定性均值，最后落进条件后验分布里某一个清晰模态。$\sigma$ 太小，模型退化成模糊回归。$\sigma$ 太大，起点 $x_0$ 的结构先验在中段被噪声洗得太干净，模型又退回成普通的条件扩散，桥式传输的高效优势就没了。调这个 $\sigma$，就是在保留输入结构和补全缺失高频之间找平衡。

把生成模型从纯高斯噪声到数据推广到任意分布到任意分布，能用的地方远不止图像修复和编辑。既然可以用同一套连续的桥式动力学，在语义特征空间和像素空间之间直接做双向概率传输，传统模型里前向编码器压缩特征、再配一个独立解码器还原像素的做法，或许只是某类特殊桥过程在单步极限下的粗糙近似。

---

[← Back to Articles](./)
