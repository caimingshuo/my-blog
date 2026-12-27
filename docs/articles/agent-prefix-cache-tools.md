# 给 Agent 加一个工具，9,216 个缓存 token 去了哪里？

*Published: December 27, 2026*

我想给一个查实验日志的 Agent 加个小功能。

第一轮问「昨天哪组实验最慢」，它查到 17 号实验慢了 20%。第二轮接着问「那段时间 GPU 在忙吗」，这回要用到一个新工具 `read_gpu_trace`。最顺手的写法，是先查一遍有哪些工具可用，把新发现的函数定义放到 `tools` 末尾，再带上刚才那段对话发给模型。

问题来了。**追加在工具列表的末尾，落在整个输入的什么位置？**

五道口纳什的 [AI Native 02](https://www.bilibili.com/video/BV1KkyAz7E7Q/) 把上下文顺序和工具延迟加载放在一起讲。沿着这个问题，我翻了 Claude Messages API 对缓存和 Tool Search 的公开约定。下面拿两次请求做个对照。例子是我自己构造的，可以直接复算，不涉及某个客户端的内部实现。

## 先画出服务器要匹配的前缀

按 [Claude 的缓存规则](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)，先放直接载入的工具定义，再放顶层系统提示，最后放对话。这个顺序是理解缓存依赖关系用的，交换 JSON 对象里三个键的书写顺序解决不了问题。

我给第一轮提交的内容标了三段。为方便手算，把每段的格式开销也算进下表的假设长度。旧对话 C 包含了此前的背景和「哪组实验最慢」这个问题。

| 段 | 内容 | 本段 token | 到这里累计 |
| --- | --- | ---: | ---: |
| A | 现有的工具定义和搜索入口 | 5,120 | 5,120 |
| B | 系统提示与分析规则 | 1,024 | 6,144 |
| C | 项目背景和旧消息 | 3,072 | 9,216 |

第一轮在 A 和 C 的末尾各设一个显式缓存断点，假定两处都已成功写入。于是服务端有两份可供匹配的前缀，短的只有 A，长的是 A、B、C 连在一起。

第二轮把刚收到的回答和新的追问接在后面，算作 D，共 256 个 token。先假设两次调用模型相同、缓存未过期、没有其他设置变化，也没有自动增加的新断点。为单独观察缓存，这里用了不含思考块的对话。在保留思考块的模型上，修改先前的工具定义后再原样传回思考块，还可能直接触发请求错误。

第二轮仍然在 A 和 C 末尾放断点，只把 D 留在外面。如果只追加 D，最长能读回 9,216 个 token。如果把当前时间写进 B 的开头，即使 C 逐字不动，最长也只能读回 5,120 个。假如把新工具放进直接载入的工具表，第一段本身就改了，两份前缀都对不上。

为什么相同的旧消息 C 不能单独拿回来用？拿[自回归模型里的 KV](./vllm-ascend-first-request-kv-cache.md) 做个直观解释。一个位置在前一层可以读到更早的工具说明，下一层再从这个位置的隐藏状态算出 K、V。前面的说明一改，后面同一句话对应的向量就有可能跟着改。只比字符串相似度没法保证计算结果可复用。

<CausalPrefixLab />

选「改 B」，先沿着 C 这一列往下读。第一层输入的 $x_C$ 没动，由它单独投影得到的 $K_C,V_C$ 也没动。但注意力输出里有一项 $\alpha_{CB}V_B$。换掉 B，既可能改掉 $V_B$，也可能通过 softmax 的分母改变这一行的所有权重。第二层再投影时，C 就不一定相同了。

这也解释了为什么图里写的是「可变」。注意力权重很小、投影恰好抵消，都可能使数值变化微乎其微。这里画的是计算依赖，底部的 token 数另按前面约定的断点算。实际追加一整段工具定义时，后面的绝对位置也可能改变。

## 把同一个工具挪到对话后面

保持 C 末尾的断点，试着在「改工具表」和「按需发现」之间来回切。两组实验都给新工具相关内容留了 512 个 token。总输入一样，能读回的旧内容差了整整 9,216 个 token。

<AgentPrefixLab />

还有个容易漏掉的反例。选「改系统时间」，再取消「第一轮也在工具末尾写入」。虽然 A 丝毫没动，命中量仍然从 5,120 掉到零。**内容相同只解决了匹配问题，前一次还得真的在这里存过。**

**写入时**，在 C 末尾放一个断点，存下一条截止到 C 的前缀。**读取时**，从本次断点开始，服务端还会试着往前找，最多检查 20 个位置，起点也占一个。回查可以找到前一次留下的记录，不能倒回去替上一次请求补写 A。

## 工具还在请求里，模型什么时候看见它

上面的「按需发现」有一个前提。第一次请求时就已经把 `read_gpu_trace` 注册成延迟加载工具，另有一个常驻的搜索入口。这样第二轮才可以不动顶层前缀。用 [Tool Search 文档](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool)里的方式表示，工具数组中的两个相关条目大致如下。

```json
[
  {
    "type": "tool_search_tool_regex_20251119",
    "name": "tool_search_tool_regex"
  },
  {
    "name": "read_gpu_trace",
    "description": "按实验编号读取 GPU 时间线，返回各阶段耗时与空闲区间。",
    "input_schema": {
      "type": "object",
      "properties": { "run_id": { "type": "integer" } },
      "required": ["run_id"]
    },
    "defer_loading": true
  }
]
```

这里省去了其他常驻工具和缓存配置。自己在 `tools` 里声明这类客户端工具时，每次请求仍要把完整定义发给 API。服务端需要这些信息才能检索。延迟的是工具定义进入模型上下文的时点，所以拿网络请求的字节数来量这个优化，很可能看不到变化。

问到 GPU 时，模型可以先调用搜索工具。搜到相关项后，服务端在对话里追加 `tool_reference`，把它展开成完整定义供后续推理使用。模型这才有足够的信息填入 `run_id=17`。发现工具和执行工具是分开的，真正读取时间线仍要由客户端完成。

这也解释了图中「按需发现」的 512 个 token 放在哪儿。它代表搜索及展开带来的新增上下文，长度是为对照而选的。这里刻意省略了工具调用的中间步骤。按[服务端工具的缓存规则](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-use-with-prompt-caching)，请求已启用缓存时，API 会在下一次推理之前给服务端工具的结果补一个 5 分钟的缓存断点。图里只比较原有断点能保留多少旧前缀，断点外的 768 个 token 在真实请求里可能有一部分被计入缓存写入。整轮账单得看实际的 usage。

## 把实验号从 17 改到 71，为什么整段前缀还能一样

前面把工具放到历史消息里，默认有件事成立。写进消息的工具调用，最终真的出现在了模型的输入里。要是这一步出错，会看到一个很有迷惑性的现象。业务参数变了，前缀却分毫不差。

五道口纳什有一期讲 [DeepSeek-V3 的工具调用和聊天模板](https://www.bilibili.com/video/BV1dsdWYuEXw/)。他的[配套 notebook](https://github.com/chunhuizhang/llm_rl/blob/6a81b2d5b712aa0ef6fff1b19c4853d1dba0f15c/tutorials/tokenizer/v3.ipynb)拿一条巴黎天气查询，分别打印了两个版本的模板和渲染结果。我把天气换成上面的实验日志，把两次的助手正文也固定成一样，免得把模板和输入的差别混在一起。

这一小段改在本地做。用的是 [DeepSeek-V3](https://huggingface.co/deepseek-ai/DeepSeek-V3/blob/e815299b0bcbac849fa540c768ef21845365c9eb/tokenizer_config.json) 和 [V3-0324](https://huggingface.co/deepseek-ai/DeepSeek-V3-0324/blob/e9b33add76883f293d6bf61f6bd89b497e80e335/tokenizer_config.json) 两份公开模板，能直接看到最终的 ID。上一节的 Claude 缓存规则先放在一边。这里既不推测 Claude 内部用什么模板，也不把相同的 ID 数直接换算成计费命中量。

用户只说「查看耗时。」。实验编号只出现一次，在助手调用 `read_log` 的参数里。我让两个实验恰好都返回「慢了20%」，后面的答复也固定。这样，丢了参数就再也找不到别的线索恢复实验号。

<ToolTemplateLab />

默认的助手正文是空字符串 `""`。旧模板要等 `content is none` 才进入工具调用分支。空字符串进了普通回复分支，后面的工具返回还在，调用的名字和参数却一起消失了。于是从 17 换成 71，整段 27 个 ID 都没变。把正文切成 `None`，这次旧模板输出 44 个 ID，改编号终于能被看见。

0324 的这段判断先检查有没有定义 `tool_calls`、值是否为 `None`。同一条带调用的记录，正文为空字符串也能保留参数。两条序列都是 46 个 token，前 25 个相同，第 26 个从 1002 换成 5863。再点「只加空格」，解析后的实验编号还是 17，第二条序列却多了一个位置。

我在做这种对照时，会先断言函数名和参数还在，再找共同前缀。这里的输入是手工构造的，函数名与参数都只可能出现一次，因此可以直接查子串。

```python
from prefix_template_probe import REVISIONS, load_renderer

model = "DeepSeek-V3-0324"
render = load_renderer(model, REVISIONS[model])
text, a = render("", '{"run_id":17}')
other, b = render("", '{"run_id":71}')
assert "read_log" in text and '"run_id":17' in text
assert "read_log" in other and '"run_id":71' in other
k = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y),
         min(len(a), len(b)))
print(len(a), len(b), k)  # 0324 得到 46 46 25，旧版会先触发断言
```

<a :href="withBase('/examples/prefix_template_probe.py')" download>下载完整的 18 组对照脚本</a>。脚本只读取固定版本的模板和分词器，在本机渲染，不需要模型权重。我还用 Transformers 的 [`apply_chat_template`](https://huggingface.co/docs/transformers/chat_templating) 交叉检查了长度与第一处分叉。图里展示的是这些记录，修改的是同一版本内的输入，两个模型之间不共享缓存。

回到日志助手，两个测试都得留。换实验号时，要能区分两次调用。原样回放时，相同的输入应当保持稳定。只做第二个测试，恰好会把漏写工具调用的模板判成满分。这个失败方向和[站号 1234 的分词实验](./agent-token-roundtrip.md)正好互补。那边是不同的 ID 能拼出同一句话，这边是不同的调用竟能产生同一串 ID。

## 三个工具结果都配错了，为什么输入却逐字相同

既然已经能在模板里找到实验号，再加一次追问。「把 17、71、23 号的 GPU 空闲率放在一起，哪组最高？」助手连续发起三次 `read_gpu_trace`，用 A、B、C 标记这三次调用。假设真实结果依次是 14%、62%、35%。最先返回的却是 71 号，接着是 23 号，最后才轮到 17 号。

五道口纳什那期[函数调用和参数生成](https://www.bilibili.com/video/BV1cH4y1c7Xj/)的[数据库例子](https://github.com/chunhuizhang/llm_aigc/blob/89a15def8d7987033fdc1322d938a0202e9f1843/tutorials/agents/oai_function_call_rag.ipynb)里，有一行很容易从眼前滑过去。程序提取第一个调用的函数名和查询语句时，另外存下了 `tool_calls[0].id`。查完数据库，把这个值填进结果的 `tool_call_id`。眼下三个函数名都一样，只凭名字已经分不清了。

我把同一份完成记录写成两份日志，只让结果正文携带空闲率。第一份如实保留 B 拿到 62%、C 拿到 35%、A 拿到 14%。第二份犯个很常见的错，用 `zip` 把发起列表和完成列表按下标拉在一起。于是 A 领走 62%、B 领走 35%、C 领走 14%。**两份日志都有三个不同的 ID，每份都恰好用完了 A、B、C。**

<ParallelToolLab />

保持「BCA」和「只写空闲率」，在前两个按钮之间来回切。上面的三根连线全换了，下面的输入一个 token 都没变。打开上一节的 [0324 模板](https://huggingface.co/deepseek-ai/DeepSeek-V3-0324/blob/e9b33add76883f293d6bf61f6bd89b497e80e335/tokenizer_config.json)，找到处理 `role == 'tool'` 的那一段。它按消息顺序拼接结果正文，没把调用 ID 写进去。两份日志的正文都是 62%、35%、14%，所以**这两份日志互相比，119 个 token 全相同**。

图中绿色条另有一个固定的对照，假设三条结果按发起顺序 A、B、C 写入。刚才两份日志各自和这条基准比，都只共享前 93 个位置。点「按 ID 归位」，从保留了真实来源的完成记录出发，把 A 的结果先写回，前缀才恢复到 119。点「同时写实验号」，每份结果正文里再带上自己的 `run_id`。这组数据多用 15 个 token，换来一件具体的好处，即使模板没有保留调用 ID，也能从正文看出 62% 属于 71 号。

在程序里，我会在派发时记住任务和调用的关系，等任务完成时直接查回来。这里假设三次调用都通过参数检查且正常返回。

```python
from concurrent.futures import as_completed

ids = [call.id for call in calls]
assert len(ids) == len(set(ids))
pending = {pool.submit(execute, call): call.id for call in calls}
by_id = {pending[f]: f.result() for f in as_completed(pending)}
outputs = [by_id[key] for key in ids]
```

这和 [Ray 那六个任务](./ray-job-task-actor.md#两条时间线一直重叠-为什么只用到一个核)一样，可以把执行和交付分开。谁先算完，谁就能让出执行位置。到写对话历史时，仍然可以按发起顺序排。已经按位置贴错的 ID，事后再排序也救不回来。

<a :href="withBase('/examples/parallel_tool_probe.py')" download>下载并行结果回放脚本</a>。我用固定版本的模板和分词器跑了六种完成顺序、三种写法、两种结果格式，共 36 组。三次调用若等可能地按任意次序完成，按位置配对只有 $1/6$ 的机会全对。三项各有 $1/3$ 的机会配对正确，平均要错两项。实际耗时可能偏向某种次序，这个概率只用于演算。

以上是本地模板的行为。回到 [Claude 并行工具调用](https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use)，每次调用要用 `tool_use_id` 对应一条结果，全部结果放在紧接着的同一条用户消息里，排在文字之前。这里的 93 和 119 都不能换算成它的缓存账单。

## 前 25 个位置完全相同，为什么查 71 还会读到 17

先把 23 号收起来，回到最初那两条各有 46 个 token、只差一个实验编号的输入。要是把前 25 个位置算好，接着分别跑两段后缀，能不能直接把同一个缓存对象传两次？

五道口纳什在 [HF Transformers 中的 KV cache](https://www.bilibili.com/video/BV1VpU6YcEuS/) 的[配套实验](https://github.com/chunhuizhang/llm_inference_serving/blob/a422fbaf8a3360d304ab107fa212011ffd7e0378/tutorials/cache/use_cache_past_key_values.ipynb)里，用 GPT-2 把第一次返回的 `past_key_values` 交给下一步，再比较新旧张量的形状。沿一条对话往后走，每多存一个位置都合情合理。把下一步改成两条平行的追问，就得先弄清楚**谁在改这份历史**。

我把上面 0324 模板产生的两串 ID 原样取来，给一个随机初始化的两层 Llama 做前向。它的词表足够容纳这些编号，没有学过这些词的意思。所有输入都已给定，不让它自己采样，这样才能对齐同一个位置的分数。把公共部分记成 $P$，两段后缀记成 $S_{17}$ 和 $S_{71}$。它们各有 21 个 token，只有开头那个实验号不同。

先从头计算 $P+S_{71}$，留下最后 21 行 logits 当答案。再跑下面这几行，`forward` 的实现见下载脚本。

```python
base = prefill()                 # 已有 25 个位置
first = base
forward(A, first)                # A 是实验 17 的后缀
print(base.get_seq_length())     # 46
actual = forward(B, base)        # B 是实验 71 的后缀
print(base.get_seq_length())     # 67
```

我用的是 Transformers 4.57.6 的普通全注意力层。[DynamicLayer.update](https://github.com/huggingface/transformers/blob/v4.57.6/src/transformers/cache_utils.py#L98-L126) 把拼长后的键和值写回对象。给 `first` 起个新名字，仍和 `base` 指向同一份缓存。第二次调用接着已有 46 个位置往下算，71 号的首个 token 落在第 47 位。它能看见 17 那一整段，[相对于公共前缀的位置](./mha-reshape-stride.md#三个词都看得见-「了」怎么还读错了)也跟着变了。

<KvBranchLab />

拖到最后一个位置。两次排第一的都是 ID 51008，足以让一个只查最后一步贪心输出的测试通过。可这一行里差得最远的两个对应分数仍相差 0.06015。再退到第 5 个位置，第一名从 3351 换成 111113。21 行里共有 6 行换了第一名。

怎么确认偏差恰好来自多出来的历史？我关掉缓存，直接把 $P+S_{17}+S_{71}$ 这 67 个位置一次送进去。末尾 21 行与上面出错的增量计算逐项相同。**增量计算准确地算出了另一段对话的结果。**

两条追问要同时跑，可以在写入任一后缀之前，[为每条分支分别深复制公共前缀](https://huggingface.co/docs/transformers/v4.57.1/en/kv_cache)。复制有成本。这里每层有 4 个查询头，只有 2 个 KV 头，每头 16 维。按双精度算，一份前缀的有效张量占 $2\times 2\times 2\times 16\times 25\times 8=25{,}600$ 字节，前两个 2 分别代表 K 和 V 两类张量、两层。保留原件再做两份深复制，单是这段前缀就占 75 KiB。

如果串行执行且独占这份缓存，可以等 17 完成，再用 [`base.crop(25)`](https://github.com/huggingface/transformers/blob/v4.57.6/src/transformers/cache_utils.py#L140-L154) 截回分叉点。这个办法要求旧位置都还在，滑动窗口已经淘汰的内容无法靠裁短取回。最后试试图里的「重复送入前缀」。即使分支已经隔离，缓存里有 $P$ 时又把 $P$ 发一遍，仍会读错。

<a :href="withBase('/examples/kv_branch_probe.py')" download>下载四种分支写法和逐位置校验脚本</a>。我在 CPU 上用 PyTorch 2.11.0、双精度和固定种子 17 跑出的结果如图。不同环境下末位数值可能变化，脚本用 $10^{-10}$ 的绝对容差核对完整回放。这里能直接读写本地模型的状态。回到托管 API，能观察的则是服务返回的缓存用量。

## 一次请求能同时读缓存、写缓存吗

能。回到 Claude 那次改系统时间的请求，A 命中后，更新的 B 和跟在后面的 C 又要写入。D 位于最后一个断点之外，按普通输入计。假定时间字符串替换前后长度一样，三项加起来刚好是 9,472。

```python
usage = dict(
    cache_read_input_tokens=5120,
    cache_creation_input_tokens=1024 + 3072,
    input_tokens=256,
)
total = sum(usage.values())
assert total == 9472
print(f"{usage['cache_read_input_tokens'] / total:.1%}")  # 54.1%
```

回到前面的色块图，选「改系统时间」并勾上首轮写 A。两条百分比都用了 5,120 作分子。第一条拿旧前缀长度作分母，$5120/9216=55.6\%$，回答旧底稿保留了多少。第二条拿本轮全部输入作分母，$5120/9472=54.1\%$，回答这轮有多少来自缓存。再选「按需发现」，第一条回到 100%，第二条只有 92.3%。即使旧内容全都没丢，只要新工具带回的结果足够长，本轮的读取占比仍会下降。

这里手工挑出了 [响应 usage 里的三项](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)。实际响应还包含输出等其他统计，不能对整个对象求和。这个 54.1% 只是本次输入里来自缓存的比例。读取过的内容仍在上下文里，模型可以继续使用，也仍然占据窗口。即使前缀命中，[后续 Decode 读取历史 KV 的开销](./roofline-prefill-decode.md)也还在。

## 为什么多一个位置，整段 9,216 都要重写

我给同一批输入换一种断点放法。第一轮只在 C 末尾写过一次。第二轮不再改工具，完整保留 A、B、C，把后面的新增内容固定为 640 个 token，先只在新末端放断点。为了单独测回查，这两次都不用服务端工具、自动缓存或思考块。把旧末端记为 0，新末端在它右边 $k$ 个位置。

从新末端出发，能查的位置依次是 $k,k-1,\ldots,k-19$。当 $k=19$，第 20 次恰好回到 0。当 $k=20$，最后一次只能到 1。两个请求的旧前缀完全一样，长度也一样，命中量却能差一整段。

这里特意用了「位置」这个词。[Claude API 的回查说明](https://platform.claude.com/docs/en/build-with-claude/prompt-caching#how-automatic-prefix-checking-works)里有一个很影响排查的细节。连续一串 `tool_use` 块合算一个位置，连续一串 `tool_result` 块也合算一个位置。假设并行发起 20 次调用，紧接着一次放回 20 个结果，中间没有别的内容，单算这两串只往前走了两格。如果每次调用之间都插入新的解释文字，情况就会变化。用消息条数、工具个数或 token 总量代替位置数，都可能把原因猜错。

下面让分块和 token 数独立变化，假设 640 已含格式开销。第一步把新增位置从 19 改成 20。第二步点「C 和末端」，在本次请求里保留旧末端的显式断点。最后把间隔从 2 分钟拉到 8 分钟。看图时先找竖虚线上的旧记录，再看有没有一条回查窗口能碰到它。

<CacheLookbackLab />

这几个开关给了我一个定位办法。多标一个 C 就恢复命中，说明前缀确实能复用，应该去数回查距离。多标一个 C 仍然没用，就先检查前次写入是否存在、是否过期、C 以前有没有变化。还有一种只在并发测试里出现的失败。按[缓存的可用时机](https://platform.claude.com/docs/en/build-with-claude/prompt-caching#when-a-cache-entry-is-available)，第一次响应开始后记录才可用。一次同时发出十个相同的大请求，后九个可能全都赶在写入可读之前。可以先串行跑两次同一前缀做对照，再恢复并发。

## 读到了 9,216，为什么两次合起来还更贵

我把一个普通输入 token 的价格记为 1。取 [Claude Haiku 4.5 的表列倍率](https://platform.claude.com/docs/en/build-with-claude/prompt-caching#pricing)做纯计费算例。这个型号的最短可缓存前缀是 4,096 个 token，例子超过了门槛。5 分钟写入倍率 $w=1.25$，一小时写入 $w=2$，两种读取倍率都取 $r=0.1$。实际换模型时先查对应行，某些型号的读取费率不同。这里不计输出、搜索和其他折扣。

旧前缀 $P=9216$，新增内容 $D=640$。完全不用缓存，两次输入的开销是 $2P+D=19{,}072$。第二次命中旧前缀、也写入新增内容时，账单拆成三笔。

$$
C_{\text{hit}}=\underbrace{wP}_{\text{首写}}
+\underbrace{rP}_{\text{读旧}}
+\underbrace{wD}_{\text{写新}}.
$$

| 两次调用的策略 | 第一次输入 | 第二次输入 | 相对普通输入 |
| --- | ---: | ---: | ---: |
| 5 分钟，命中并写到末端 | 11,520 | 1,721.6 | 省 30.6% |
| 5 分钟，错过窗口，全量重写 | 11,520 | 12,320 | 贵 25.0% |
| 1 小时，命中并写到末端 | 18,432 | 2,201.6 | 贵 8.2% |

试试把图里的策略换成「只标 C」。如果这就是任务的最后一次调用，640 个新 token 以后不会再读，给它们付写入溢价没有收益。只标 C 仍能读到旧前缀，第二次的新增内容按普通输入付费。5 分钟档又省了 $0.25\times640=160$ 个普通输入 token 的钱。

把问题缩到一条固定前缀上，还能反推写入值不值。假设写一次后成功复用 $h$ 次，没有过期重写，后缀始终按普通输入算。两种做法把相同的后缀费用消掉，要便宜就得满足

$$
w+hr < 1+h
\quad\Longleftrightarrow\quad h>\frac{w-1}{1-r}.
$$

5 分钟档至少读回一次就能省钱，一小时档至少两次。缓存每次被使用都会刷新有效期。所以看一场排查持续 40 分钟，仍然决定不了该选哪档。每 2 分钟都查一回同一前缀，短档有机会一直续下去。只隔 8 分钟回来看一次，短档可能过期，长档虽能命中一次，也还没收回首写溢价。

下面是图中两次调用的复算。两轮用相同 TTL，间隔从首写可读时算起，期间没有第三次读取。实际服务还可能有其他失效原因。

```python
def two_calls(k, gap, ttl=5, keep_c=False, mark_end=True):
    assert (keep_c or mark_end) and ttl in (5, 60)
    p, d = 9216, 640
    w = 1.25 if ttl == 5 else 2
    hit = gap < ttl and (keep_c or k < 20)
    read = p if hit else 0
    normal = 0 if mark_end else d
    write = p + d - read - normal
    cost = w * (p + write) + 0.1 * read + normal
    return read, write, round(cost, 1)

assert two_calls(19, 2) == (9216, 640, 13241.6)
assert two_calls(20, 2) == (0, 9856, 23840)
assert two_calls(20, 8, ttl=60, keep_c=True) == (9216, 640, 20633.6)
assert two_calls(20, 2, keep_c=True, mark_end=False) == (9216, 0, 13081.6)
```

## 下次加工具，我会先留哪几个常驻

如果每轮都要查日志，把日志查询藏到搜索后面，反而会把最常走的路径拉长。我会让它常驻，保留固定的描述和参数顺序。查看某张卡的时间线只在排查慢请求时才需要，放进按需发现更合适。缓存断点可以落在最后一个常驻工具上，[延迟加载工具本身不能同时标记缓存断点](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool)。

做比较时，我会先检查调用记录里的实验号、调用 ID 和工具返回是否对应，再故意把完成顺序颠倒一次，看配对有没有跟着变。然后固定同一组问题，分别记录每轮读回了多少 token、写入了多少、调用了几次搜索，以及从提问到拿到正确实验编号和时间区间一共用了多久。本地跑两条独立追问时，还会把每条追问单独重算一次，逐位置核对复用后的分数。要是新工具描述只写「性能查询」，结果搜出来的全是训练指标，缓存命中得再漂亮，17 号实验慢在哪儿也没人知道。

## 延伸阅读

- Anthropic，[Tool use with prompt caching](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-use-with-prompt-caching)，工具定义、缓存层级及其他会影响命中的配置。
- [MCP 和工具调用如何接在一起](./mcp-agent-infrastructure.md)，继续看工具如何被发现、描述和执行。

---

[← Back to Articles](./)

<script setup>
import { withBase } from 'vitepress'
import CacheLookbackLab from '../.vitepress/theme/components/CacheLookbackLab.vue'
import AgentPrefixLab from '../.vitepress/theme/components/AgentPrefixLab.vue'
import CausalPrefixLab from '../.vitepress/theme/components/CausalPrefixLab.vue'
import ToolTemplateLab from '../.vitepress/theme/components/ToolTemplateLab.vue'
import KvBranchLab from '../.vitepress/theme/components/KvBranchLab.vue'
import ParallelToolLab from '../.vitepress/theme/components/ParallelToolLab.vue'
</script>
