# Flow Matching 与 Rectified Flow 笔记，从 DDPM 的弯轨迹算到 Reflow 和 Time Shift

*Published: May 6, 2026*

把 DDPM 换成 Flow Matching 的时候，很多人会有一个直觉上的疑问。训练阶段明明是沿着一条条笔直的线性插值路径 $x_t = (1 - t)\,x_0 + t\,x_1$ 去回归恒定速度 $x_1 - x_0$，为什么推理阶段拿 ODE 求解器积分出来的生成轨迹还是弯的，还是得走十几步甚至几十步，没法一步到位？

![DDPM vs Flow Matching vs Reflow 轨迹对比](/diagrams/flow-matching-vs-reflow.svg)

## DDPM 为什么慢，从 VP-SDE 的弧形轨迹算起

经典的 DDPM 在连续时间视角下对应 Variance Preserving SDE，也就是 VP-SDE。它定义了一个加噪过程，把数据 $x_0$ 逐步推向标准高斯噪声 $\varepsilon \sim \mathcal{N}(0, I)$。

$$
\begin{aligned}
\text{前向边缘分布}\quad &x_t = \underbrace{\alpha_t \cdot x_0}_{\text{乘在数据上}} + \underbrace{\sigma_t \cdot \varepsilon}_{\text{乘在噪声上}} \\[8pt]
\text{且满足}\quad &\alpha_t^{2} + \sigma_t^{2} = 1
\end{aligned}
$$

其中 $t$ 是加噪过程的时间，$\alpha_t$ 和 $\sigma_t$ 是随它变的两个系数。

如果令 $\alpha_t = \cos(\theta(t))$、$\sigma_t = \sin(\theta(t))$，几何上就看得清楚了。数据向量 $x_0$ 和噪声向量 $\varepsilon$ 被放在一段二维超圆弧上做旋转混合。无论 $x_0$ 和 $\varepsilon$ 怎么配对，单条条件加噪路径在状态空间里本来就是弯的。

这条随机过程可以写成等价的概率流 ODE（Probability Flow ODE）。

$$
\frac{dx_t}{dt} = f(t) \cdot x_t - \frac{1}{2} \cdot g(t)^{2} \cdot \nabla_{x} \log p_t(x_t)
$$

其中 $p_t$ 是 $t$ 时刻的边缘分布，$\nabla_x$ 是对 $x$ 求梯度。

这里 $f(t) = d(\log \alpha_t)/dt$，$g(t)^{2} = d(\sigma_t^{2})/dt - 2\, f(t)\, \sigma_t^{2}$。推理阶段我们从 $x_1 \sim \mathcal{N}(0, I)$ 往回积分，每一步都是在用有限步长 $\Delta t$ 去逼近一条连续曲线。以最基础的欧拉法为例，泰勒展开能写出单步的局部截断误差。

$$
\begin{aligned}
\text{欧拉法走一步}\quad &x(t - \Delta t) \approx x(t) - \Delta t \cdot v(x(t), t) \\[6pt]
\text{泰勒展开}\quad &x(t - \Delta t) = x(t) - \Delta t \cdot v(x(t), t) \\
&\quad + \frac{1}{2} \cdot \Delta t^{2} \cdot \frac{d\,(v(x(t), t))}{dt} + O(\Delta t^{3}) \\[6pt]
\text{两式相减}\quad &x(t - \Delta t) - \bigl[\,x(t) - \Delta t \cdot v(x(t), t)\,\bigr] \\[2pt]
&= \frac{1}{2} \cdot \underbrace{\Delta t^{2}}_{\text{步长的平方}} \cdot \underbrace{\frac{d\,(v(x(t), t))}{dt}}_{\text{轨迹的加速度}} + O(\Delta t^{3})
\end{aligned}
$$

其中 $x(t)$ 是轨迹在 $t$ 时刻的位置，$v(x(t), t)$ 是这一点的速度。

误差大小由轨迹的加速度 $dv/dt$，也就是路径曲率，乘上 $\Delta t^{2}$ 决定。在 VP-SDE 下，就算目标分布只是一个很简单的一维高斯，只要 $\alpha_t$ 和 $\sigma_t$ 是三角函数或指数衰减曲线，轨迹的二阶导数就不是零。到了高维自然图像流形上，曲率在低噪和中高噪的过渡段会急剧变大。步长 $\Delta t$ 稍微放宽一点，切线迈出去就会离开数据流形，高频纹理跟着起噪或者崩坏。所以就算换上 DPM-Solver、UniPC 这类二阶或三阶求解器，为了保住画质，推理通常仍要走 20 到 50 步完整的前向传播。

## Flow Matching 的推导，条件回归为什么等价于边际速度场

Flow Matching（Lipman et al., 2023）与 Rectified Flow（Liu et al., 2023）换了一个很朴素的出发点。既然我们只在乎把 $x_0 \sim p_{\text{data}}$ 和 $x_1 \sim \mathcal{N}(0, I)$ 连起来，为什么不用线性插值直接定义传输路径？

$$
\begin{aligned}
\text{线性插值路径}\quad &x_t = (1 - t) \cdot x_0 + t \cdot x_1, \quad t \in [0, 1] \\[6pt]
\text{条件速度向量}\quad &u_t(x_t \mid x_0, x_1) = \frac{d(x_t)}{dt} \\
&= \frac{d}{dt}\bigl[\,(1 - t) \cdot x_0 + t \cdot x_1\,\bigr] \\
&= -x_0 + x_1 = x_1 - x_0
\end{aligned}
$$

这里有一道新手经常跳过的数学题。我们要学的 ODE 驱动场是边际速度场 $u_t(x)$，它只依赖当前点 $x$ 和时间 $t$，看不到这条线的终点 $x_0$ 和起点 $x_1$。边际速度场 $u_t(x)$ 又没有闭式解，那我们凭什么拿条件速度 $x_1 - x_0$ 去监督网络 $v_{\theta}(x_t, t)$？

把 Conditional Flow Matching（CFM）的 MSE 损失展开，三行代数就能证明。

$$
\begin{aligned}
L_{\text{CFM}}(\theta) &= \mathbb{E}_{t,\, x_0,\, x_1}\Bigl[\, \bigl\lVert v_{\theta}(x_t, t) - (x_1 - x_0) \bigr\rVert^{2} \,\Bigr] \\[6pt]
&= \mathbb{E}\bigl[\, \lVert v_{\theta}(x_t, t) \rVert^{2} \,\bigr] \\
&\quad + \underbrace{-\, 2 \cdot \mathbb{E}\bigl[\, \langle v_{\theta}(x_t, t),\ x_1 - x_0 \rangle \,\bigr]}_{\text{交叉项}} \\
&\quad + \mathbb{E}\bigl[\, \lVert x_1 - x_0 \rVert^{2} \,\bigr] && \text{展开}
\end{aligned}
$$

其中 $\theta$ 是网络的参数，下标 $t$、$x_0$、$x_1$ 表示期望对这三者求。

对中间的交叉项用全期望公式（Tower Property），先固定 $(x_t,\ t)$ 对条件分布求期望。

$$
\begin{aligned}
&\mathbb{E}\bigl[\, \langle v_{\theta}(x_t, t),\ x_1 - x_0 \rangle \,\bigr] \\[4pt]
&\quad = \mathbb{E}_{t,\, x_t}\Bigl[\, \bigl\langle v_{\theta}(x_t, t),\ \mathbb{E}[\, x_1 - x_0 \mid x_t \,] \bigr\rangle \,\Bigr] && \text{全期望公式}
\end{aligned}
$$

根据连续性方程（Continuity Equation），能够精确生成线性插值边缘分布 $p_t(x)$ 的真实边际速度场，恰好就是这个条件期望。

$$
v^{*}(x, t) = \underbrace{\mathbb{E}[\, x_1 - x_0 \mid x_t = x \,]}_{\text{条件期望}}
$$

把它代回展开式，再补上一个与参数 $\theta$ 无关的常数项 $\mathbb{E}[\lVert v^{*}(x_t, t) \rVert^{2}] - \mathbb{E}[\lVert x_1 - x_0 \rVert^{2}]$，就得到下面的式子。

$$
\begin{aligned}
L_{\text{CFM}}(\theta) &= \mathbb{E}_{t,\, x_t}\Bigl[\, \bigl\lVert v_{\theta}(x_t, t) - v^{*}(x_t, t) \bigr\rVert^{2} \,\Bigr] \\
&\quad + \underbrace{\text{Const}}_{\text{与 } \theta \text{ 无关}}
\end{aligned}
$$

最小化条件速度的 MSE，和最小化真实边际速度场的 MSE，对参数 $\theta$ 的梯度完全一致。开头的问题也在这里有了答案。网络学到的最优解是所有经过 $(x,\ t)$ 的直线速度的条件期望 $\mathbb{E}[x_1 - x_0 \mid x_t = x]$。单条直线的速度 $x_1 - x_0$ 只是求平均时的一项，几条直线相交的地方，要把这些速度平均掉。

## 一个二维手算反例，直线在交点处为什么拐弯

公式看完了，拿四个具体的二维点手算一遍，就能看到轨迹在哪里拐弯。

假设数据分布只有两个等概率点（各占 $0.5$），$x_0^{(a)} = (-1,\ 0)$ 和 $x_0^{(b)} = (+1,\ 0)$。噪声分布也简化成两个等概率点，$x_1^{(a)} = (+1,\ 2)$ 和 $x_1^{(b)} = (-1,\ 2)$。随机独立配对的时候，有两条直线是交叉的。

- 路径 1 连接 $(-1,\ 0)$ 到 $(+1,\ 2)$，路径方程是 $x_t^{(1)} = (-1 + 2t,\ 2t)$，恒定速度 $v^{(1)} = (+2,\ +2)$；
- 路径 2 连接 $(+1,\ 0)$ 到 $(-1,\ 2)$，路径方程是 $x_t^{(2)} = (+1 - 2t,\ 2t)$，恒定速度 $v^{(2)} = (-2,\ +2)$。

在 $t = 0.5$ 这一刻，两条直线正好撞在同一个点 $x = (0,\ 1)$ 上。模型站在 $(0,\ 1)$ 往外看，分不清自己是从左边来的还是右边来的。按照前面证出来的最优解，真实边际速度场在这点只能取两条路径速度的算术平均。

$$
\begin{aligned}
&v^{*}\bigl(\, x = (0,\ 1),\ t = 0.5 \,\bigr) \\[2pt]
&= \underbrace{0.5 \cdot (+2,\ +2)}_{\text{路径 1 的速度}} + \underbrace{0.5 \cdot (-2,\ +2)}_{\text{路径 2 的速度}} \\[10pt]
&= (+1,\ +1) + (-1,\ +1) = (0,\ +2)
\end{aligned}
$$

方向 $(0,\ +2)$ 是笔直朝上的，既不指向右上角的 $(+1,\ 2)$，也不指向左上角的 $(-1,\ 2)$。

从 $(-1,\ 0)$ 出发沿着边际速度场积分，前半程 $t < 0.5$ 时轨迹往右上走。快到 $(0,\ 1)$ 的时候，横向的速度分量被抵消，轨迹竖直向上。越过 $t = 0.5$ 之后，为了保持全局质量守恒，也不与另一条曲线交叉，它向左拐，去了左上角的 $(-1,\ 2)$。从 $(+1,\ 0)$ 出发的轨迹也是这样，在交点处转向右上角的 $(+1,\ 2)$。

训练样本全是直线，学出来的 ODE 轨迹却在中间弯成一个大大的 X 形，原因就在这里。线性插值只消除了加噪公式本身的几何曲率，独立随机配对 $(x_0,\ x_1)$ 带来的路径交叉还在。只要有交叉，确定性的 ODE 就不可能在交点一分为二，只能用急转弯把两条线分开。

## Reflow 的数学保证，一次拉直为什么能把步数压到个位数

上面的二维反例看懂之后，Rectified Flow 里的 Reflow（轨迹拉直）就很好理解了。

回看刚才那两条被弹开的 ODE 积分曲线。第一轮 Flow Matching 训练出来的轨迹在 $t = 0.5$ 处弯得很厉害，但它顺手把配对换了。原本交叉的配对 $(-1,\ 0) \leftrightarrow (+1,\ 2)$ 和 $(+1,\ 0) \leftrightarrow (-1,\ 2)$，沿着积分曲线走一遍，就成了不交叉的新配对 $(-1,\ 0) \leftrightarrow (-1,\ 2)$ 和 $(+1,\ 0) \leftrightarrow (+1,\ 2)$。

Reflow 做的事就是把这个结果固定下来。先用第一阶段训好的模型 $v_1$ 从随机噪声 $x_1$ 跑一遍多步 ODE 采样，生成确定性配对 $(x_0',\ x_1)$。然后扔掉原来的随机配对，改用 $(x_0',\ x_1)$ 重新做一次同样的 Flow Matching 训练，得到 $v_2$。在刚才的二维例子里，新配对连出来的两条线都是竖直向上的平行直线，没有交点，二阶导数处处为零，单步欧拉积分就是精确解。

在一般的高维连续分布下，Liu et al. 用一行 Jensen 不等式严格证明了 Reflow 不会变差。对于任意凸传输代价函数 $c(\cdot)$，例如平方欧氏距离 $c(z) = \lVert z \rVert^{2}$，由于 $X_1 - X_0' = \int_{0}^{1} v^{*}(X_t, t) \, dt$，有下面的不等式。

$$
\begin{aligned}
&\mathbb{E}\bigl[\, c(X_1 - X_0') \,\bigr] \\[2pt]
&= \mathbb{E}\Bigl[\, c\Bigl(\, \int_{0}^{1} v^{*}(X_t, t) \, dt \,\Bigr) \,\Bigr] \\[2pt]
&\quad \text{代入 } X_1 - X_0' \text{ 的积分式} \\[8pt]
&\le \int_{0}^{1} \mathbb{E}\bigl[\, c(v^{*}(X_t, t)) \,\bigr] \, dt \\[2pt]
&\quad \text{对时间积分用 Jensen 不等式} \\[8pt]
&= \int_{0}^{1} \mathbb{E}\Bigl[\, c\bigl(\, \mathbb{E}[\, X_1 - X_0 \mid X_t \,] \,\bigr) \,\Bigr] \, dt \\[2pt]
&\quad \text{代入边际速度最优解} \\[8pt]
&\le \int_{0}^{1} \mathbb{E}\bigl[\, c(X_1 - X_0) \,\bigr] \, dt \\[2pt]
&\quad \text{对条件期望再用 Jensen 不等式} \\[8pt]
&= \mathbb{E}\bigl[\, c(X_1 - X_0) \,\bigr] \\[2pt]
&\quad \text{被积函数与 } t \text{ 无关}
\end{aligned}
$$

其中 $X_0$ 和 $X_1$ 是随机配对的一对数据和噪声，$X_0'$ 是模型 $v_1$ 沿 ODE 从 $X_1$ 积分出来的数据，$X_t$ 是积分曲线上的点。

两步 Jensen 不等式给出的结论是，只要原本的路径有交叉，也就是条件期望方差非零，每一次 Reflow 都会严格降低期望传输代价，把原本缠在一起的耦合不断拉直。

Reflow 在工程上有边界，也有失效的时候。理论假设第一步生成 $(x_0',\ x_1)$ 的 ODE 积分没有误差，并且神经网络 $v_1$ 完美拟合了 $v^{*}$。真实的大模型里，第一轮生成的合成数据 $x_0'$ 必然带着一定的分布偏移和数值截断误差。连续做 3 轮、4 轮 Reflow，合成误差会逐轮累积，生成图像会出现过平滑、质感发塑料或者多样性坍缩。所以实践中通常只做 1-Reflow，最多 2-Reflow，把步数从 30 到 50 步压到 4 到 9 步。想进一步压到 1 到 2 步，往往还要结合一致性蒸馏（Consistency Distillation）或者对抗损失来补细节。

## 分辨率感知的 Time Shift，从信噪比推出那一行公式

除了轨迹更直，SD3、Flux 这些高分辨率模型还看重 Flow Matching 的另一个性质，换到别的分辨率时时间步该怎么改，它能直接算出来。

先做一个量级估算。拿一张 $512 \times 512$ 的图和一张 $1024 \times 1024$ 的图，在像素或潜空间里都按 $x_t = (1 - t)\,x_0 + t\,\varepsilon$ 加上同样时间步 $t$ 的独立同分布高斯噪声。自然图像的局部空间相关性很强。把 $1024 \times 1024$ 图像里相邻的 $2 \times 2$ 像素块做一次均值池化，信号均值 $\mu_{\text{signal}}$ 几乎不变，4 个独立标准高斯噪声平均后的方差缩小为 $1/4$，标准差缩小为 $1/2$。

$$
\begin{aligned}
\text{单像素噪声方差}\quad &\mathrm{Var}(\varepsilon) = 1 \\[6pt]
\text{2}\times\text{2 平均后方差}\quad &\mathrm{Var}\Bigl(\, \frac{\varepsilon_1 + \varepsilon_2 + \varepsilon_3 + \varepsilon_4}{4} \,\Bigr) \\[2pt]
&= \frac{1 + 1 + 1 + 1}{4^{2}} = \frac{4}{16} = \frac{1}{4}
\end{aligned}
$$

所以在相同的 $t$ 下，分辨率边长放大 $\alpha$ 倍，面积放大 $\alpha^{2}$ 倍，图像在同等物理尺度上的有效信噪比（SNR）放大了 $\alpha^{2}$ 倍。上面的例子就是边长放大两倍、信噪比放大四倍的情形。

如果不改时间步采样分布，高分辨率模型在 $t = 0.5$ 时看到的图，实际上比低分辨率在 $t = 0.5$ 时干净得多。网络大部分算力花在给几乎清晰的图去轻微毛刺上，决定构图和全局光影的高噪区反而训练严重不足。

在 Flow Matching 下，单像素信噪比就是 $\mathrm{SNR}(t) = \bigl((1 - t) / t\bigr)^{2}$。要让边长放大 $\alpha$ 倍的高分辨率图像在时间步 $t'$ 处的有效信噪比，恰好等于基准分辨率在 $t$ 处的信噪比，只需解一个一次方程。

$$
\begin{aligned}
\alpha^{2} \cdot \Bigl(\, \frac{1 - t'}{t'} \,\Bigr)^{2} &= \Bigl(\, \frac{1 - t}{t} \,\Bigr)^{2} && \text{信噪比相等} \\[6pt]
\Longrightarrow\; \alpha \cdot \frac{1 - t'}{t'} &= \frac{1 - t}{t} && \text{两边开方} \\[6pt]
\alpha \cdot t \cdot (1 - t') &= t' \cdot (1 - t) && \text{去分母} \\[4pt]
\alpha \cdot t &= t' \cdot \bigl(\, 1 + (\alpha - 1) \cdot t \,\bigr) && \text{合并同类项} \\[6pt]
\Longrightarrow\; t' &= \frac{\alpha \cdot t}{1 + (\alpha - 1) \cdot t}
\end{aligned}
$$

代几个具体数字，看看偏移有多大。
- 当原始采样 $t = 0.5$ 时，如果分辨率翻倍（$\alpha = 2$，如 512px → 1024px），偏移后 $t' = (2 \times 0.5) \,/\, (1 + 0.5) = 0.667$；
- 如果分辨率翻四倍（$\alpha = 4$，如 512px → 2048px），偏移后 $t' = (4 \times 0.5) \,/\, (1 + 1.5) = 0.800$。

再配合 Logit-Normal 时间步采样，也就是先采 $u \sim \mathcal{N}(m,\ s^{2})$ 再过 $t = \operatorname{sigmoid}(u)$，把算力集中在中间过渡区，不在 $t \to 0$ 和 $t \to 1$ 的两头浪费。只靠这一行解析变换，同一套 Flow Matching 模型就能从低分辨率预训练平滑过渡到原生 2K 分辨率，不需要像 DDPM 那样重新手工调校整条 `beta_schedule`。

## 预测目标的差异与多模态统一模型

工程选型里还有一点容易忽略。同样在 Flow Matching 框架下，网络输出可以直接预测速度 $v$，也可以预测干净数据 $x_0$ 或噪声 $\varepsilon$，三者在数学上可以互相换算，因为 $x_t = (1 - t)\,x_0 + t\,x_1$ 且 $v = x_1 - x_0$。

$$
\begin{aligned}
&x_t = (1 - t)\, x_0 + t\, x_1, \qquad v = x_1 - x_0 \\[6pt]
\text{预测 } x_0 \text{ 时}\quad &x_1 = \frac{x_t - (1 - t)\, x_0}{t} \\[2pt]
&v_{\text{from } x_0} = x_1 - x_0 = \frac{x_t - x_0}{t} \\[8pt]
\text{预测 } \varepsilon \text{ 时}\quad &x_0 = \frac{x_t - t\, \varepsilon}{1 - t} \\[2pt]
&v_{\text{from } \varepsilon} = \varepsilon - x_0 = \frac{\varepsilon - x_t}{1 - t}
\end{aligned}
$$

换算系数的分母 $1/t$ 和 $1/(1 - t)$ 会在边界处带来很不一样的梯度权重。网络预测 $x_0$ 却直接算 $\lVert v_{\text{from } x_0} - v \rVert^{2}$，在 $t \to 0$ 处误差会被 $1/t^{2}$ 无限放大。直接预测 $v$ 并计算等权 MSE，等价于在 $x_0$ 空间自动施加了 $1/t^{2}$ 附近的平衡权重，在 $t \in [0,\ 1]$ 全区间上目标方差都稳定在 $\mathrm{Var}(x_1) + \mathrm{Var}(x_0) \approx 2$ 量级，梯度幅值最均匀。只有一种情况要注意。高维潜空间本身维度很高，又有冗余的高频通道时，极端接近 $t \to 1$ 的纯速度回归仍可能把容量分散到高频噪声里，这时在损失里叠加适当的信噪比截断或时间步偏移依然有必要。

推理阶段的 Classifier-Free Guidance（CFG）上，Flow Matching 也有一个边界现象。速度场线性可加，条件和无条件速度的外推如下。

$$
\begin{aligned}
v_{\text{cfg}}(x_t, t, c) &= \underbrace{v_{\theta}(x_t, t, \varnothing)}_{\text{无条件速度}} \\[2pt]
&\quad + w \cdot \bigl(\, \underbrace{v_{\theta}(x_t, t, c)}_{\text{条件速度}} - v_{\theta}(x_t, t, \varnothing) \,\bigr)
\end{aligned}
$$

其中 $c$ 是条件，$\varnothing$ 表示没有条件，$w$ 是引导系数。

速度场在 $t$ 接近 $1$ 的纯噪声端主要决定全局语义方向，在 $t$ 接近 $0$ 的低噪声端主要决定局部纹理的微调。全区间都开很大的引导系数 $w$，比如 $w = 7.5$，轨迹在靠近数据流形的最后几步容易被推过头，造成色彩过饱和、边缘锐化过度。工程上常用的解法是引导区间限制（Guidance Interval），只在中间高曲率的语义决定段（如 $t \in [0.15,\ 0.85]$）施加 CFG，两端退回 $w = 1.0$，往往能在不增加算力的前提下同时压低 FID，并保住纹理的自然度。

Flow Matching 如今是纯文生图和单流多模态统一模型的事实标准，Transfusion 是其中一例，原因在于文本和图像能用同一套很简单的接口处理。在一个处理 `[B, L_text + L_img, D]` 混合序列的 Transformer 里，文本 token 走因果掩码和交叉熵，图像 patch 只需做一次线性加噪投影送进同一个主干，输出端接一层线性头吐出速度向量，直接算 MSE 即可。这里没有方差预测头，也不用查复杂的 $\bar{\alpha}$ 表。换到别的分辨率，噪声调度表不必推倒重来。

---

[← Back to Articles](./)
