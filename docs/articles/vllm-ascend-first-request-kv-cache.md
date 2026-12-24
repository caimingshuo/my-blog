# vLLM-Ascend 入门，为什么有了 48 个 token，却只有 47 个位置的 KV？

*Published: December 24, 2026*

在[之前讲 PagedAttention 的文章](./vllm-sglang-pagedattention-radixattention.md)里，我算过一条请求的 KV Cache 要占多少显存。这次翻 vLLM-Ascend 的代码，我卡在了比显存更基础的地方。**算一条请求的长度，应该看哪个变量？**

我在回放一条推测解码请求时，把三个数抄在了一起。

```text
len(request.all_token_ids)      48
request.num_computed_tokens     47
len(request_tracker.token_ids)  45
```

更奇怪的是，接下来要保存的那一块明明有 16 个位置，发出的缓存事件里，`token_ids` 却是一个空列表。

先留个问题。现在要把漏掉的 ID 补到记录里，应该从 45 开始读，还是从 47 开始读？后面可以直接在页面里试。

## 「了」这个字，什么时候才有自己的 KV

先把推测解码、分布式和外部缓存放到一边。分词器会把一句话切成若干片段，每个片段叫一个 token，它在词表里有一个整数编号，也就是 token ID。

给一个自回归模型输入「春天来」，假设每个字恰好对应一个 token，也没有额外的特殊符号。

模型第一次前向计算时，三个位置一起进入 Transformer。每一层注意力都会为每个位置算出查询向量 Q、键向量 K 和值向量 V。比如「来」用自己的 Q 和三个位置的 K 算相似度，经 softmax 得到权重，再按权重汇总三个位置的 V。

下个位置会有自己的 Q，却还要用到前三个位置的 K 和 V。模型把它们存下来，下一轮就不必重新计算前三个位置。这就是 **KV Cache**。第一次处理提示词的过程叫 **Prefill**，通常译作预填充。

现在只看「来」这个位置。它的最后一层隐藏状态经过输出层，得到一排词表分数。假设采样器从中选出了「了」。

**「了」已经可以发给用户了，可是刚才那次前向计算的输入里，根本没有「了」。** 每一层又怎么会有这个位置的 K 和 V 呢？

![预填充输入春天来，采样出了。下一轮才计算了这个位置的 KV，并预测句号。](/diagrams/ascend-next-token.svg)

想继续生成，下一轮就把「了」喂回模型。它可以读前三个位置的 KV，算出自己的 KV，再预测一个句号。这一轮叫 **Decode**，也就是解码。

如果把输出上限设成一个 token，模型采样出「了」就能结束。为了把这个字返回给用户，完全可以省掉下一轮前向计算。这也解释了为什么测首个 token 的等待时间（TTFT）和测后续 token 的间隔（ITL）是在看两段不同的工作。

这里说的 3 个、4 个位置，都是**对这条请求有效的 KV 长度**。即便引擎一开始就分配了能放 16 个位置的物理块，也不能把空着的槽位算进去。

## 从 910B3 找到第一条请求

vLLM 是一个大模型推理和服务框架。它接收请求，决定如何组批、分配缓存，再把生成结果送回客户端。用华为昇腾的神经网络处理器（NPU）执行这些工作时，可以安装对应的硬件插件 vLLM-Ascend。

第一次看[安装文档](https://docs.vllm.ai/projects/ascend/en/main/getting_started/installation.html)时，我在产品列表里找了半天「910」。表格里写的却是 Atlas A2、Atlas A3。拿一台机器对照就好懂了。

```bash
npu-smi info
```

我做这次实验的设备在 `Name` 一栏显示 `910B3`。这是 NPU 的型号。文档按产品系列组织，像 Atlas 800T A2 是整机名称。项目的[硬件映射表](https://github.com/vllm-project/vllm-ascend/blob/8163b83ad8078ebfb00db04cabfc44347d6f59ae/vllm_ascend/device/hardware.py#L28-L38)把 `ascend910b3` 归到 `A2`。[硬件差异表](https://github.com/vllm-project/vllm-ascend/blob/8163b83ad8078ebfb00db04cabfc44347d6f59ae/docs/source/developer_guide/performance_and_debug/kv_cache_pool_troubleshooting.md#L351-L356)里也能看到，910B 对应 A2，910C 对应 A3。查支持范围时要保留后缀。

有空闲设备的话，可以按[官方 Quick Start](https://docs.vllm.ai/projects/ascend/en/main/getting_started/quick_start.html)准备匹配的驱动和容器。下面这组练习假设你已经在能看到一张空闲 NPU 的容器里，模型权重在本地缓存中或可以下载。先让服务只监听本机。

```bash
vllm serve Qwen/Qwen3-0.6B --host 127.0.0.1 --port 8000
```

在同一容器里另开终端，等服务就绪，先只要一个 token。

```bash
curl -sS http://127.0.0.1:8000/v1/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"Qwen/Qwen3-0.6B","prompt":"春天来","max_tokens":1,"temperature":0}'
```

我建议先看 `usage.prompt_tokens` 和 `usage.completion_tokens`，再把 `max_tokens` 改成 8。实际分词器可能把「春天」合在一起，模型也未必续写「了」。这两个数能让你看到输入和输出各有多长。想知道哪几个位置已经算了 KV，还得继续往引擎里看。

没有卡也可以接着读。后面的交互实验和 Python 例子都不需要启动模型。上面是普通推理的练习，复现后文的缓存事件还需要额外的组件和配置。

## 从 vLLM 走到 Ascend，先找到三个函数

第一次读源码，可以先从 vLLM 自己的 [EngineCore.step](https://github.com/vllm-project/vllm/blob/c966421b26cc6fbb0bbaffdd97eaf24235f0a099/vllm/v1/engine/core.py#L700-L730) 看起。

把一次迭代简化后，可以读成下面三步。这里先忽略异步等待、单独采样和取消请求等分支。

```python
plan = scheduler.schedule()                  # 这轮谁能算，算几个位置
result = model_executor.execute_model(plan)  # 把工作交给设备端执行
scheduler.update_from_output(plan, result)   # 根据结果更新请求
```

假设 A 还剩 8 个提示词位置没处理，B 正在等下一个字。这一轮调度器给 A 分 8 个位置，给 B 分 1 个位置。设备可以在同一批里处理 9 个输入位置。下一轮 A 开始解码，B 可能已经结束，空出来的预算又可以给 C。这就是连续批处理的直觉。**一个请求可以跨很多轮，一轮也可以同时推进多个请求。**

那 vLLM-Ascend 在哪一段？它以插件的形式把昇腾接入这条路径。沿这次阅读的常规设备路径，[平台配置](https://github.com/vllm-project/vllm-ascend/blob/8163b83ad8078ebfb00db04cabfc44347d6f59ae/vllm_ascend/platform.py#L1167-L1176)选择对应的 Worker，[NPUWorker](https://github.com/vllm-project/vllm-ascend/blob/8163b83ad8078ebfb00db04cabfc44347d6f59ae/vllm_ascend/worker/worker.py#L724-L735) 创建 NPUModelRunner，后者组织设备上的模型执行。再往下会碰到 PyTorch 的昇腾适配层 torch_npu、CANN 运行时和具体的算子。

AscendStore 是 vLLM-Ascend 里负责对接外部 KV 缓存池的一套实现。启用外部 KV 缓存池后，调度侧需要告诉工作进程「这一步准备保存请求里的哪一段」。工作进程写完一块 KV，还可以发一个 `BlockStored` 事件，告诉订阅者刚存了哪一块、它对应哪些 token。

![蓝色是推理迭代，绿色是开启 AscendStore 和 KV 事件后的保存路径](/diagrams/ascend-request-loop.svg)

这就出现了两种完全不同的数据。**各层 K、V 是注意力要用的张量，事件里的 token ID 是描述这段内容的整数。** 看到事件为空，首先该查描述这块数据的记录。单凭这条日志，还推不出 NPU 上的 KV 张量全是零。

## 一轮推测解码，三个长度怎么变

现在把「春天来了」换成数字。我把提示词长度设为 44，位置从 0 数到 43。为了方便查错，前 44 个位置的 ID 特意取成和位置编号一样。后面的位置和 ID 会分开。

Prefill 结束后，目标模型采样出 ID 为 79 的 token。和上面的「了」一样，它占据第 44 号位置，还没作为输入算过 KV。

普通解码接下来只会喂回 79。[推测解码](https://docs.vllm.ai/en/latest/features/spec_decode/)多做了一件事。先请一个开销较小的草稿生成器猜接下来的几个 token，再让目标模型一起验证。这里用最容易手算的贪心验证，草稿给出 `[80, 81, 82]`。

于是，目标模型这轮一次处理四个位置。注意表里每一行都在预测**下一格**。

| 这轮喂入的 ID | 目标模型预测 | 和草稿对照 |
| --- | --- | --- |
| 79 | 80 | 第一枚猜对了 |
| 80 | 81 | 第二枚也对 |
| 81 | 122 | 第三枚猜成了 82，改用 122 |
| 82 | 123 | 这一行依赖已被拒绝的 82，丢弃 |

这时我最容易想错的一步是，既然 82 和 122 都在第 47 号位置，能不能把这个位置的 ID 从 82 改成 122，顺便保留它的 KV？

想想注意力层的投影。两个 token 的输入嵌入已经不同，算出来的 K、V 当然也可能不同。模型确实算过 82，**但它算的是另一个上下文的延续**。这份 KV 不能给 122 用。下一轮还得把 122 喂进去。

先算前两个数字。已知序列包括 44 个提示 token、79、两个接受的草稿和 122。有效 KV 只覆盖到 81。调度器在处理[验证结果](https://github.com/vllm-project/vllm/blob/c966421b26cc6fbb0bbaffdd97eaf24235f0a099/vllm/v1/core/sched/scheduler.py#L2804-L2826)时，会把拒绝的数量扣回去。

$$
\begin{aligned}
\text{已知序列长度} &= 44 + 1 + 2 + 1 = 48 \\
\text{有效 KV 长度} &= 44 + 4 - 1 = 47
\end{aligned}
$$

第三个数字 45 来自**更早的时刻**。AscendStore 在这轮执行前准备元数据，当时能确定的只有 44 个提示 token 和 79。草稿还在等验证，不能提前记作正式输出。于是记录停在了 45。

| 观察时刻 | 已知序列 | 有效 KV | 事件跟踪器已记下 |
| --- | ---: | ---: | ---: |
| 采样出 79，准备这轮计划 | 45 | 44 | 45 |
| 验证完成，下一轮尚未准备 | 48 | 47 | 45 |
| 下一轮准备保存计划，补齐记录后 | 48 | 47 | 48 |

最后一行的 48 是**计划要用的 ID 数**。此时 122 的 ID 已知，可以先准备保存计划，等对应的 KV 算好、写入成功后再发事件。上表只记录了几个特定时刻。有异步调度、流水线或请求抢占时，不能拿「已知长度永远等于 KV 长度加一」当断言。

## 为什么少记两个 ID，最后却一个也没拿到

把 KV 按每块 16 个位置分成三块。前两块已经保存，这次要存第三块 `[32, 48)`。区间左闭右开，一共是 32 到 47 这 16 个位置。这里启用了 Decode 保存和 KV 事件，按整块保存，不额外读取前瞻 token。16 是这组测试的配置。

走到下一次调度，[原实现](https://github.com/vllm-project/vllm-ascend/blob/8163b83ad8078ebfb00db04cabfc44347d6f59ae/vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/pool_scheduler.py#L570-L585)要把新增的 ID 追加到跟踪器。简化变量名以后，关键的两行是

```python
target = min(num_computed_tokens + num_scheduled_tokens, len(ids))
tracked.extend(ids[num_computed_tokens:target])
```

下一轮依然计划处理 4 个位置，但现在已知的 ID 只有 48 个，所以 `target = min(47 + 4, 48) = 48`。把数字代进去，追加的是 `ids[47:48]`，只有 122。

拿纸把序列尾巴写出来，问题就很明显了。

```text
位置             43    44    45    46    47
请求里的 ID       43    79    80    81   122
上轮已记录        43    79
本轮应该追加                   80    81   122
```

旧写法从 KV 的进度出发，跳过了 80 和 81。Python 的 `extend` 会把 122 紧挨着 79 放下，列表中间不会自动留下两个空位。跟踪器总共只有 $45 + 1 = 46$ 项。再[截出本次保存的后缀](https://github.com/vllm-project/vllm-ascend/blob/8163b83ad8078ebfb00db04cabfc44347d6f59ae/vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/metadata.py#L376-L382)，只剩 $46 - 32 = 14$ 项。

最后一步藏在[发送线程的范围检查](https://github.com/vllm-project/vllm-ascend/blob/8163b83ad8078ebfb00db04cabfc44347d6f59ae/vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/kv_transfer.py#L776-L796)里。事件要完整的 `[32, 48)`，手头的记录最多覆盖到右端点 $32 + 14 = 46$。凑不满整段，函数返回 `[]`。在这条没有额外前瞻的路径上，[构造事件时](https://github.com/vllm-project/vllm-ascend/blob/8163b83ad8078ebfb00db04cabfc44347d6f59ae/vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/kv_transfer.py#L994-L1011)就带上了这个空列表。

我的改法是保留计算进度和目标长度，用**跟踪器已经记录的长度**决定从哪里接着抄。

```python
tracked.extend(ids[len(tracked):target])  # ids[45:48]，补入 80、81、122
```

回到开头的问题。47 不用改，跟踪器也不用在 47 停下来。它要从 45 开始，一直补到 48。

## 自己试一次，哪种输入会把 bug 藏起来

先保持「接受 2 个」不动，切换两种追加方式，观察 45 和 46 号位置。然后切回旧写法，把接受数降到 0。你会发现，同一份有问题的代码也能把 16 个 ID 全部交回来。

为了每次都比较同一块，下面四组输入把提示长度设为 $46-a$，其中 $a$ 是接受的草稿数。这样验证完的有效 KV 长度总是 $(46-a)+1+a=47$。图上划掉的格子标出原序列中漏记的 ID，实际列表会把后面的元素直接接上来。

<AscendEventLab />

实验里有个很有用的对照。接受 0 个草稿时，计算进度和记录长度刚好都是 47。只测一次普通解码，或者只测「所有草稿都被拒绝」，两种写法的结果一样。**要让这个错误暴露出来，必须让这两个数分开，再跨过一个确实会触发保存的块边界。**

## 没有 NPU，怎么验证这件事

把默认那一组缩成十几行 Python。下面只模拟追加和整块检查，直接用 Python 3 就能跑。试着先猜最后两行会打印什么。

```python
ids = list(range(44)) + [79, 80, 81, 122]
tracked = ids[:45]
computed, scheduled = 47, 4
target = min(computed + scheduled, len(ids))

def read_event(start):
    history = tracked + ids[start:target]
    payload = history[32:48]
    event = payload if 32 + len(payload) >= 48 else []
    print(len(payload), event)
    return event

assert read_event(computed) == []
assert read_event(len(tracked)) == ids[32:48]
```

再往前一步，我在一张 910B3 上给定四组固定分数，取每个位置的贪心结果，计算从左到右连续匹配的草稿数。随后在 CPU 测试环境里把结果喂给 vLLM 的真实 `Request`、块哈希计算、AscendStore 调度器和发送线程的事件构造方法。外部存储用测试替身，调度步由脚本控制。

| 接受数 | 目标模型确认的新增 ID | 原来事件里的 ID 数 | 修复后 |
| ---: | --- | ---: | ---: |
| 0 | 100 | 16 | 16 |
| 1 | 80、111 | 0 | 16 |
| 2 | 80、81、122 | 0 | 16 |
| 3 | 80、81、82、133 | 0 | 16 |

最后一行的 133 是三个草稿全对以后，目标模型多预测的一个 token。修复后，我把每一行事件里的 ID 逐项和 `request.all_token_ids[32:48]` 对照。只检查长度还不够，拿两个错误的 ID 补齐也能通过长度检查。

页面里的实验回放了这四组输入。它验证的是缓存事件的内容和顺序。上面的 Qwen 服务示例是另一项入门练习，这组数据来自受控输入，没有接入在线模型和真实远程缓存池，也不能据此估算推理加速比。对应的[问题 #28228](https://github.com/vllm-project/vllm-ascend/issues/28228)和[修复 PR #28259](https://github.com/vllm-project/vllm-ascend/pull/28259/files)都可以对照着看，写作时 PR 仍在审核中。

## 留一道换了数字的题

假设前两块还是已经保存了 32 个位置，跟踪器有 46 个 ID，当前有效 KV 长度为 47，已知序列长度为 48。这一轮只调度一个位置。旧写法会把多少个 ID 放进事件？

<details>
<summary>点开核对推导</summary>

目标长度是 48。旧写法只追加位置 47，跳过位置 46。于是跟踪器有 47 项，切掉前 32 项还剩 15 项，事件要 16 项，最终返回 0 项。从记录长度 46 开始追加，才会把最后两项都带上。

</details>

下次在推理代码里看到一个 `num_tokens`，我会先在旁边写下三个问题。这是谁维护的数字？它在哪一步更新？它数的是已经知道的 ID、已经算好的 KV，还是准备交给下一个组件的记录？

我的做法是在同一个调度点把三个数并排打印。读到 48、47、45 时，就能问出更具体的问题了。多出来的那一个是刚采样的 122，剩下的两个是已经算过 KV、却还没被跟踪器记下的 80 和 81。

<script setup>
import AscendEventLab from '../.vitepress/theme/components/AscendEventLab.vue'
</script>
