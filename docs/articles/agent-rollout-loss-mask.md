# 工具说了一个「7」，模型又说了一遍，哪一个算进 loss？

*Published: December 27, 2026*

沿用[分词实验里那条查共享单车的请求](./agent-token-roundtrip.md)。用户想知道 1234 号站还有几辆车，模型发起查询，工具返回「余 7」，模型接着答「剩 7 辆」。

假如我训练这个助手，我当然希望它学会先查站号，再照着工具结果回答。那工具写下的第一个「7」，应该把它的损失遮掉吗？

应该。可要是顺手把**这个位置输出的整行 logits** 也遮掉，第二轮回答的第一个字就没人教了。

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

先点两个「7」，再点它们中间的「剩」，注意看负责预测的行号。然后把上面的选项切到「只算最后一轮」。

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

所以再遇到多轮工具调用，我最想看的日志很简单。把工具结果前后各两格打印出来，每行放上「谁写的、目标 ID、预测行号、是否计入」。两个「7」在文本里长得一模一样，在这四列里却没有任何歧义。

---

[← Back to Articles](./)

<script setup>
import AgentRolloutLossMask from '../.vitepress/theme/components/AgentRolloutLossMask.vue'
</script>
