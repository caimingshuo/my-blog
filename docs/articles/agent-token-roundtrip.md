# 同一个站号 1234，两条不同的 Agent 采样路径

*Published: December 27, 2026*

假设我问一个能查共享单车的助手，「1234 号站还有几辆车？」模型调了查询工具，参数是 `{"id":1234}`。工具没报错，返回 7 辆，助手也答对了。

我想拿这次交互做强化学习。生成时保存了一份工具参数，训练时又从对话记录里读了一份。两份 JSON 逐字节相同，每份都是 6 个 token，模型给出的 6 个对数概率也都能填进表里。

**这三项检查全过了，我还是有可能把其中两步的概率安到别的动作上。**

五道口纳什把[分词器的编解码和 Agent Loop 的 token in, token out](https://www.bilibili.com/video/BV1b2pDzYEY2/)放在了同一期的题目里。我从这个问题出发，找了一个只用四位数字就能复现的例子。下面的 ID 来自公开词表，采样顺序是为说明问题手工选的，没有运行大模型。

## 六个位置里藏着两条路

之前的 [BPE 分词器训练](https://www.bilibili.com/video/BV1Sk4y1P7LK/)关心哪些片段能进词表。这里换个方向，先把模型输出的工具参数解码成文字，再把文字交回给**同一个分词器**。这里用 `tiktoken==0.12.0` 的 `cl100k_base`，不加聊天模板。初次运行需要联网读取词表。

```python
import tiktoken

enc = tiktoken.get_encoding("cl100k_base")
sampled = [5018, 307, 794, 717, 1958, 92]
text = enc.decode(sampled)
replayed = enc.encode(text)

print(text)                         # {"id":1234}
print(replayed)                     # [5018, 307, 794, 4513, 19, 92]
assert enc.decode_bytes(sampled) == enc.decode_bytes(replayed)
assert len(sampled) == len(replayed)
print([i for i, (a, b) in enumerate(zip(sampled, replayed)) if a != b])
# [3, 4]
```

把 ID 翻译回各自代表的片段，差异一眼就能看出来。

| 从 0 开始的位置 | 0 | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| 模型采样 | `{"` | `id` | `":` | **12** | **34** | `}` |
| 重新编码 | `{"` | `id` | `":` | **123** | **4** | `}` |

我原来会把分词器想成一本双向字典。查出 ID 717 代表 `12`，再拿 `12` 去查，的确能得到 717。问题出在下一步。把 `12` 和 `34` 拼成 `1234` 之后，刚才那个边界已经没了。分词器凭什么知道该从中间切开？

打开 [cl100k_base 的预切分规则](https://github.com/openai/tiktoken/blob/0.12.0/tiktoken_ext/openai_public.py#L75-L92)，数字这一项写成 `\p{N}{1,3}+`。读到这一串数字时，它先从左边取足三位，再处理剩下的一位。恰好 `123` 和 `4` 各自都在词表里，最后得到 4513 和 19。

生成时的方向正好相反。普通自回归采样每一步从词表里选一个 ID。只要采样规则允许，模型选完 717 之后可以继续选 1958。生成端没有义务回头检查，确认这两个片段拼起来还能按原样切开。

下面换几种边界试试。两行里相同的数字上下对齐，色块之间的缝隙是 token 边界。选 `123 | 4`，再换到 `1 | 234`，看看日志里只记文字和长度会漏掉什么。

<AgentTokenRoundtrip />

把编码记为 $E$，解码记为 $D$。对这里的普通数字文本 $s$，有 $D(E(s))=s$。可我们想保住的是一串采样出来的 ID $a$。上面的实验已经给了 $E(D(a))\ne a$ 的反例。**文字可以完整还原，生成文字时做过的选择却不一定能还原。**

## 多出来的那一位「3」会改掉哪个概率

在[之前写的 PPO 和 GRPO](./dpo-grpo-and-preference-optimization.md)里，概率比的分子分母都写着同一组动作和历史。把第 $t$ 步生成前的全部 ID 记为 $h_t$，选中的 ID 记为 $a_t$，就有

$$
r_t=\frac{\pi_\theta(a_t\mid h_t)}
               {\pi_{\rm old}(a_t\mid h_t)}.
$$

现在把前三个 token 固定住，算生成站号的第一步。假设旧策略选中 `12` 的概率是 0.20，新策略给 `12` 的概率是 0.22，给 `123` 的概率是 0.05。这里用的是假设值，先不考虑温度和采样截断。

若把采样时记录的旧概率和重新编码后的新概率按列相除，本来应该得到 $0.22/0.20=1.10$，现在却得到 $0.05/0.20=0.25$。从这个值看，模型仿佛大幅降低了某个动作的概率。实际上两个数分别在问「下一步出 123 吗」和「下一步出 12 吗」。

第二步更麻烦。采样时模型已经读过 `12`，训练时模型已经读过 `123`。此时连条件 $h_t$ 都变了。最后一格倒是都写着右花括号，可它前面的 ID 序列仍然不同，给右花括号打的分也可能不同。

如果训练端把新旧概率都重算一遍呢？两边可以重新对齐，甚至在权重相同时得到一整排的 1。可这只说明两次计算在给**同一条重建路径**打分。工具执行成功的那次采样究竟走了哪条路，仍然得靠原记录回答。这是我不愿意单凭概率比接近 1 就认定数据没问题的原因。

## 工具需要读文字，训练需要留住 ID

在 [verl v0.5 的接口变更记录](https://github.com/verl-project/verl/discussions/2744)里，维护者建议迁移到以 token 为输入和输出的 Agent Loop。我去看了 [verl v0.6.1 的 ToolAgentLoop](https://github.com/verl-project/verl/blob/v0.6.1/verl/experimental/agent_loop/tool_agent_loop.py#L212-L250)。生成接口拿到的是当前的 `prompt_ids`，返回的 `output.token_ids` 直接追加到历史。随后工具解析器再从本轮 ID 中提取调用信息。同一份模型输出可以有两种用途。

| 去向 | 应该留下什么 | 允许做什么 |
| --- | --- | --- |
| 发给单车查询工具 | 解析出的站号 | 解析 JSON、验证参数、执行查询 |
| 交回下一轮和训练端 | 原始 ID 与对应的采样记录 | 按实际生成顺序追加，保留每轮边界 |

工具回来的「余车 7 辆」是新信息，当然得编码。[同一文件里追加工具结果的分支](https://github.com/verl-project/verl/blob/v0.6.1/verl/experimental/agent_loop/tool_agent_loop.py#L354-L377)会把新片段连同下一轮需要的模板标记追加到已有 ID 后面，并给这段位置填上 0。换成自己的聊天模板时，还得检查新片段有没有重复带入系统提示或漏掉角色标记，不能把一个模板的切片长度直接借给另一个。

还有个方向相反的坑。为了保住边界，能不能先把每个 token 单独解码，再把文字拼起来？试试「伞」这个字。

```python
ids = enc.encode("伞")
print(ids)                                                # [17885, 252]
print([enc.decode_single_token_bytes(i).hex() for i in ids])
# ['e4bc', '9e']
print("".join(enc.decode([i]) for i in ids))              # ��
print(enc.decode(ids))                                    # 伞
```

一个汉字的三个 UTF-8 字节被切到了两个 token 里。单独解码时，两边都缺字节，[默认解码器](https://github.com/openai/tiktoken/blob/0.12.0/tiktoken/core.py#L272-L292)会把不完整的字节序列换成替代字符。做流式显示时，得给尚未凑齐的字节留个缓冲区。

## 真要排查时，我会先找第一处分叉

对一条没有主动裁剪历史的样本，先拿出推理端实际收到的前缀、实际发出的 ID，再从训练批次中去掉填充，按轮次切出对应片段。直接逐项对 ID，长度不同时也保留第一处差异。

```python
from itertools import zip_longest

def first_diff(left, right):
    for i, (a, b) in enumerate(zip_longest(left, right)):
        if a != b:
            return i, a, b
    return None

print(first_diff(sampled, replayed))  # (3, 717, 4513)
```

如果第一处分叉在工具参数里，我会查有没有把 JSON 解析后又序列化、把历史整段重新编码。如果在两轮交界，就看模板和停止符。如果两边的 ID 已经逐位相同，就该检查每个位置究竟是谁写的了。

还是那个共享单车助手。工具返回「7」，模型也回答「7」，两者连 ID 都可以一样。[训练时，到底该给哪个「7」算损失？](./agent-rollout-loss-mask.md)

---

[← Back to Articles](./)

<script setup>
import AgentTokenRoundtrip from '../.vitepress/theme/components/AgentTokenRoundtrip.vue'
</script>
