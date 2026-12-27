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

如果只追加 D，最长能读回 9,216 个 token。如果把当前时间写进 B 的开头，即使 C 逐字不动，最长也只能读回 5,120 个。假如把新工具放进直接载入的工具表，第一段本身就改了，两份前缀都对不上。

为什么相同的旧消息 C 不能单独拿回来用？拿[自回归模型里的 KV](./vllm-ascend-first-request-kv-cache.md) 做个直观解释。一个位置在前一层可以读到更早的工具说明，下一层再从这个位置的隐藏状态算出 K、V。前面的说明一改，后面同一句话对应的向量就有可能跟着改。只比字符串相似度没法保证计算结果可复用。

## 把同一个工具挪到对话后面

保持 C 末尾的断点，试着在「改工具表」和「按需发现」之间来回切。两组实验都给新工具相关内容留了 512 个 token。总输入一样，能读回的旧内容差了整整 9,216 个 token。

<AgentPrefixLab />

还有个容易漏掉的反例。选「改系统时间」，再取消「第一轮也在工具末尾写入」。虽然 A 丝毫没动，命中量仍然从 5,120 掉到零。**内容相同只解决了匹配问题，前一次还得真的在这里存过。**

按照文档，一个断点向前检查的窗口最多覆盖 20 个内容块，包含断点本身。回查可以找到前一次留下的记录，不能倒回去替上一次请求补写 A。长工具调用常带回来许多小块，如果只让断点跟着最后一条消息走，新增 20 块就可能把旧记录挤出查找范围。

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

## 一次请求能同时读缓存、写缓存吗

能。还拿改系统时间的例子，A 命中后，更新的 B 和跟在后面的 C 又要写入。D 位于最后一个断点之外，按普通输入计。假定时间字符串替换前后长度一样，三项加起来刚好是 9,472。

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

这里手工挑出了 [响应 usage 里的三项](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)。实际响应还包含输出等其他统计，不能对整个对象求和。这个 54.1% 只是本次输入里来自缓存的比例。读取过的内容仍在上下文里，模型可以继续使用，也仍然占据窗口。即使前缀命中，[后续 Decode 读取历史 KV 的开销](./roofline-prefill-decode.md)也还在。

## 下次加工具，我会先留哪几个常驻

如果每轮都要查日志，把日志查询藏到搜索后面，反而会把最常走的路径拉长。我会让它常驻，保留固定的描述和参数顺序。查看某张卡的时间线只在排查慢请求时才需要，放进按需发现更合适。缓存断点可以落在最后一个常驻工具上，[延迟加载工具本身不能同时标记缓存断点](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool)。

做比较时，我会固定同一组问题，分别记录每轮读回了多少 token、写入了多少、调用了几次搜索，以及从提问到拿到正确实验编号和时间区间一共用了多久。要是新工具描述只写「性能查询」，结果搜出来的全是训练指标，缓存命中得再漂亮，17 号实验慢在哪儿也没人知道。

## 延伸阅读

- Anthropic，[Tool use with prompt caching](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-use-with-prompt-caching)，工具定义、缓存层级及其他会影响命中的配置。
- [MCP 和工具调用如何接在一起](./mcp-agent-infrastructure.md)，继续看工具如何被发现、描述和执行。

---

[← Back to Articles](./)

<script setup>
import AgentPrefixLab from '../.vitepress/theme/components/AgentPrefixLab.vue'
</script>
