# 这批数据里没有「帆」，它的词向量为什么还有梯度？

*Published: December 27, 2026*

有些字符串可以被分词器完整地切成一个 token，送进模型后，却连原样复述都很困难。看到五道口纳什[关于故障 token 的讨论](https://www.bilibili.com/video/BV1qZRZBcEiH/)，我首先想到了一个解释。假如训练语料里从来没出现过这个词，那它在词表里的那一行，应该一直停在随机初始化吧？

把这个想法缩小到一步训练，问题就容易验证了。现在只有一个输入「雨」，监督它预测「伞」。词表里多留一个「帆」，输入没它，答案也没它。反向传播一次，打印「帆」那一行的梯度。

同一份数据，同样的预测概率，我可以让结果是 $[0,0]$，也可以让结果是 $[1/3,0]$。区别只在于**查词用的表，和给下一个词打分用的表，是不是同一个参数。**

## 词表里的同一行，一次查入，一次读出

我沿着[五道口纳什从梯度看交叉熵的选题](https://www.bilibili.com/video/BV1YN5d67ETR/)做了一个三词实验。下面是手造的词表，三个字各占一个 ID。暂时绕过所有 Transformer 块，让输入查到的向量直接充当最后的隐藏状态。两张表都按下面的数值初始化。

| ID | 词 | 输入表中的行 | 输出表中的行 |
| --- | --- | --- | --- |
| 0 | 雨 | $(1,0)$ | $(1,0)$ |
| 1 | 伞 | $(1,1)$ | $(1,1)$ |
| 2 | 帆 | $(1,-1)$ | $(1,-1)$ |

输入侧是一次[按编号查表](https://docs.pytorch.org/docs/2.10/generated/torch.nn.Embedding.html)。设输入表为 $E$，这次只拿出 $h=E_0=(1,0)$。把 $E_2$ 改成什么都不影响这一步。只要两张表相互独立，损失沿这条查表路径传给 $E_2$ 的梯度就为零。

输出侧做的是另一个操作。设输出表的第 $j$ 行是 $w_j$，每一行和 $h$ 做一次内积，给每个候选词打分。这里去掉了偏置，三个分数全是 1，所以每个词的概率都是 $1/3$。

**「帆」没当过这道题的答案，却参加了这道题的竞争。** 如果把它的分数单独调高，「伞」的概率就会下降，交叉熵就会变大。这已经足够说明损失对「帆」的分数有导数。

## 分母里那一项值多少

只看一个有效的预测位置，用硬标签、全词表 softmax，没有标签平滑和类别权重。令 $y$ 为「伞」的编号，把 [PyTorch 的交叉熵](https://docs.pytorch.org/docs/2.10/generated/torch.nn.CrossEntropyLoss.html)写开。

$$
z_j=w_j^\top h,\qquad
L=-z_y+\log\sum_k\exp(z_k).
$$

先对某个分数 $z_j$ 求导。第一项只有在 $j=y$ 时给出 $-1$。第二项的导数是 $\exp(z_j)/\sum_k\exp(z_k)$，正好是模型当前给这个词的概率 $p_j$。再沿着内积往回走一步。

$$
\frac{\partial L}{\partial w_j}
=\left(p_j-\mathbf{1}_{j=y}\right)h.
$$

所以「雨」「伞」「帆」三个输出行的梯度依次是 $(1/3,0)$、$(-2/3,0)$、$(1/3,0)$。看起来「帆」收到的是正数，但梯度下降会减去它。只更新这一行，固定 $h$，学习率取 $0.3$，它的第一维就从 1 降到 0.9。模型在这个上下文里给「帆」打的分也跟着降了。

这一步能教模型「雨」后面少猜「帆」。至于「帆」出现在输入里时该怎么理解，单凭这个方向的更新还看不出来。

### 暂时不用 autograd，核一次正负号

让「雨」和「伞」的分数固定在 1，只把「帆」的分数写成 $z$。把分母里的 $e$ 提出去，损失可以简化成 $L(z)=\log(2+e^{z-1})$。在 1 的左右各取一点，拿割线斜率估计这个导数。

$$
L'(1)\approx\frac{L(1+\delta)-L(1-\delta)}{2\delta}.
$$

<SailDerivativeLab />

把步长从 2 调到 0.1。两点相距很远时，割线还跨过了曲率不同的几段。缩到附近，斜率逐渐靠近 $1/3$。这次只用了前向计算。排查自定义损失时，也可以沿着某个参数方向这样试两次，和反向传播给出的方向导数对照。步长太小，两次损失在低精度下会舍入成同一个数，所以核对时我会先用双精度。

## 把两张表绑在一起

在五道口纳什早年的 [GPT-2 权重共享](https://www.bilibili.com/video/BV1ec411971a/)里，这两张表叫 `wte` 和 `lm_head`。我想弄清它们是数值恰好一样，还是连参数都只存了一份。

[Press 和 Wolf 的论文](https://arxiv.org/abs/1608.05859)分析了输入输出权重共享时的更新规则。在 [nanoGPT 的实现](https://github.com/karpathy/nanoGPT/blob/f08abb45bd2285627d17da16daea14dda7e7253e/model.py#L133-L138)中，可以直接看到把 `lm_head.weight` 赋给 `wte.weight` 的那一行。此后同一个参数沿两条路径参与计算，反向时两边的贡献相加。

对「帆」来说，输入贡献为零，输出贡献为 $(1/3,0)$。换成「雨」就更有意思。输入查到了它，所以还得算损失对隐藏状态的导数。

$$
\frac{\partial L}{\partial h}
=\sum_j p_j w_j-w_y
=(1,0)-(1,1)=(0,-1).
$$

加上它作为候选词的输出梯度，共享表里「雨」这一行得到 $(1/3,-1)$。这个例子专门给输入和输出设计了两个不同的方向，方便一眼认出它们。

下面可以切换两张表是否共享，并改变「帆」的第一维。先保持滑块在 1，只切换共享开关。三个概率都没动，最右列的梯度却变了。再把滑块往左拖，看看「帆」在分母里几乎没有分量时，梯度还剩多少。

<EmbeddingGradientLab />

实验里的每次操作都会从表里的数值重新算一遍前向和反向，没有执行优化器更新。独立模式下两张表的初值也一起变，但它们各自保存梯度。下面用 PyTorch 复现默认位置。

```python
import torch
import torch.nn.functional as F

for tied in (False, True):
    E = torch.tensor([[1., 0.], [1., 1.], [1., -1.]], requires_grad=True)
    W = E if tied else E.detach().clone().requires_grad_()
    h = F.embedding(torch.tensor([0]), E)
    logits = F.linear(h, W)
    loss = F.cross_entropy(logits, torch.tensor([1]))
    loss.backward()
    print(tied, "E[帆]", E.grad[2], "W[帆]", W.grad[2])
    print("E[雨]", E.grad[0])
```

```text
False E[帆] tensor([0., 0.]) W[帆] tensor([0.3333, 0.0000])
E[雨] tensor([-5.9605e-08, -1.0000e+00])
True E[帆] tensor([0.3333, 0.0000]) W[帆] tensor([0.3333, 0.0000])
E[雨] tensor([ 0.3333, -1.0000])
```

这是在 CPU 上用 PyTorch 2.11、FP32 得到的一次输出。第二行的第一维按手算是 0，实际留了一点[浮点归约误差](./fp-determinism-cross-hardware-alignment.md)。第三行打印了同一份梯度两次。如果再把 `E.grad` 和 `W.grad` 加起来，就会把更新算重。

## 只给一道题，能让「帆」的梯度变成负数吗

把刚才的表恢复原样。「雨」后面接「伞」，三个分数全是 1。连老师也把「伞」排在第一名。这时候让学生跟着老师学，学生会给「帆」降分吗？

五道口纳什那期[知识蒸馏](https://www.bilibili.com/video/BV16V4y18733/)有一份[用 BERT 教小模型做意图分类的笔记](https://github.com/chunhuizhang/bert_t5_gpt/blob/c8b73f6eac02fe6a548a286c52405eed1324d8c6/tutorials/13_kd_pipeline.ipynb)。我把里面的 `DistillTrainer.compute_loss` 搬到这道三选一的题里。老师只给分，反向传播时把它的分数当常数。沿用笔记的记号，$\alpha$ 是硬标签那一项的权重。

先给老师手填三个分数，按「雨、伞、帆」排成 $(0,\log 25,\log 16)$，对数取自然底。把两边的分数各除以温度 $T$ 再做 softmax，得到教师分布 $p_T$ 和学生分布 $q_T$。学生给每个词的分数都相同，无论怎么调温度，概率始终各占三分之一。

以 $T=2$ 为例，老师给三个词的权重变成 $1,\sqrt{25},\sqrt{16}$，归一化后正好是 10%、50%、40%。**老师和硬标签都把「伞」排第一，却对「帆」有分歧。** 按硬标签，「帆」现在占了太多。按老师的分配，学生还少给了它约 6.67 个百分点。

$$
L=\alpha\,(-\log q_1(\text{伞}))
  +(1-\alpha)T^2 D_{\mathrm{KL}}(p_T\Vert q_T).
$$

硬标签一项仍然用温度 1。把 KL 散度拆开，含学生分数的只有 $-\sum_j p_T(j)\log q_T(j)$。对「帆」的原始分数求导，沿用前面拆分母的办法，减去的目标值换成了老师给「帆」的概率。分数进 softmax 前除过一次 $T$，链式法则还得带出一个 $1/T$。

$$
g_{\text{帆}}=\frac{\alpha}{3}
+(1-\alpha)T\left(\frac13-p_T(\text{帆})\right).
$$

<SailDistillLab />

取 $\alpha=1/5$，硬标签贡献 $1/15$，蒸馏项贡献 $-8/75$。总梯度是 $-1/25$，减去它就给「帆」涨了分。点「不乘 T²」，第二项缩为四分之一，变成 $-2/75$。总梯度正好翻到 $+1/25$。**老师和学生给出的概率一个都没动，分数的更新方向却反过来了。**

点「重置」，再把硬标签权重从 0.28 拖到 0.29。这次连温度都没动。让两边的贡献恰好抵消，解 $\alpha/3=(1-\alpha)\,2/15$，就得到中间那道分界线 $\alpha=2/7$。

### 老师的分配越来越平均，怎么推得更用力了

把权重恢复成 0.20，再把温度从 2 拉到 8。老师给「帆」的份额从 40% 降到约 36.17%，越来越接近学生。看实线，梯度却从 $-0.04$ 变成约 $-0.1151$。

这里藏着[蒸馏论文第 2 节](https://arxiv.org/pdf/1503.02531#page=3)里乘 $T^2$ 的理由。温度够高时，对固定的分数用 $e^{z/T}\approx 1+z/T$ 展开，两边的概率差通常按 $1/T$ 缩小，求导还带一个 $1/T$。乘回 $T^2$ 能补偿这个量级，不能保证每个温度下的梯度都一样大。

实线会一直往下走吗？把老师的三个分数都减去平均值 $\bar z=(\log 25+\log 16)/3$，概率不变。再做刚才的展开，分母里三个一次项刚好抵消，分母近似等于 3。于是有

$$
T\left(\frac13-p_T(\text{帆})\right)
\longrightarrow -\frac{\log 16-\bar z}{3}.
$$

算上硬标签和两项各自的权重，实线最终趋近 $-0.1401$，虚线里的蒸馏贡献却会消失，只剩 $1/15$。下面按 [PyTorch 的 KL 参数顺序](https://docs.pytorch.org/docs/2.10/generated/torch.nn.KLDivLoss.html)核对一遍，学生传对数概率，老师传普通概率。

```python
def sail_grad(T, compensate):
    z = torch.ones(1, 3, dtype=torch.float64, requires_grad=True)
    teacher = z.new_tensor([[1., 25., 16.]]).log()
    kd = F.kl_div((z / T).log_softmax(-1), (teacher / T).softmax(-1),
                  reduction="batchmean")
    loss = 0.2 * F.cross_entropy(z, torch.tensor([1]))
    loss = loss + 0.8 * (T**2 if compensate else 1) * kd
    return round(torch.autograd.grad(loss, z)[0][0, 2].item(), 4)

print(sail_grad(2, True), sail_grad(2, False), sail_grad(8, True))
# -0.04 0.04 -0.1151
```

乘上隐藏状态 $(1,0)$ 就得到「帆」这一行的梯度。哪怕共享输入输出权重，「雨」也没有查到「帆」那一行，刚才的正负号原样保留。接下来撤掉老师，只留硬标签，看看别的位置能不能起到同样的作用。

## 四道题都没选「帆」，其中一道反而给它涨了分

单独做一道题时，减去「帆」的输出梯度，会把它在这道题上的分数往下推。那一次做四道题，四个分数都会下降吗？

把输入部分先冻结，只留下刚才的三行输出权重。四个位置的正确答案都是「伞」，最后一层只交来两种单位长度的隐藏状态。A 是 $(1,0)$，B 是 $(\cos\theta,\sin\theta)$。这里直接指定隐藏状态，方便单独改变它们的夹角。四个位置共用一张输出表，损失取平均。

A 上「帆」的概率仍是 $1/3$。在 B 上，把三行权重分别和隐藏状态做内积，得到 $\cos\theta$、$\cos\theta+\sin\theta$、$\cos\theta-\sin\theta$。每个分数都有的 $\cos\theta$ 可以一并减掉，剩下一个只和纵坐标有关的概率。

$$
p_B=\frac{e^{-\sin\theta}}{1+e^{\sin\theta}+e^{-\sin\theta}}.
$$

这有个好处。把 B 从 $60^\circ$ 转到 $120^\circ$，两个位置之间的内积从正变负，B 自己给「帆」的概率却完全没变。我可以把「梯度转了方向」和「这个词的概率变小了」分开看。

先把图中的角度调到 60°，再转回 120°，配比保持 2 比 2。留意 B 的最后一列。再点「正好抵消」，然后点「反向升分」，比较这两次有多少位置给「帆」贡献了梯度。

<SailBatchLab />

图里的两支彩色箭头分别汇总了 A 和 B 的贡献。设 A 出现 $n$ 次，B 就出现 $4-n$ 次。把每一支箭头拆成长度和方向，合梯度 $g$ 只有两项。

$$
a=\frac{n}{12},\qquad b=\frac{(4-n)p_B}{4},
\qquad g=a h_A+b h_B.
$$

图中「保留的长度」取 $\|g\|_2/(a+b)$。分母先算长度再相加，分子先把向量相加再算长度。当夹角是 $180^\circ$、两边各出现两次时，$a=b=1/6$，两支箭头首尾相接回到原点。只打印 `W.grad[2]`，看起来和查表时从没用到过这一行一样。打印四个位置各自的梯度范数，就会发现每个位置在取平均前都贡献了 $1/3$。

## 哪个位置能把另一个位置推回去

用[无动量、无权重衰减的 SGD](https://docs.pytorch.org/docs/2.10/generated/torch.optim.SGD.html)，只让「帆」这一行走一步，$w'=w-\eta g$。B 上分数的变化量可以由箭头在 B 方向上的投影直接读出来。

$$
\begin{aligned}
\Delta z_B &=(w'-w)^\top h_B\\
&=-\eta\left(b+a\cos\theta\right).
\end{aligned}
$$

括号里的 $b$ 来自 B 自己，始终想把分数往下压。A 的贡献带着一个余弦。夹角超过直角时，A 就开始往回推，推力足够大，也就是 $a\cos\theta < -b$ 时，B 的分数会上升。拿图里的两个角度实际算一次，学习率取 $0.3$。

| 夹角，A 和 B 各两次 | $p_B$ | $b$ | $a\cos\theta$ | $\Delta z_B$ |
| --- | ---: | ---: | ---: | ---: |
| $60^\circ$ | 0.1107 | 0.0554 | +0.0833 | −0.0416 |
| $120^\circ$ | 0.1107 | 0.0554 | −0.0833 | +0.0084 |

还有个不用三角函数就能复核的例子。把夹角拉到 $180^\circ$，A 出现三次，B 只出现一次。每个位置都把三种答案看得一样可能。三票对一票，平均下来「帆」的梯度是 $(1/6,0)$。它的权重第一维从 1 变成 0.95，乘到 A 上少了 0.05，乘到 B 上却从 $-1$ 变成 $-0.95$。

```python
import torch
from torch.nn.functional import cross_entropy

W = torch.tensor([[1., 0.], [1., 1.], [1., -1.]],
                 dtype=torch.float64, requires_grad=True)
y = torch.ones(4, dtype=torch.long)
for n in (2, 3):
    H = W.new_tensor([[1., 0.]] * n + [[-1., 0.]] * (4 - n))
    z = H @ W.T
    loss = cross_entropy(z, y)
    g = torch.autograd.grad(loss, W)[0][2]
    new_z = z.detach().clone()
    new_z[:, 2] -= 0.3 * (H @ g)
    print(n, f"{g[0]:.4f}", f"{new_z[-1, 2]-z[-1, 2]:+.4f}",
          f"{loss.item():.6f}", f"{cross_entropy(new_z, y):.6f}")
```

```text
A次数   梯度第一维   B分数变化   原损失     新损失
2       0.0000      +0.0000    1.098612   1.098612
3       0.1667      +0.0500    1.098612   1.090556
```

第二行里，B 的损失确实变大了。把 A 的三次改善加起来，还足以让平均损失下降。这也是为什么只看训练曲线，很难知道某个罕见上下文里的复述能力往哪边变了。

这个算法能用在更长的序列上。把有效位置按行堆成矩阵 $H$，把每个位置给「帆」的概率排成列向量 $p$。仍假设它从未成为目标，一步之后，所有位置上这个词的分数变化就是 $-\eta H(H^\top p)/N$。中间的 $H^\top p/N$ 正是这一行的梯度。即使想知道一万个位置互相影响的总效果，也只要先求出这个隐藏维大小的向量，再左乘一次 $H$，省下构造一亿个两两内积的空间。

到真实模型里，要先说清楚自己测的是哪种变化。上面固定了隐藏状态和另外两行，分数上升就意味着概率上升。整张表一起更新时，竞争对手也可能涨得更快。再解冻上游网络，连用来量投影的方向 $h_B$ 都会移动。

## 两票对两票，为什么「帆」还在动

把刚才的两批数据倒过来喂。先给三次 A、一次 B，再给两次 A、两次 B。第二批的梯度正好抵消，还能从参数里读出上一批偏向谁吗？

五道口纳什[比较 Adam、AdamW 和 L2 正则的那一期](https://www.bilibili.com/video/BV1Wt421b7uA/)有两份配套笔记。我从[第一份](https://github.com/chunhuizhang/llm_aigc/blob/89a15def8d7987033fdc1322d938a0202e9f1843/tutorials/nn_basics/optimizer/adadelta_adam.ipynb)里取出 Adam 的偏差修正，再按[第二份](https://github.com/chunhuizhang/llm_aigc/blob/89a15def8d7987033fdc1322d938a0202e9f1843/tutorials/nn_basics/optimizer/l2_reg_weight_decay_adaw.ipynb)的写法，盯着 $\lambda w$ 在哪一步加入。只算「帆」的第一维 $w=1$，两步就够了。

这里得小心。如果第一步真把第一维从 1 改成了 0.95，下一批 A 和 B 给「帆」的概率就不再相等，原先的抵消条件也跟着变了。所以我把第一步的学习率和衰减都设为零，照常让优化器记下梯度。第二步再把学习率 $\eta$ 和衰减系数 $\lambda$ 都调到 0.1。

为了能心算，两个平均系数 $\beta_1,\beta_2$ 都取 $1/2$。AdamW 把数据梯度和它的平方各存一份移动平均，初值都是零。第一步 $g_1=1/6$，第二步 $g_2=0$。

| 步数 | $m_t=(m_{t-1}+g_t)/2$ | $v_t=(v_{t-1}+g_t^2)/2$ |
| --- | ---: | ---: |
| 1 | $1/12$ | $1/72$ |
| 2 | $1/24$ | $1/144$ |

第二步的两个数都要除以 $1-(1/2)^2=3/4$，修正从零开始造成的偏差。把得到的 $\hat m_2=1/18$ 和 $\hat v_2=1/108$ 代进 [PyTorch 的 AdamW 更新式](https://docs.pytorch.org/docs/2.10/generated/torch.optim.AdamW.html)，取 $\epsilon=10^{-8}$。

$$
\Delta w=
\underbrace{-\eta\frac{\hat m_2}{\sqrt{\hat v_2}+\epsilon}}_{\approx -0.057735}
\underbrace{-\eta\lambda w}_{-0.01}
\approx -0.067735.
$$

<SailAdamLab />

先关掉衰减，把上批改成「1 A ＋ 3 B」。这一次「帆」在 A 上的分数会涨约 0.057735。再换成「2 A ＋ 2 B」，历史动量也没了。每次第二批都交出同一行零梯度，光凭它连分数往哪边走都猜不出来。

还可以让两个优化器走向相反的方向。选第一维、上批「1 A ＋ 3 B」，让衰减系数从 0.08 加到 0.09。Adam 加 L2 的条形从右边跑到了左边，AdamW 却一直在右边。临界点就在刚才那张表里。上批梯度换成 $-1/6$ 后，Adam 的第二步一阶矩为

$$
m_2=-\frac{1}{24}+\frac{\lambda}{2}.
$$

分母恒正，偏差修正也不会改变符号，于是 Adam 的更新在 $\lambda=1/12$ 处变向。AdamW 仍然单独扣去 $0.1\lambda$。把系数调到 0.1，前者让参数减小约 0.008805，后者却让它增大约 0.047735。两次用的上批记录和本批梯度完全一样。

保持衰减为 0.1，再看第二维。这个坐标一直没有数据梯度，初值是 $-1$。AdamW 只把它乘以 0.99。换成[把 L2 正则并进梯度的 Adam](https://github.com/pytorch/pytorch/blob/v2.10.0/torch/optim/adam.py#L416-L478)，优化器用 $g_2+\lambda w=-0.1$ 更新两份平均，算出 $\hat m_2=-1/15$、$\hat v_2=1/150$，最后得到约 $-0.91835$。[两种算法的差别](https://arxiv.org/abs/1711.05101)在这个从未收到信号的坐标上尤其容易量出来。由于这里的 A、B 都水平，拿它们重新算分还完全看不出第二维的变化。

下面沿用上面的 `W`、`y` 和 `cross_entropy`。最后一次对照只清空梯度，不做第二次反向传播。

```python
for cls, skip in [(torch.optim.AdamW, False), (torch.optim.Adam, False),
                  (torch.optim.AdamW, True)]:
    P = torch.nn.Parameter(W.detach().clone())
    opt = cls([P], lr=0., betas=(0.5, 0.5), weight_decay=0.)
    for n in (3, 2):
        opt.zero_grad(set_to_none=True)
        if n == 2:
            opt.param_groups[0].update(lr=0.1, weight_decay=0.1)
        if n == 3 or not skip:
            H = P.new_tensor([[1., 0.]] * n + [[-1., 0.]] * (4 - n))
            cross_entropy(H @ P.T, y).backward()
            if n == 2:
                torch.testing.assert_close(P.grad[2], P.new_zeros(2))
        opt.step()
    print(cls.__name__, int(opt.state[P]["step"]), P[2].tolist())
# AdamW 2 [0.9322649790810368, -0.99]
# Adam 2 [0.9031504079785994, -0.9183503519072261]
# AdamW 1 [1.0, -1.0]
```

最后一行连步数都停在了 1。这里整张稠密的表只注册为一个参数，PyTorch [按参数检查 `grad is not None`](https://github.com/pytorch/pytorch/blob/v2.10.0/torch/optim/adam.py#L148-L166)。`P.grad` 有值时，把 `P.grad[2]` 清零仍会走上面的两项更新。`P.grad` 整体为 `None` 时，这一步连「雨」「伞」也跳过。想让「帆」单独停住，把它那行数据梯度清零还不够。

### 第一维少了 0.067735，概率也跟着少这么多吗

回到上批「3 A ＋ 1 B」、衰减系数 0.1 的 AdamW 算例，把两步后的三行一起取出来。第一批里，「雨」和「帆」的梯度相同，「伞」的梯度第一维是 $-1/3$。第二批三行同时抵消。走完这两步，A 上「雨、伞、帆」的分数依次约为 0.932265、1.047735、0.932265。把第一项从三个分数里都减掉，又能用开头拆分母的办法算出「帆」的概率。

$$
p_A=\frac{1}{2+\exp(0.11547)}\approx0.32027,\qquad
p_B=\frac{1}{2+\exp(-0.11547)}\approx0.34591.
$$

这里还有个意外。只调第二步的衰减系数，图里第一维一直在动，重新算出的两个概率却都不动。因为走这一步之前，三行的第一维恰好都是 1，AdamW 给三项分数加了同一个常数，softmax 把它约掉了。换一个不水平的隐藏状态，三个词的投影不同，就未必有这个巧合了。

上批的记录能让参数继续变，所有候选一起平移时概率可以不变。那能不能直接在交叉熵里指定一个词，让它从这场竞争里退出？

## 把「帆」设成 ignore_index，会不会让它彻底消失

假设为了省事，训练时借了「帆」的 ID 当填充符。有人在损失函数里写下 `ignore_index=2`。现在拼两行完全相同的分数，第一行的正确答案是「伞」，第二行是填充。下面把「帆」所在的最后一列单独打印出来。

```python
z = torch.ones(2, 3, requires_grad=True)
y = torch.tensor([1, 2])
for scores in (z, z[:, :2]):
    loss = cross_entropy(scores, y, ignore_index=2)
    grad = torch.autograd.grad(loss, z)[0]
    print(f"{loss.item():.6f}", grad[:, 2])
# 1.098612 tensor([0.3333, 0.0000])
# 0.693147 tensor([0., 0.])
```

第一次只忽略目标为 2 的位置。第二行损失取消，第一行仍然是三选一，梯度除以一个有效位置。第二次又删掉了最后一列，第一行才变成二选一。这里恰好删的是最后一个 ID，剩余标签不用重新编号，忽略值也可以落在类别范围外。

这个例子给调试留了一条线索。碰到填充行有梯度时，先看那笔梯度来自哪个位置。若来自第一行，检查输出词表里保留了哪些类别。若被忽略的那一行分数仍收到来自交叉熵的梯度，就要核对标签移动一位后，填充位置和忽略值是否还对齐。再往前追到隐藏状态时，还有另一条路径。即使某个位置不算自己的损失，它作为上下文参与后续预测时，仍可能从后面的位置接到梯度。

## 怎么判断一个 token 真的缺乏训练

回到最初的复述问题。有梯度，和有足够多的例子教模型用好这个词，中间隔着多远？

有时每个位置给出的概率都极小，有时像刚才那四道题，几份很大的梯度恰好互相抵消。再看[多轮工具调用中的损失掩码](./agent-rollout-loss-mask.md)，一个词还可能频繁出现在上下文里，却很少被选作直接监督目标。统计原始文本里的字频很难分辨这些情形。

我会先做三次检查。

1. **对 ID。** 用模型配套的分词器，把提示、目标和实际回复分别打印为 ID。改变前导空格和相邻标点，确认复述失败时是否真的走了可疑的那一行。[相同字符串也能对应不同的 ID 序列](./agent-token-roundtrip.md)。
2. **对监督位置。** 有训练数据时，分别统计这个 ID 被输入查到的次数、作为有效目标的次数。只拿到检查点时，可以比较它在几种上下文里的输出概率，做原样复述对照，但无法从中读出训练频次。
3. **对参数。** 确认输入输出是否共享、是否冻结，分开记录反向后的梯度和优化器走完一步的参数差值。再核对整张表的步数和「帆」的历史动量，区分梯度抵消、参数被跳过和衰减造成的变化。

[《Fishing for Magikarp》](https://arxiv.org/abs/2405.05417)中有个我很喜欢的案例。研究者在 StarCoder2 公开的分词器训练数据里，把几个异常长的 token 追溯到一份演示 Java 变量长度的文件。这样就解释了为什么它们会在词表里占据位置。至于具体模型后来见过几次这些 token、复述失败有没有别的原因，还得找独立证据。

如果只能在调试器里多打一个断点，我会停在算「伞」的概率之前，单独把「帆」的分数降一点。只要「伞」的损失跟着变了，就找到了那条最容易漏算的梯度路径。

## 延伸阅读

如果想从损失的定义往回推，可以连着看五道口纳什的两期旧视频。[从最大似然到交叉熵](https://www.bilibili.com/video/BV1JK4y187WD/)讲目标函数的来由，[PyTorch 里的 CrossEntropyLoss](https://www.bilibili.com/video/BV1NY4y1E76o/)则把它拆成 LogSoftmax 和 NLLLoss。「帆」参与了前者的归一化，后者只取「伞」那一项。

---

[← Back to Articles](./)

<script setup>
import SailDistillLab from '../.vitepress/theme/components/SailDistillLab.vue'
import SailAdamLab from '../.vitepress/theme/components/SailAdamLab.vue'
import EmbeddingGradientLab from '../.vitepress/theme/components/EmbeddingGradientLab.vue'
import SailBatchLab from '../.vitepress/theme/components/SailBatchLab.vue'
import SailDerivativeLab from '../.vitepress/theme/components/SailDerivativeLab.vue'
</script>
