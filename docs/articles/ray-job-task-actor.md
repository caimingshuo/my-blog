# 已经能提交 GPU Job 了，为什么还要写 Ray？

*Published: December 27, 2026*

我第一次看 Ray 的例子，最困惑的是那行 `@ray.remote(num_gpus=1)`。提交 Job 的时候明明已经填了 GPU 数量，怎么到了 Python 里还要再填一次？这张卡到底向谁要？

假设我在平台上申请两张卡，启动一条命令 `python evaluate.py`，给六份长短不一的视频做评测。第一分钟过去，右边那张卡已经算完了。**谁负责把第三份视频交给它？** 这件小事，恰好能把两次资源申请分开。

这个问题起于五道口纳什的 [Ray Task 与 Actor 基础](https://www.bilibili.com/video/BV1HuZcBEEyy/)。沿着他的投稿往前翻，还能找到[用 Python 写生产者和消费者](https://www.bilibili.com/video/BV1YP411M7eN/)和[用 torchrun 启动 DDP](https://www.bilibili.com/video/BV13L411i7Ls/)这两期。六份视频排在一条队列里，空闲的进程取走下一份，正好就是一个生产者、多个消费者。换成 DDP 时，同步的理由又不同了。

## 两张卡批下来了，程序里还剩什么事

先约定一种部署方式。平台把两张卡分给一个容器，容器内跑一个本地 Ray 实例。Ray 看见两张可用的卡。Python 创建两个评测进程，每个进程向 Ray 声明需要一张卡。两次填数发生在不同的地方。

| 在哪儿填 | 填了什么 | 它会影响谁 |
| --- | --- | --- |
| 平台提交页 | 整个作业用两张卡 | 这个作业能拿到哪些资源，何时能启动 |
| Python 里的 Actor 定义 | 每个评测进程用一张卡 | 这两张卡能同时容纳几个评测进程 |
| Python 里的派发循环 | 每个进程同时接一份 | 哪一份视频何时开始，空下来先做什么 |

假如我再创建第三个同样的 Actor，前两个一直存活、占着卡，集群也不能扩容，第三个就得等。即使第一个进程刚算完 A，在等待新指令，**它持有的那张卡也不会随着一次方法调用结束自动归还**。把「空闲」理解成还能再塞一个模型，很容易在这里卡住。

两层也可以合在一个界面里。平台可能直接把命令交给已有集群的 [Ray Jobs API](https://docs.ray.io/en/latest/cluster/running-applications/job-submission/index.html)，也可能先通过 [Slurm 划出节点再启动 Ray](https://docs.ray.io/en/latest/cluster/vms/user-guides/community/slurm.html)。判断自己处在哪种环境，我会去找启动命令和连接的集群地址。仅凭网页上有个「提交 Job」按钮，看不出底下跑了什么。

## 同样六份视频，空等了几分钟

给六份评测各写一个假想耗时。每份只需一张卡，模型已经加载完，先忽略读盘、进程启动和任务交接的开销。

| 视频 | A | B | C | D | E | F |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 用时（分钟） | 6 | 1 | 1 | 5 | 2 | 3 |

每次取两份，等这一批都结束再取下一批。A 和 B 用 6 分钟，C 和 D 用 5 分钟，E 和 F 用 3 分钟。合计 14 分钟。B 在第一分钟就结束了，它那张卡接下来空等了足足 5 分钟。

换一条简单的规则。B 一结束就接 C，C 一结束就接 D。第 6 分钟 A 结束，接 E。第 7 分钟 D 结束，接 F。最后收工的时间变成第 10 分钟。

<RayDispatchLab />

为什么两种排法省了 4 分钟，图上却少了 8 卡分的空闲？一张卡工作一分钟就是一个卡分。六份视频一共需要 $6+1+1+5+2+3=18$ 卡分。整批等齐时，两张卡一共占了 $2\times14=28$ 卡分。换成随时补位后，只占了 $2\times10=20$ 卡分。工作量没变，两张卡都可以早 4 分钟归还。

把 A 调回 6，试着从三张卡加到四张。补位那条时间线仍停在第 6 分钟。只要 A 不能再拆，谁也没法让它在第 6 分钟前结束。对 $n$ 张同速卡、每份独占一张卡的这类独立任务，完工时间有个简单的下界。

$$
T \geq \max\left(\max_i t_i,\ \frac{\sum_i t_i}{n}\right)
$$

两张卡时下界是 9 分钟。真能做到吗？把 A、F 给第一张，B、C、D、E 给第二张，两边正好各 9 分钟。图里的补位策略按输入顺序拿任务，事先不知道时长，所以多花了一分钟。**动态补位能少等一些，并不保证排得最优。** 平台的作业数组或普通进程池同样可以实现这种补位，图里的差值来自排队规则。

## 一次调用要留下什么

如果评测只需要读一个文件，算出帧数，返回整数，写成普通函数就够了。加上 `@ray.remote` 后，每调用一次 `count_frames.remote(path)`，就提交了一个 Task。和[早期用 MapReduce 做词频统计](https://www.bilibili.com/video/BV1rf4y1m7uz/)时的分工类似，先并行拿到每个文件的局部统计，再把它们加起来就有了总帧数。调用 `.remote()` 时先拿到的是结果的引用 `ObjectRef`。在别的进程做解码时，主程序可以继续发下一份。

可我要是拿一个几 GB 的模型看视频，每算一份都重新读权重就很浪费。更合适的写法是把模型放在一个类的 `__init__` 里，反复调用同一个实例的 `run` 方法。Ray 把这种有自己进程、能在两次调用间保留状态的对象叫作 Actor。这里的 Actor 就是一个常驻的 Python 对象，和强化学习里输出动作概率的策略模型恰好同名。

下面这段代码让两张卡轮流干活。无论轮到谁，另一张都在等。

```python
# workers 是两个已经创建好的 Actor，jobs 是六份输入
for i, job in enumerate(jobs):
    result = ray.get(workers[i % 2].run.remote(*job))
```

第一次循环要等 A 返回才会结束，连 B 都还没提交。这里可以先把任务全部发出去。不过，按轮次预先把 A、C、E 塞给一个 Actor，B、D、F 塞给另一个，就已经把队伍分好了。这一回恰好各 9 分钟。下回换个顺序，先忙完的一边也没法接走另一边已经排好的任务。

## 在笔记本上看一次真实的返回顺序

把上面的六份视频换成六次等待，用两个 CPU 进程就能验证派发过程。下面的代码可以存成 `dispatch_demo.py`。我用 Python 3.13 和 Ray 2.61.0 在本地跑了一遍，把图里的一分钟缩成了 0.1 秒。计数器用来确认同一个 Actor 确实接了不止一份工作。

```python
import time
import ray

@ray.remote(num_cpus=1)
class Evaluator:
    def __init__(self):
        self.count = 0  # 真正的评测器可以在这里加载模型

    def run(self, name, units):
        time.sleep(units * 0.1)
        self.count += 1
        return name, self.count

def evaluate():
    workers = [Evaluator.remote() for _ in range(2)]
    todo = iter(zip("ABCDEF", [6, 1, 1, 5, 2, 3]))
    pending = {}

    def submit(w):
        item = next(todo, None)
        if item is not None:
            pending[w.run.remote(*item)] = w

    for w in workers:
        submit(w)
    while pending:
        ready, _ = ray.wait(list(pending), num_returns=1)
        ref = ready[0]
        w = pending.pop(ref)
        result = ray.get(ref)
        submit(w)
        print(result)

if __name__ == "__main__":
    ray.init(address="local", num_cpus=2, include_dashboard=False)
    try:
        evaluate()
    finally:
        ray.shutdown()
```

我这次依次拿到了 `('B', 1)`、`('C', 2)`、`('A', 1)`、`('D', 3)`、`('E', 2)`、`('F', 4)`。B、C 的计数从 1 走到 2 时，A 还没结束。进程启动有先后，实际顺序可能变化。这个小实验验证的是**有结果就能继续派活**，图里的分钟数仍是手算值。

循环里最有用的变量是 `pending`。它把「等哪个结果」和「谁在做这件事」记在一起。[`ray.wait`](https://docs.ray.io/en/latest/core/api/doc/ray.wait.html) 找到一个已经就绪的引用后，程序就知道该把下一份交给谁。每个 Actor 至多有一份还没交回来的工作。即使输入换成百万条记录的迭代器，这个字典也最多只有两项。

这段脚本指定了 `address="local"`，因此会新建本地实例。要把工作交给已经部署的集群，需按平台的方式连接它，例如从集群内用 `ray.init(address="auto")` 连接可发现的实例。

换到 GPU 时，要把类的资源声明改成 `@ray.remote(num_cpus=1, num_gpus=1)`，在构造函数里加载模型，再把 `sleep` 换成实际评测。Ray 会为进程设置相应的[可见设备](https://docs.ray.io/en/latest/core/scheduling/accelerators.html)。这和[显卡可见性](https://www.bilibili.com/video/BV17z4y1s7eG/)有关。两个进程里都打印出 `cuda:0`，也可能分别对应两张物理卡。资源声明本身不会测量权重和激活占了多少显存。

示例还故意保留了一个限制。某份评测抛异常，`ray.get` 会把异常带回主程序，循环就停了。真要跑一晚上的任务，我会给每份输入留一个稳定的 ID，把已完成的结果独立保存，再决定哪些失败值得重试。多机部署还要保证每个节点都能读到相同的输入和模型。

## 下一次提交 Job，我会先问哪一句

如果两张卡各算一半 batch，每一步都要一起更新同一份模型，我会先考虑 [torchrun 和 DDP](https://docs.pytorch.org/docs/stable/elastic/run.html)。这时候两边的同步有算法上的理由，直接删掉等待会改变训练。若是六组互不依赖的消融，平台已经能批量排队、保存各自的日志，直接提交六个 Job 就很方便。

再换成一个[会调用工具的 Agent](./agent-rollout-loss-mask.md)。有的请求一次就答完，有的中途要查两次数据库，等结果回来还要接着生成。评测模型又想一直留在显存里。到了这里，能用几行 Python 决定哪一份接着去哪儿，就很有用了。

所以我会把问题问得再具体一点。**下一份工作是在提交之前就知道，还是要看上一份的结果才能决定？** 前者常常一张作业表就能写清楚。后者值得把派发逻辑写进程序里，这也是我会从 [Ray Core 的 Task 和 Actor](https://docs.ray.io/en/latest/core/index.html) 开始的地方。

---

[← Back to Articles](./)

<script setup>
import RayDispatchLab from '../.vitepress/theme/components/RayDispatchLab.vue'
</script>
