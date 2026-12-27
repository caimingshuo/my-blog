# 工具说了一个「7」，模型又说了一遍，哪一个算进 loss？

*Published: December 27, 2026*

沿用[分词实验里那条查共享单车的请求](./agent-token-roundtrip.md)。用户想知道 1234 号站还有几辆车，模型发起查询，工具返回「余 7」，模型接着答「剩 7 辆」。

假如我训练这个助手，我当然希望它学会先查站号，再照着工具结果回答。那工具写下的第一个「7」，应该把它的损失遮掉吗？

应该。可要是顺手把**这个位置输出的整行 logits** 也遮掉，第二轮回答的第一个字就没人教了。更让我警惕的是，这样漏掉几个目标，日志里的平均损失有时一点也不变。甚至每格都选对了，把同一批数据拆给两张卡，参数照样可能往相反的方向走。

这个问题来自五道口纳什的 [Agentic RL 第 13 期，verl AgentLoop 的多轮推理与 Ray Trainer](https://www.bilibili.com/video/BV1MizSBJEbi/)。我把 [verl v0.6.1 的工具调用流程](https://github.com/verl-project/verl/blob/v0.6.1/verl/experimental/agent_loop/tool_agent_loop.py#L142-L178)压成了一条十个位置的序列。沿着一条记录往下读，三个容易混淆的量会逐渐分开。谁写了这个 token，谁能读到它，哪一行负责预测它。

## 同一条轨迹里有两段模型输出

强化学习里常说的 rollout，可以先理解成让模型真的和环境交互一次，把经过的步骤记下来。这里把用户的问题简写成「问 车」，工具调用简写成「查 站」，其中「站」代表完整的 1234 号站参数。每一格当作一个 token，省略角色标记和结束符。这是一张手工画的示意表，实际分词长度会长得多。

| 位置，从 0 开始 | 写入者 | 内容 | `attention_mask` | `response_mask` |
| --- | --- | --- | --- | --- |
| 0、1 | 用户提示 | 问 车 | 1 1 | 不在响应段 |
| 2、3 | 模型第一轮 | 查 站 | 1 1 | 1 1 |
| 4、5 | 工具 | 余 7 | 1 1 | 0 0 |
| 6、7、8 | 模型第二轮 | 剩 7 辆 | 1 1 1 | 1 1 1 |
| 9 | 填充 | ∅ | 0 | 0 |

留意这张表里有三种长度。整条输入右侧补齐后有 10 格，去掉开头的提示还剩 8 格，其中真正由模型采样的只有 5 格。[Agent Loop 的接口文档](https://verl.readthedocs.io/en/latest/advance/agent_loop.html)把工具返回也存进了 `response_ids`。只看 `response` 这个名字，很容易以为里面每个字都该算进策略损失。

为什么还要保留工具的两个格子？试想工具返回的是「余 0」。如果从训练输入中删掉整段工具结果，那两条样本在预测「剩」之前就拥有完全相同的上下文。一个要答 7，另一个要答 0，模型手上已经没有区分它们的依据。

这里的 `attention_mask` 是按位置标出的有效位，1 表示真实输入，0 表示填充。具体某个位置能读哪些格子，还要叠加模型的因果约束。位置 7 可以读到位置 5 的「7」，位置 5 读不到未来的回答。`response_mask` 则决定响应里的哪些**目标**算进策略损失。工具结果能作为证据，同时免于被当作模型做出的决定。

## 给第一个「7」打分的是哪一行

自回归模型每读完一格，就给下一格可能出现的所有 token 打分，这一排分数叫 logits。记第 $i$ 行为 $z_i$，第 $i$ 个输入 token 为 $x_i$。忽略温度变换，第 $i$ 个目标的负对数概率是

$$
\ell_i=-\log \operatorname{softmax}(z_{i-1})_{x_i}.
$$

我把最容易错的三次预测单独抄出来。下面的行号和位置都从 0 数起。

| 读到哪里 | 用哪一行打分 | 接下来实际出现了什么 | 作为目标计入吗 |
| --- | --- | --- | --- |
| 工具的「余」 | $z_4$ | 位置 5，工具写的「7」 | 否 |
| 工具的「7」 | $z_5$ | 位置 6，模型写的「剩」 | 是 |
| 模型的「剩」 | $z_6$ | 位置 7，模型写的「7」 | 是 |

**遮掉目标 5 的损失，对应的是舍弃第 4 行对「7」的打分。第 5 行仍然负责预测「剩」。** 这一格的偏移，跟[上次在 vLLM 里看到的「先采样，后计算 KV」](./vllm-ascend-first-request-kv-cache.md)来自同一个事实。模型在当前行的末尾做出下一步决定。

## 只看平均损失，能发现第一轮漏了吗

先用容易手算的负对数概率做实验。为了单独观察掩码，暂时不给动作乘优势，也不做 PPO 裁剪。下面的数值都是假设值，以自然对数计算。

| 目标 | 查 | 站 | 余 | 7（工具） | 剩 | 7（模型） | 辆 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 负对数概率 | 1 | 3 | 4 | 5 | 2 | 1 | 3 |

先点两个「7」，再点它们中间的「剩」，注意看负责预测的行号。然后把上面的选项切到「只算最后一轮」。下面的三条短线表示各段在平均值里占的权重，注意它们和平均值有没有一起变。

<AgentRolloutLossMask />

正确取两轮模型输出时，平均值是 $(1+3+2+1+3)/5=2$。如果只保留最后一轮，结果是 $(2+1+3)/3=2$。两个 2 完全一样，「查」和「站」却已经从目标中消失。假如任务的难点是选对工具和参数，碰巧漏掉的恰恰可能是最值得学的两步。

再换到「连工具也算」。这时损失变成 $19/7$。模型额外承担了根据站号预测实时库存的任务。对需要外部查询才能知道答案的问题，这种训练目标和我们期望的行为已经不同。

这组算例只演示如何挑选和平均各位置的数值。真正计算 [PPO 的策略损失](https://github.com/verl-project/verl/blob/v0.6.1/verl/trainer/ppo/core_algos.py#L937-L969)时，每格会换成由新旧策略概率比、[优势](./rloo-grpo-baseline.md)和裁剪等决定的项。选用 [token-mean](https://github.com/verl-project/verl/blob/v0.6.1/verl/trainer/ppo/core_algos.py#L772-L798) 聚合时，仍然要把有效位置挑对。

## 从 Agent Loop 跟到训练代码

我会在这条链上停四次。

**第一处，生成和工具返回分别写入。** [模型生成分支](https://github.com/verl-project/verl/blob/v0.6.1/verl/experimental/agent_loop/tool_agent_loop.py#L218-L231)每追加一批采样 ID，就给 `response_mask` 追加同样长度的 1。[工具返回分支](https://github.com/verl-project/verl/blob/v0.6.1/verl/experimental/agent_loop/tool_agent_loop.py#L354-L377)则追加 0。模板自动补出的下一轮开头也可能在这段里。判断一格归谁，得看它实际怎样进入序列。

**第二处，拼成 batch。** [AgentLoopWorker](https://github.com/verl-project/verl/blob/v0.6.1/verl/experimental/agent_loop/agent_loop.py#L398-L456)分别处理提示和响应的填充，把两边的有效位拼成 `attention_mask`。响应段的有效位再和原来的 `response_mask` 逐项相乘，填充格就不会被计入。

**第三处，训练器合并结果。** [RayPPOTrainer](https://github.com/verl-project/verl/blob/v0.6.1/verl/trainer/ppo/ray_trainer.py#L1075-L1080)在合并批次后检查有没有 `response_mask`。如果自定义的多轮采样流程漏传了它，这个版本会[截取注意力有效位的尾部](https://github.com/verl-project/verl/blob/v0.6.1/verl/trainer/ppo/ray_trainer.py#L163-L178)作为后备。对表里的样本，后备值恰好就是实验中的「连工具也算」。程序能继续跑，形状也对，甚至没有哪一行出现异常值。

**第四处，取出每个目标对应的分数。** 在 [DataParallelPPOActor 的普通 logits 路径](https://github.com/verl-project/verl/blob/v0.6.1/verl/workers/actor/dp_actor.py#L269-L274)里，响应段宽度 $R=8$，取分数的切片是 `-R-1:-1`。放到这条长 10 的序列里，取到的是第 1 至 8 行，正好预测第 2 至 9 格。到这里偏移已经处理完，别再把 `response_mask` 挪一格。

## 跑一次反向传播，查哪些行真的收到了梯度

不需要加载模型。直接造一张 10 行的词表打分表，让工具和模型写出的两个「7」共享同一个词表编号。这里的 logits 全部初始化为零，专门检查位置，数值和上面的实验独立。

```python
import torch
import torch.nn.functional as F

# 问 车 查 站 余 7 剩 7 辆 ∅
ids = torch.tensor([1, 2, 3, 4, 5, 7, 6, 7, 8, 0])
mask = torch.tensor([1, 1, 0, 0, 1, 1, 1, 0], dtype=torch.bool)
R = len(mask)
logits = torch.zeros(len(ids), 9, requires_grad=True)
losses = F.cross_entropy(logits[-R-1:-1], ids[-R:], reduction="none")
losses[mask].mean().backward()

rows = logits.grad.abs().sum(dim=-1).nonzero().flatten().tolist()
print(rows)   # [1, 2, 5, 6, 7]
assert [i + 1 for i in rows] == [2, 3, 6, 7, 8]
```

第 4 行的梯度为零，第 5 行有梯度。这里查的是**直接对输出 logits 求导**。换成完整 Transformer，就算某一行 logits 没有直接的监督，后文照样可能通过注意力读到这个位置的隐藏状态，梯度也可以沿着这条路径回去。

### 沿着注意力，把第二个「7」的梯度送回去

只挑出模型写下的第二个「7」，用位置 6 的「剩」预测它。再把词表缩成「7」和另一个选项，另一个选项的 logit 固定为 0。假设这一行注意力按权重 $a$ 读工具给的 $V_5=1$，按 $1-a$ 读其余位置合成的值 $-1$。令输出直接作为「7」的 logit，固定注意力权重求偏导。

$$
u=aV_5-(1-a),\quad p=\sigma(u),\quad
\frac{\partial \ell_7}{\partial V_5}
=\frac{\partial(-\log p)}{\partial u}\frac{\partial u}{\partial V_5}
=(p-1)a.
$$

<ToolValueLab />

取 $a=0.5$，分差为 0，导数是 $-0.25$。工具写下的「7」仍然免于被预测，读它的那条路径却给出了明确的更新方向。这里求的是连续的 Value 向量的偏导，梯度不会穿过离散的 token ID 回到外部数据库。完整模型还会有经由 Q、K、残差等路径的贡献。

## 掩码一格没错，为什么参数往反方向走了

刚才那段代码在一条轨迹上做 `.mean()`。把它搬到两条轨迹上，我发现自己还得做个选择。两个用户各问一次问题，一个只让模型回一个数字，另一个需要先查站号再回答。后者写了五个 token，它应该有前者五倍的分量吗？

设第 $b$ 条轨迹第 $t$ 步的掩码是 $m_{bt}$，有效位置数 $n_b=\sum_t m_{bt}$，损失总和 $S_b=\sum_t m_{bt}\ell_{bt}$。先把完全没有模型动作的轨迹放到一边，剩下 $B$ 条。[verl 的 `agg_loss`](https://github.com/verl-project/verl/blob/v0.6.1/verl/trainer/ppo/core_algos.py#L787-L797)里能找到这两种算法。式子里略去保护分母的小量。

$$
\begin{aligned}
L_{\rm token}
 &=\frac{\sum_b S_b}{\sum_b n_b}
 =\sum_b\frac{n_b}{\sum_j n_j}\frac{S_b}{n_b},\\
L_{\rm seq}
 &=\frac{1}{B}\sum_b\frac{S_b}{n_b}.
\end{aligned}
$$

第一行的 `token-mean` 让每个有效位置等权。第二行的 `seq-mean-token-mean` 先在每条轨迹里平均，再让每条轨迹等权。加一百个被遮掉的工具 token，两行的分母都不变。多写四个有效的模型 token，第一行就会重新分配两条轨迹的权重。

我想看看这个差别会不会只相当于把学习率调大一点。为此造一个极小的二分类模型，两条轨迹共用同一个参数 $\theta$，每个位置都把类别 1 当成正确答案。把正确类别相对另一类的打分差写成 $u$，这个位置的交叉熵就是

$$
\ell(u)=\log(1+e^{-u}),\qquad
\frac{\mathrm d\ell}{\mathrm d\theta}
=(\sigma(u)-1)\frac{\mathrm du}{\mathrm d\theta}.
$$

不同上下文对同一参数的响应可以不同。让轨迹 A 唯一一格的 $u=-2\theta$，轨迹 B 每一格的 $u=0.8\theta$。系数是刻意选的，方便看到两条轨迹对同一参数的拉扯。

先把 $\theta$ 留在 0。图里每格的宽度表示它分到的权重。把 B 从两格拨到三格，观察哪条曲线在竖线处翻转了斜率。然后选「反向更新」，沿着两条曲线各自往下走一步。

<AgentLossWeightLab />

在 $\theta=0$ 时，所有正确类别的概率都是一半，损失都是 $\log 2\approx0.6931$。无论权重怎么调，两份日志都会打印出这个数。可对 A 求导得到 $(-0.5)(-2)=1$，对 B 的每格求导得到 $(-0.5)(0.8)=-0.4$。B 有 $n$ 格时，

$$
L'_{\rm token}(0)=\frac{1-0.4n}{1+n},\qquad
L'_{\rm seq}(0)=\frac{1-0.4}{2}=0.3.
$$

分界点正好是 $n=2.5$。用五格的查车轨迹，左边得到 $-1/6$，右边得到 $+0.3$。做一步学习率为 0.1 的普通梯度下降，前者会把 $\theta$ 从 0 推到约 $+0.0167$，后者会推到 $-0.03$。**连方向都反了，调一个正的学习率救不回来。**

有没有办法认出值得担心的批次？令 $d_b$ 表示每条轨迹的平均损失沿某个参数方向的导数，$\bar n$ 是每条轨迹的平均有效长度。在固定样本和掩码的前提下，把上面两行分别求导、相减，会冒出一个很熟悉的量。

$$
L'_{\rm token}-L'_{\rm seq}
=\frac{\frac1B\sum_b(n_b-\bar n)(d_b-\bar d)}
       {\bar n}.
$$

分子是这批数据里长度与平均梯度的协方差，按 $B$ 作分母。查车例子里，长度越长，平均导数越负，按 token 算的结果就往负侧偏。两条轨迹等长时偏差消失。即使长度相差很大，只要两个平均导数相同，偏差也会消失。单看长度直方图，还少了另一半信息。

## 把这两条样本拆给两张卡

更隐蔽的情况是，我明明选了 `token-mean`，单卡测试也过了，分到两张卡又变了。假设一张卡只拿 A，另一张只拿 B。各自先除以本地的有效格数，再让 [PyTorch DDP 按默认方式平均梯度](https://docs.pytorch.org/docs/main/notes/ddp.html)。现在两张卡的权重各是一半，恰好复现了按轨迹平均的结果。每张卡上有多条轨迹时，这种做法通常只保证每张卡等权。

下面用一个进程把两边的运算展开，直接让 PyTorch 算导数。`pad` 模拟 B 里混着的工具位置，给它的打分故意设得很极端，好让掩码错误尽快暴露。

```python
import torch
import torch.nn.functional as F

theta = torch.tensor(0., dtype=torch.float64, requires_grad=True)
a = F.softplus(2 * theta).reshape(1)
pad = (100 * theta + 30).repeat(2)
b = torch.cat([F.softplus(-0.8 * theta).repeat(5), pad])
valid = torch.tensor([True] * 5 + [False] * 2)
local = [a, b[valid]]
N = sum(x.numel() for x in local)
W = len(local)

# 梯度的均值等于均值的梯度，用一个计算图模拟两张卡
tests = {
    "single": torch.cat(local).mean(),
    "local_mean": sum(x.mean() for x in local) / W,
    "rescaled": sum(W * x.sum() / N for x in local) / W,
}
for name, loss in tests.items():
    g, = torch.autograd.grad(loss, theta, retain_graph=True)
    print(f"{name:>10}  {loss.item():.6f}  {g.item():+.6f}")

#     single  0.693147  -0.166667
# local_mean  0.693147  +0.300000
#   rescaled  0.693147  -0.166667
```

最后一行的系数是从目标倒推出来的。设并行进程数为 $W$，本次更新全局共有 $N$ 个有效目标，进程 $j$ 上的损失总和是 $S_j$。如果框架最后会统一除以 $W$，每个进程就用 $W S_j/N$ 做反向传播。这时平均完恰好是全局总和除以 $N$ 的梯度。

这里假设所有进程都参与同一次归约，框架没有再做别的缩放。用了梯度累积，$N$ 就要覆盖本次更新的全部微批次，已经由训练库完成的归一化也要算进去。某张卡没有有效目标而全局还有时，让它保留计算图、贡献零和，照常参加同步。全局都为空时，各进程一起跳过该步，别让一次没有监督的更新继续改动优化器状态。

<ShardMeanLab />

把 A、B 各复制一次，两条 A 的梯度和是 $+2$，两条 B 共 $-4$。选「三条与一条」，第一张卡拿 A、A、B，梯度和恰好是 0。第二张卡只有 B。各自平均再同步，会得到 $(0-0.4)/2=-0.2$。这次符号对了，大小仍然错了。图中只改了整条轨迹的归属，没把同一段对话截开。

我喜欢拿这个算例做分批测试。固定同一批样本，关掉随机失活，分别跑一次整批、按条拆批、补上更多右侧填充。选定的聚合规则不变时，比较同一个参数的梯度，在浮点容差内应该对得上。只比较三次打印的 loss，表里最要紧的那一列就漏掉了。

所以再遇到多轮工具调用，我会看两份日志。第一份围着工具结果前后各取两格，每行放上「谁写的、目标 ID、预测行号、是否计入」。第二份按进程打印损失总和、有效目标数和最终用的分母。第一份能区分两个「7」，第二份能告诉我，模型写的那个「7」究竟占了这次更新的多少分量。

---

[← Back to Articles](./)

<script setup>
import AgentRolloutLossMask from '../.vitepress/theme/components/AgentRolloutLossMask.vue'
import AgentLossWeightLab from '../.vitepress/theme/components/AgentLossWeightLab.vue'
import ToolValueLab from '../.vitepress/theme/components/ToolValueLab.vue'
import ShardMeanLab from '../.vitepress/theme/components/ShardMeanLab.vue'
</script>
