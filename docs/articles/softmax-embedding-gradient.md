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

这是在 CPU 上用 PyTorch 2.10、FP32 得到的一次输出。第二行的第一维按手算是 0，实际留了一点[浮点归约误差](./fp-determinism-cross-hardware-alignment.md)。第三行打印了同一份梯度两次。如果再把 `E.grad` 和 `W.grad` 加起来，就会把更新算重。

## 怎么判断一个 token 真的缺乏训练

回到最初的复述问题。有梯度，和有足够多的例子教模型用好这个词，中间隔着多远？

先把一个位置扩展到多个位置。如果「帆」从来没当过正确答案，它的输出梯度就是各个位置的 $p_{\text{帆}}h$ 求和，取平均损失时还要除以有效位置数。有的概率极小，有的向量方向相反，求和后可以接近零。再看[多轮工具调用中的损失掩码](./agent-rollout-loss-mask.md)，一个词还可能频繁出现在上下文里，却很少被选作直接监督目标。统计原始文本里的字频很难分辨这些情形。

我会先做三次检查。

1. **对 ID。** 用模型配套的分词器，把提示、目标和实际回复分别打印为 ID。改变前导空格和相邻标点，确认复述失败时是否真的走了可疑的那一行。[相同字符串也能对应不同的 ID 序列](./agent-token-roundtrip.md)。
2. **对监督位置。** 有训练数据时，分别统计这个 ID 被输入查到的次数、作为有效目标的次数。只拿到检查点时，可以比较它在几种上下文里的输出概率，做原样复述对照，但无法从中读出训练频次。
3. **对参数。** 确认输入输出是否共享、是否冻结，分开记录反向后的梯度和优化器走完一步的参数差值。即使当前这一行的梯度为零，只要整张参数表仍在更新，[AdamW 的历史动量和权重衰减](https://docs.pytorch.org/docs/2.10/generated/torch.optim.AdamW.html)也可能让这一行移动。

[《Fishing for Magikarp》](https://arxiv.org/abs/2405.05417)中有个我很喜欢的案例。研究者在 StarCoder2 公开的分词器训练数据里，把几个异常长的 token 追溯到一份演示 Java 变量长度的文件。这样就解释了为什么它们会在词表里占据位置。至于具体模型后来见过几次这些 token、复述失败有没有别的原因，还得找独立证据。

如果只能在调试器里多打一个断点，我会停在算「伞」的概率之前，单独把「帆」的分数降一点。只要「伞」的损失跟着变了，就找到了那条最容易漏算的梯度路径。

## 延伸阅读

如果想从损失的定义往回推，可以连着看五道口纳什的两期旧视频。[从最大似然到交叉熵](https://www.bilibili.com/video/BV1JK4y187WD/)讲目标函数的来由，[PyTorch 里的 CrossEntropyLoss](https://www.bilibili.com/video/BV1NY4y1E76o/)则把它拆成 LogSoftmax 和 NLLLoss。「帆」参与了前者的归一化，后者只取「伞」那一项。

---

[← Back to Articles](./)

<script setup>
import EmbeddingGradientLab from '../.vitepress/theme/components/EmbeddingGradientLab.vue'
</script>
