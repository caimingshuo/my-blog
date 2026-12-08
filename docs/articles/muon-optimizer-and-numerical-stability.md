# Muon 优化器的 Newton-Schulz 正交化为什么收敛快，又为什么对数值误差敏感

*Published: July 6, 2026*

做跨硬件平台训练对齐的时候，会碰到一个容易把人绕晕的现象。模型代码、数据和随机种子都相同，在两种加速器上跑单步前向和反向，融合 FlashAttention 算出来的梯度只差 $10^{-4}$ 到 $\text{1e-3}$。换作平时用 AdamW，这点浮点误差不碍事，跑几千步两条 loss 曲线几乎重合。可一旦把优化器换成 Muon，前几步还贴在一起，跑到几十步之后两条曲线就明显分开，其中一端甚至会直接发散。

把它的核心迭代多项式拆开求个导，再代几个具体数字算一遍，就能看清梯度差了 $10^{-4}$ 的时候，Muon 对这 $10^{-4}$ 做了什么。

![Muon Newton-Schulz 奇异值正交拉齐曲线](/diagrams/muon-newton-schulz-curve.svg)

## 从几何最速下降看 Muon，为什么它比 AdamW 快

要看懂 Muon，最好先回到最基础的一阶优化视角。给定当前梯度矩阵 $G \in \mathbb{R}^{m \times n}$，我们想找一个更新 $\Delta W$，在某种范数约束 $\lVert \Delta W \rVert \le \eta$ 下让线性近似损失下降最多，也就是最大化内积 $\langle G, -\Delta W \rangle$。不同优化器的区别，在于它们给参数空间选了不同的范数。

SGD 选的是 Frobenius 范数（所有元素平方和开根号），最速下降方向就是 $-G / \lVert G \rVert_F$。AdamW 去掉动量平滑以后，极限形态接近逐元素的符号更新（SignSGD），对应的是无穷范数 $\lVert \Delta W \rVert_\infty \le \eta$。它把每个标量坐标轴都缩放到相近的步长，但完全不看权重矩阵作为一个线性算子的整体谱结构，也就是奇异值与奇异向量。

深层 Transformer 里的二维权重梯度矩阵偏偏高度病态。把一个 $4096 \times 4096$ 的线性层梯度做奇异值分解 $G = U \Sigma V^{T}$，前十几个主奇异值可能高达 $1.0$ 量级，剩下几百个承载细粒度语义或视觉纹理的有效方向，奇异值只有 $0.01$ 甚至更低，条件数动辄成百上千。在这种高度低秩的谱分布下，SGD 几乎只沿着那几个主方向挪动，其余有效子空间慢了一百倍。AdamW 能缓解坐标轴之间的尺度差异，但只要主奇异方向不和标准基对齐，逐元素的对角缩放还是解不开方向之间的耦合。

Muon（MomentUm Orthogonalized by Newton-Schulz）改用谱范数 $\lVert \Delta W \rVert_2 \le \eta$ 来约束更新，也就是矩阵最大奇异值不超过 $\eta$。由冯·诺依曼迹不等式可以直接推出这个约束下的最优解。

$$
\begin{aligned}
&\max_{\lVert \Delta W \rVert_2 \le 1} \langle G, \Delta W \rangle \\
&= \max_{\lVert \Delta W \rVert_2 \le 1} \operatorname{tr}\left( V \Sigma^{T} U^{T} \Delta W \right) && \text{代入 } G = U \Sigma V^{T} \\
&= \max_{\lVert Z \rVert_2 \le 1} \operatorname{tr}\left( \Sigma^{T} Z \right) && \text{令 } Z = U^{T} \Delta W V \\
&= \sum_{i} \sigma_i && \text{当且仅当 } Z = I \text{ 时取等号}
\end{aligned}
$$

其中 $\sigma_i$ 是 $G$ 的第 $i$ 个奇异值。$U^{T} \Delta W V$ 是对 $\Delta W$ 做的正交变换，保谱范数，所以对 $Z$ 的约束还是 $\lVert Z \rVert_2 \le 1$。

等号在 $\Delta W = U V^{T}$ 时成立，也就是取梯度矩阵极分解的正交因子（也常记作矩阵符号函数 $\operatorname{msign}(G)$）。它的几何含义是把所有非零奇异值都拉齐到 $1$，让权重更新在每一个有效奇异子空间上都以相同的步幅推进。对于长宽不等的 $m \times n$ 矩阵，为了保持不同形状的层之间更新均方根尺度一致，通常还会乘一个 $\sqrt{\max(1, m / n)}$ 的维度缩放因子。

Shampoo 和 SOAP 同样想利用矩阵的二阶信息或谱信息，代价要大得多。Shampoo 需要为每个 $m \times n$ 权重维护 $m \times m$ 和 $n \times n$ 两个 Kronecker 统计矩阵，并周期性求矩阵逆根，显存和通信开销沉重。Muon 完全不需要二阶矩缓存，显存上只需要存一份一阶动量 $G_t$，然后用 5 步纯矩阵乘法的 Newton-Schulz 迭代去逼近 $U V^{T}$。

$$
\begin{aligned}
&\text{1. 动量累积} \\
G_t &= \beta \cdot G_{t-1} + \nabla L(W_t) \\
&\text{2. 归一化} \\
X_0 &= \frac{G_t}{\lVert G_t \rVert_F + \epsilon} \\
&\text{3. 5 步迭代} \\
A_k &= X_k X_k^{T} \\
X_{k+1} &= a \cdot X_k + \left( b \cdot A_k + c \cdot A_k^{2} \right) X_k \\
&\text{4. 权重更新} \\
W_{t+1} &= W_t - \text{lr} \cdot \text{scale}(m, n) \cdot \underbrace{X_5}_{\approx \, U V^{T}}
\end{aligned}
$$

其中 $\beta$ 是动量累积的系数，$\epsilon$ 是分母里加的小常数，$a$、$b$、$c$ 是 Newton-Schulz 迭代多项式的系数，$X_5$ 是迭代 5 步之后的矩阵，$\text{lr}$ 是学习率，$\text{scale}(m, n)$ 就是上面说的维度缩放因子。

整个正交化过程完全由 `bf16` 矩阵乘法构成，Tensor Core 利用率很高，既没有 SVD 的串行瓶颈，也不增加优化器状态显存。大型语言模型和多模态 MoE 主干上用它，代价很低，收敛加速明显，原因就在这里。

混合优化器实战里还有一个经常被忽略的细节，非方阵的更新 RMS 校准，以及 Weight Decay 给权重谱范数带来的上界。正交矩阵 $U V^{T} \in \mathbb{R}^{m \times n}$ 的所有非零奇异值都是 $1$，共有 $\min(m, n)$ 个，所以它的 Frobenius 范数恒为 $\sqrt{\min(m, n)}$。这个范数的平方是全部元素的平方和，除以元素个数再开方，就得到逐元素均方根（RMS）。

$$
\begin{aligned}
\operatorname{RMS}\left( U V^{T} \right) &= \sqrt{\frac{\min(m, n)}{m \cdot n}} && \text{平方和除以元素个数再开方} \\
&= \frac{1}{\sqrt{\max(m, n)}} && \text{代入 } \min(m, n) \cdot \max(m, n) = m \cdot n
\end{aligned}
$$

再看 AdamW。AdamW 近似逐元素取符号，更新矩阵的 RMS 差不多恒定在 $0.2 \sim 0.3$ 左右，跟矩阵尺寸 $m$、$n$ 无关。所以 Muon 的更新要乘上与维度相关的校准系数（例如 $0.2 \cdot \sqrt{\max(m, n)}$），两种参数的更新大小才在同一水平。不乘的话，在一个既有 $4096 \times 4096$ 注意力投影、又有 $4096 \times 14336$ FFN 矩阵的 Transformer 里，两种矩阵的逐元素步长分别是

$$
\begin{aligned}
\frac{1}{\sqrt{4096}} &= 0.0156 && \text{注意力投影} \\
\frac{1}{\sqrt{14336}} &\approx 0.0084 && \text{FFN 矩阵}
\end{aligned}
$$

宽矩阵的实际逐元素步长比窄矩阵缩水近一倍，Muon 参数组和 AdamW 参数组也没法共用同一套学习率刻度。

把解耦权重衰减（Decoupled Weight Decay）写进来，还能看到一个稳态界。

$$
W_{t+1} = \left( 1 - \text{lr} \cdot \text{wd} \right) W_t - \text{lr} \cdot O_t
$$

两边取谱范数，利用三角不等式和 $\lVert O_t \rVert_2 \approx 1$。

$$
\begin{aligned}
&\left\lVert \left( 1 - \text{lr} \cdot \text{wd} \right) W_t - \text{lr} \cdot O_t \right\rVert_2 \\
&\le \left( 1 - \text{lr} \cdot \text{wd} \right) \lVert W_t \rVert_2 + \text{lr} \cdot \lVert O_t \rVert_2 && \text{三角不等式} \\
&\approx \left( 1 - \text{lr} \cdot \text{wd} \right) \lVert W_t \rVert_2 + \text{lr} && \text{代入 } \lVert O_t \rVert_2 \approx 1
\end{aligned}
$$

迭代趋于稳态时，权重矩阵的谱范数被限制在下面这个界之内。

$$
\begin{aligned}
\lVert W \rVert_2 &\le \left( 1 - \text{lr} \cdot \text{wd} \right) \lVert W \rVert_2 + \text{lr} && \text{稳态下前后两步的谱范数相同} \\
\text{lr} \cdot \text{wd} \cdot \lVert W \rVert_2 &\le \text{lr} && \text{移项} \\
\lVert W \rVert_2 &\le \frac{1}{\text{wd}} && \text{两边除以 } \text{lr} \cdot \text{wd}
\end{aligned}
$$

谱范数比这个界小的时候，不等式右端比左端大，上界还可以往上走。谱范数超过这个界以后，右端比左端小，会被拉回来。所以在长期大规模训练中，给 Muon 配上适度的 Weight Decay，除了防过拟合，还直接限制了注意力层和线性层奇异值的上界，防止后期激活值单调变大。

## 正交化迭代对 `1e-4` 误差的 485 倍谱放大

接下来看数值稳定性，也就是让做工程的人头疼的那个问题。把上面矩阵迭代的每一步用 SVD 展开。设 $X_k = U \Sigma_k V^{T}$，那么

$$
\begin{aligned}
A_k &= X_k X_k^{T} = U \Sigma_k V^{T} V \Sigma_k U^{T} = U \Sigma_k^{2} U^{T} && \text{代入 } X_k \\
A_k^{2} &= U \Sigma_k^{2} U^{T}\, U \Sigma_k^{2} U^{T} = U \Sigma_k^{4} U^{T} && \text{代入 } A_k
\end{aligned}
$$

左右奇异向量 $U$ 和 $V$ 在整个迭代过程中不动，被迭代的只有对角线上的每一个奇异值 $x$。

$$
f(x) = a \cdot x + b \cdot x^{3} + c \cdot x^{5}
$$

经典数值分析教科书里逼近符号函数的三次迭代是 $g(x) = 1.5x - 0.5x^{3}$。它在原点的斜率只有 $1.5$，跑 5 步最多把小奇异值放大 $1.5^{5} \approx 7.6$ 倍。一个有效方向归一化后的奇异值如果是 $0.02$，5 步之后也才涨到 $0.15$，拉不到 $1$。要收敛得跑十几步，算力划不来。

为了在 5 步之内把小奇异值拉起来，Muon 放弃了精确收敛到 $1.000$，允许大奇异值在 $[0.7, 1.2]$ 区间内轻微震荡，再用数值优化挑出一组原点斜率很陡的五次多项式系数，$a = 3.4445$、$b = -4.7750$、$c = 2.0315$。把这个函数对 $x$ 求导。

$$
\begin{aligned}
f(x) &= 3.4445x - 4.7750x^{3} + 2.0315x^{5} && \text{代入 } a,\ b,\ c \\
f'(x) &= 3.4445 - 3 \times 4.7750 \cdot x^{2} + 5 \times 2.0315 \cdot x^{4} && \text{对 } x \text{ 求导} \\
&= 3.4445 - 14.3250x^{2} + 10.1575x^{4} \\
f'(0) &= 3.4445 && \text{代入 } x = 0
\end{aligned}
$$

在 $x = 0$ 附近，高次项几乎为零，每迭代一步奇异值就乘以 $3.4445$。连续迭代 5 步，线性放大倍数 $f'(0)^{5} \approx 485$，计算过程是

$$
\left( f'(0) \right)^{5} = 3.4445^{5} \approx 484.89 \approx 485
$$

拿两组具体数字走一遍这 5 步，看看这个斜率起的作用。

先看一个正常的信号方向，假设归一化后奇异值 $x_0 = 0.5$。前两步是

$$
\begin{aligned}
x_1 &= f(0.5) = 3.4445 \times 0.5 - 4.7750 \times 0.125 + 2.0315 \times 0.03125 && \text{代入 } x_0 = 0.5 \\
&= 1.72225 - 0.596875 + 0.063484 \approx 1.1889 && \text{逐项相乘再相加} \\
x_2 &= f(1.1889) \approx 0.858 && \text{代入 } x_1 = 1.1889
\end{aligned}
$$

第 1 步一步就超过了 $1$。第 2 步之后，奇异值在 $0.85 \sim 1.15$ 之间稳住，这正是我们想要的拉齐效果。

再看一个藏在真实梯度零空间里的底层算子误差。两种硬件的 FlashAttention 实现在分块大小、在线 Softmax 归约顺序或近似指数指令上略有差别，单步反传以后，在原本奇异值为 $0$ 的方向上多出一个 $x_0 = 10^{-4}$ 的浮点误差。把它放进这 5 步迭代，第 1 步代入之后是

$$
\begin{aligned}
x_1 &= f(x_0) = 3.4445 \times \text{1.000e-4} - 4.7750 \times \text{1.000e-12} + 2.0315 \times \text{1.000e-20} \\
&\approx \text{3.445e-4} && \text{高次项几乎为零}
\end{aligned}
$$

5 步走下来如下。

| 步 | 奇异值 |
| --- | --- |
| Step 0 | $x_0 = \text{1.000e-4}$ |
| Step 1 | $x_1 = f(x_0) = \text{3.445e-4}$ |
| Step 2 | $x_2 = f(x_1) = \text{1.186e-3}$ |
| Step 3 | $x_3 = f(x_2) = \text{4.087e-3}$ |
| Step 4 | $x_4 = f(x_3) = \text{1.408e-2}$ |
| Step 5 | $x_5 = f(x_4) = \text{4.849e-2}$，单步放大约 485 倍 |

仅仅一次优化器更新，$10^{-4}$ 的底层误差就被抬到了 $\sim 0.05$。要是 FlashAttention 反向的差异达到 $\text{1e-3}$，5 步迭代之后它会到 $0.485$，已经和真实主信号的奇异值相当。

还有第二重效应，来自三个系数的符号组合，$+3.4445$、$-4.7750$、$+2.0315$。$x$ 靠近 $1$ 时，三项的绝对值分别有 $3.44$、$4.78$、$2.03$，相加的结果却只有 $0.701$，这是典型的大数相减（Catastrophic Cancellation）。`bf16` 只有 7 位尾数，机器精度约 $2^{-8} \approx 3.9\text{e-3}$。在这种算术环境下，正负抵消每一步都会丢掉 2 到 3 位有效精度，新的舍入误差进入小奇异值方向，再被下一轮的 $3.4445$ 倍斜率继续放大。

两重效应叠在一起，开头那个现象就能解释了。AdamW 更新时逐元素除以二阶矩的平方根，梯度里多出 $10^{-4}$ 的算子噪声，传到更新里还是很小的量，被二阶矩平滑压了下去。Muon 为了在 5 步内拉齐有效子空间，把 $f'(0)^{5} \approx 485$ 这个放大倍数带进了优化器，硬件底层任何微小的数值分歧都会被系统性地放大，再经过几十步非线性前反向传播的级联放大，两条训练轨迹就越走越远。拉平有效奇异值的收益和放大零空间噪声的代价，在 Muon 这里出自同一个五次多项式。

## Muon 的学习率合适区间与 Warmup 的作用

顺着同一个谱约束视角，还能看懂 Muon 在实战里的第二个难点，学习率的合适区间比 AdamW 窄得多。

在 AdamW 里，如果某一个 batch 恰好撞上脏数据或异常的尖峰梯度，二阶矩 $v_t$ 会立刻抬高，分母 $\sqrt{v_t}$ 跟着变大，对这一步的更新起阻尼作用。即便触发了梯度裁剪或 spike skip，单步的破坏也是受控的。Muon 强行把每个二维权重的更新矩阵拉成近似正交阵，不管当前这一步的真实梯度信号是强是弱、信噪比是高是低，更新矩阵的谱范数总在 $\sim 1$ 附近。在多模态联合训练中盲目把学习率拉高到 $\text{2e-4}$ 甚至 $\text{4e-4}$，只要自回归分支在早期遇到几步方向凌乱的批次，谱范数不打折的错误更新就会把注意力 logits 推入饱和区，loss 直接往上冲。这种发散源自单步步长越过了局部曲率的稳定半径。单纯拉长 warmup 步数，或者打开 gradient spike skip，往往只是把发散的时间往后推。把学习率压回 $10^{-4}$ 级别，配合平滑的调度，反倒能安稳跑完数万步，并持续拉开相对 AdamW 的收敛优势。

## 排错方法与混合优化器的参数分组

把数学账算明白之后，工程上的排错和防御做法也就清楚了，不用再盲调。

遇到跨硬件平台上前几步贴合、几十步后分叉的发散，最省时间的定位手段是 Eager Attention 对照法。先不用去翻分布式并行框架和数据加载器，直接把融合 FlashAttention 临时替换成原生 PyTorch Eager Attention，跑一段几十步的短对照。如果替换后两条曲线立刻重合、发散消失，就能确定问题所在，并行逻辑和数据流没有问题，是融合注意力内核的微小数值误差撞上了 Newton-Schulz 的 $485$ 倍谱放大。

常规训练配置里，不要把整张网络的所有参数都交给 Muon，参数要分组。Embedding、LM Head 和所有 1D 归一化参数不能给 Muon。1D 向量没有二维谱结构，Embedding 表在单个 batch 里是稀疏的逐行查表，对整张词表矩阵做行间正交化，反而会把不相关的词向量强行混在一起。注意力模块里对数值扰动最敏感的特定投影层（例如 KV 投影与 Output 投影），建议留在更稳健的 AdamW 参数组。这些入口容易引起数值漂移，交给宽容度更高的 AdamW。只把占计算和参数大头的主体 2D 线性层与 MoE 专家权重交给 Muon，既能拿到正交化带来的收敛收益，又能把发散风险压到最低。

分布式排错里还有一个经常遇到的问题。改了并行切分策略（比如调整 Context Parallel 维度）之后，多步曲线和原配置对不上，怎么确认这是自己写出了并行 Bug，还是浮点加法不满足结合律 $(a + b) + c \neq a + (b + c)$ 造成的正常漂移？做法是开启确定性归约开关，临时把通信归约和关键算子的浮点累加顺序严格对齐。对齐累加顺序以后，如果单步前向激活和反向梯度能做到逐 bit 完全一致，就能排除代码 Bug。多步之后冒出来的差异，纯粹是初期非平稳权重下微小舍入误差经由 Newton-Schulz 放大的混沌效应。

---

[← Back to Articles](./)
