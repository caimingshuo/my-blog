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

### 两张卡都空着，为什么还在等

把平台分给我的资源改成两台机器。每台有两张卡，已经各跑了一个单卡 Actor。仪表盘上明明还空两张。我把模型换大，把一个新 Actor 的 `num_gpus` 写成 2，它却迟迟起不来。

设第 $j$ 台机器还有 $g_j$ 张卡。忽略 CPU 和其他约束，两个可以分开摆的单卡进程只需满足 $\sum_j g_j\ge 2$。一个双卡进程得满足 $\max_j g_j\ge 2$。在 $(1,1)$ 上，两道题就有了不同的答案。Ray 的 [GPU 数量是逻辑调度资源](https://docs.ray.io/en/latest/core/scheduling/resources.html)，单个 Actor 的进程只能落在一台机器上。模型怎么切到两张卡，还得看进程里的代码。

<RayPlacementLab />

如果必须凑齐两个单卡进程才能开工，可以把各自需要的资源写成两个 bundle，申请一个 [placement group](https://docs.ray.io/en/latest/core/scheduling/placement-group.html)。初次预留时，两份一起拿到，或者一起等。把图切到「各空一张」，依次试 `PACK` 和 `STRICT_PACK`。只多了一个单词，就把「尽量靠在一起」变成了硬约束。

```python
from ray.util.placement_group import placement_group
from ray.util.scheduling_strategies import PlacementGroupSchedulingStrategy

# 已连接集群，GpuEvaluator 是每个实例用 1 CPU、1 GPU 的远程类
pg = placement_group([{"CPU": 1, "GPU": 1} for _ in range(2)], strategy="PACK")
ray.get(pg.ready(), timeout=30)
workers = [
    GpuEvaluator.options(
        scheduling_strategy=PlacementGroupSchedulingStrategy(
            placement_group=pg, placement_group_bundle_index=i
        )
    ).remote()
    for i in range(2)
]
```

这里容易漏掉第二步。`pg.ready()` 只告诉我资源预留好了。要让两个实例用上这两份预留，得在创建时指定调度策略。若等待超时后决定放弃，记得调用 `ray.util.remove_placement_group(pg)` 取消申请。已经在用的组要等工作结束再删，删除会终止组内的任务和 Actor。

## 同样六份视频，空等了几分钟

给六份评测各写一个假想耗时。每份只需一张卡，模型已经加载完，先忽略读盘、进程启动和任务交接的开销。

| 视频 | A | B | C | D | E | F |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 用时（分钟） | 6 | 1 | 1 | 5 | 2 | 3 |

先用两张卡。每次取两份，等这一批都结束再取下一批。A 和 B 用 6 分钟，C 和 D 用 5 分钟，E 和 F 用 3 分钟。合计 14 分钟。B 在第一分钟就结束了，它那张卡接下来空等了足足 5 分钟。

换一条简单的规则。B 一结束就接 C，C 一结束就接 D。第 6 分钟 A 结束，接 E。第 7 分钟 D 结束，接 F。最后收工的时间变成第 10 分钟。

<RayDispatchLab />

为什么从第一排换到第二排省了 4 分钟，图上却少了 8 卡分的空闲？一张卡工作一分钟就是一个卡分。六份视频一共需要 $6+1+1+5+2+3=18$ 卡分。整批等齐时，两张卡一共占了 $2\times14=28$ 卡分。换成随时补位后，只占了 $2\times10=20$ 卡分。工作量没变，两张卡都可以早 4 分钟归还。

把 A 调回 6，试着从三张卡加到四张。补位那条时间线仍停在第 6 分钟。只要 A 不能再拆，谁也没法让它在第 6 分钟前结束。对 $n$ 张同速卡、每份独占一张卡的这类独立任务，完工时间有个简单的下界。

$$
T \geq \max\left(\max_i t_i,\ \frac{\sum_i t_i}{n}\right)
$$

两张卡时下界是 9 分钟。真能做到吗？把 A、F 给第一张，B、C、D、E 给第二张，两边正好各 9 分钟。图里的补位策略按输入顺序拿任务，事先不知道时长，所以多花了一分钟。**动态补位能少等一些，并不保证排得最优。** 平台的作业数组或普通进程池同样可以实现这种补位，图里的差值来自排队规则。

### 不知道耗时，这个简单策略最坏能差多少

图里的第三排把六份视频逐一分给 $n$ 张卡，最多试 $4^6=4096$ 种归属。假定所有输入一开始就就绪，没有依赖，也不能中断或迁移。同一张卡上，任务先后不影响它的总负载。于是枚举归属就够了，没必要再枚举每张卡内部的排列。

把 A 拖到 1，保留两张卡。总工作量降到 13 卡分，下界是 6.5 分钟。每个任务的时长都是整数，任意一张卡上的工作量也一定是整数。图中最短时间只能到 7。这里的半分钟说明了**下界和可行排法之间还有距离**。

任务多到没法穷举，仍然能给第二排一个保证。盯住最后结束的那份工作，设它的时长为 $p$，在第 $s$ 分钟开工。它开始之前，队列里至少还有它自己等着。如果有卡空下来，它或排在它前面的任务会立刻补上。所以在 $[0,s)$ 内，所有卡都在工作。记总工作量为 $W$，就有 $ns\le W-p$。代回完工时间，得到

$$
T_{\text{补位}}=s+p
\le \frac{W}{n}+\left(1-\frac1n\right)p
\le \left(2-\frac1n\right)T^* .
$$

最后一步用了两个下界，最优时间 $T^*$ 既不小于平均工作量，也不小于这份工作的时长。两张卡时，最坏的 1.5 倍真能碰到。按 1、1、2 的顺序派活，前两份各占一张卡，长任务第 1 分钟才开始，第 3 分钟收工。提前知道时长的话，让两份短活排在同一张卡上，只要 2 分钟。

这个证明最值得记住的是「前面每张卡都在工作」那一句。若视频还在从远端拉取，或者必须等前一个工具返回才能知道下一步做什么，队列就可能暂时见底。那段空闲时间没有被上式计入。

## 把一份视频从三段切成四段，怎么多读了 24 帧

既然 A 把下界卡在 6 分钟，能不能把 A 拆开，再让空闲的进程接一段？我原先打算直接按帧号等分。看到五道口纳什的[视频关键帧检测与 ffprobe](https://www.bilibili.com/video/BV1q54y1X7xh/)，我才发现上面的推导有个很容易忘记的前提。**换派发顺序时，总工作量没变。换切分位置时，工作量也会跟着变。**

先只看 A 的解码，把它缩成一个可以逐帧核对的例子。用 FFmpeg 生成一段 4 秒、每秒 12 帧的测试图，编号从 0 到 47。每帧独立打分，最后按编号拼回去。每个 Task 拿到同一个文件路径和一个左闭右开的区间，各自打开文件。先把 GPU 推理、打开文件和读盘的耗时都放到一边。

我把 H.264 编码器设成闭合图像组（GOP），禁用 B 帧，也关掉场景切换时自动加关键帧的选项，用 [ffprobe](https://ffmpeg.org/ffprobe.html) 逐帧检查。第一份文件里，0、16、32 是可随机进入的关键帧，其余都是 P 帧。P 帧可以用前面的参考图像做预测。假如切成四段，第二个 Task 想拿第 12 帧，手上却没有之前的参考图像。[PyAV 默认向前找关键帧](https://pyav.org/docs/stable/api/container.html)，在这份文件里会退回 0，顺着解到 12 才能开始交货。

把片段起点记为 $s$，终点记为 $e$，读取器实际回到的关键帧记为 $k(s)$。这次实验一直解到第 $e-1$ 帧就停，因而

$$
\underbrace{e-k(s)}_{\text{返回帧数}} =
\underbrace{s-k(s)}_{\text{丢弃}} + \underbrace{e-s}_{\text{保留}}.
$$

先在图里点「3 段」，再点「4 段」。上半部的橙色能解释为什么第二个进程明明只负责 12 帧，却比第一个进程多花了一倍时间才做完第一段。

<GopSplitLab />

三等分时，每段恰好从关键帧开始。两个进程先各做 16，随后其中一个再做 16，总工作量 48，最后一个人在 32 收工。四等分的起点换成 0、12、24、36，实际分别从 0、0、16、32 读起。四段各自返回 12、24、20、16 帧。第一个进程做完 12 接 20，第二个进程做完 24 接 16，最晚到 40。**光是平均负载 $72/2=36$ 就已经超过上一种排法的完工时间**，再聪明的调度也追不回来。

保持四等分，只把源文件换成每 12 帧一个关键帧，完工时间就降到 24。线上拿到的文件通常已经编码好了。可以先找可独立起读的位置，合并相邻图像组，再按预计工作量派发。要是评测还需要前后几帧判断动作，片段边界还得留足上下文，并约定重叠区由谁交分。

<a :href="withBase('/examples/gop_split_probe.py')" download>下载生成视频和核对帧数的脚本</a>。我用 PyAV 16.1.0 跑了两份文件、各八种切法，保留下来的帧号和灰度像素都与各自从头顺读的结果相同。图里的帧数能用脚本逐段核对，时间则假定返回每帧都花一个单位。实际解码还涉及预读、参考帧和帧重排，[定位点也依赖容器与编码](https://ffmpeg.org/ffmpeg.html#Main-options)。换成任意素材，不能把每个 I 帧都当成这里的起点。

如果把相邻两段交给同一个 Actor 呢？这得看它接第二段时还剩下什么。只把文件路径存成成员变量，下一次仍然重新打开并定位，橙色的部分就一帧也省不下来。

## 一次调用要留下什么

如果评测只需要读一个文件，算出帧数，返回整数，写成普通函数就够了。加上 `@ray.remote` 后，每调用一次 `count_frames.remote(path)`，就提交了一个 Task。和[早期用 MapReduce 做词频统计](https://www.bilibili.com/video/BV1rf4y1m7uz/)时的分工类似，先并行拿到每个文件的局部统计，再把它们加起来就有了总帧数。调用 `.remote()` 时先拿到的是结果的引用 `ObjectRef`。在别的进程做解码时，主程序可以继续发下一份。

可我要是拿一个几 GB 的模型看视频，每算一份都重新读权重就很浪费。更合适的写法是把模型放在一个类的 `__init__` 里，反复调用同一个实例的 `run` 方法。Ray 把这种有自己进程、能在两次调用间保留状态的对象叫作 Actor。这里的 Actor 就是一个常驻的 Python 对象，和强化学习里输出动作概率的策略模型恰好同名。

我很容易顺手写出下面这个循环。两张卡轮流干活，无论轮到谁，另一张都在等。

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

## 两条时间线一直重叠，为什么只用到一个核

刚才把 `sleep` 换成实际评测，最先可能出问题的地方就在这一步。假设两张卡前面各有一队等着处理的帧。我在一个普通 Python 进程里开两个线程，一个给左边备数据，一个给右边备数据。看日志，A 还没结束，B、C、D 都已经开过工。能据此说两个核都在算吗？

五道口纳什在 [GIL、threading 与 concurrent.futures](https://www.bilibili.com/video/BV1pE4depEtq/) 的[配套笔记](https://github.com/chunhuizhang/full_stack/blob/1137624405a49fce3d2983658a069820516751b7/tutorials/python/%E5%A4%9A%E8%BF%9B%E7%A8%8B_%E5%A4%9A%E7%BA%BF%E7%A8%8B/GIL_mt_mp.ipynb)里，让两个线程分别做计数，再换成进程池。我把前面六份视频的工作量按原比例缩成 6、1、1、5、2、3 个单位，依次放进本地的单线程池、双线程池和双进程池。每次只换一件事，先等一会儿，再逐个数像素，最后试大块压缩。

计时要看两只钟。主程序从提交 A 到收齐六个结果，用 `perf_counter_ns()` 记下整批经过的时间 $T$。每份任务进函数和出函数时，各读一次 [`thread_time_ns()`](https://docs.python.org/3.13/library/time.html#time.thread_time_ns)。这两次读数之差 $c_i$ 只算当前线程实际花掉的 CPU 时间，睡着和排队等运行的时间都不算。这里每份工作自己只用一个线程，因而

$$
\text{工作线程平均占用的核数}=\frac{\sum_{i=A}^{F}c_i}{T}.
$$

先点「逐像素计数」，选中 A。两条并排的色带画的是从进函数到返回的区间。每组下面的细条才是用第二只钟量出的平均核数，中线代表一个核，最右端代表两个。

<PoolCpuLab />

我在 Apple M5 Pro 上用启用了 GIL 的 CPython 3.13.9 跑了这组实验。双线程下，A 从开始到结束经历 168.7 ms，其中自己的 CPU 时间只有 87.6 ms。差出来的 81.1 ms 里，另一个线程有机会接着干。把六份实际消耗加起来，$263.494/263.645\approx 1.00$。换成两个进程，$281.288/154.769\approx 1.82$。**总 CPU 用时反而多了一点，等到最后一份结果的时间却短了约 109 ms。**

这里的逐像素计数故意写成 Python 循环。在[这类 CPython 构建](https://docs.python.org/3.13/library/threading.html#gil-and-performance-considerations)里，同一解释器的线程执行 Python 字节码时要争用全局解释器锁。双进程有各自的解释器，可以同时数。仅凭刚才相差的 81.1 ms，没法继续细分其中多少在等锁，多少在等操作系统调度。

切到「zlib 压缩」。仍然是同一对线程，仍然在做 CPU 计算，这回却用了 1.79 个核。[zlib 处理大块缓冲区时可以释放 GIL](https://docs.python.org/3.13/c-api/init.html#thread-state-and-the-global-interpreter-lock)。再点「等待」，双线程只用了不到 0.01 个核，整批却比单线程少等了约 44%。前者靠两边同时算，后者靠两边同时等。三组做的事情不同，倍速只在同一组内比较。

<a :href="withBase('/examples/pool_cpu_probe.py')" download>下载六任务计时脚本</a>。每个进程事先生成相同的 1 MiB 测试数据，池子预热后每组跑五次。图里展示整批用时居中的那一次，保留那一次的所有起止时刻。脚本不启动 Ray，也没拿模拟像素的速度推算真实解码吞吐量。接到实际视频库时，还要确认它是否自己开了后台线程，当前线程那只钟看不到它们。

还有一项成本，我在计时前就绕开了。两个进程各自有数据，提交时只传工作类型和次数。若解码进程刚刚拿到一大批真实帧，评测进程手上却没有，这笔交接该怎么算？

## 解码结果有 128 MiB，该由谁拿回来

回到前面的 Ray 脚本，`ray.get(ref)` 拿回来的是一个名字和一个计数。把流水线拆成解码、评测两步，情况就变了。假设节点甲解码，节点乙跑主程序。如果我只需要最后一个分数，主程序在哪一行必须看见所有帧？

```python
frames = decoder.decode.remote(path)       # 解码在甲
# 写法一。把内容取回乙，重新发布为一个新对象
copy_ref = ray.put(ray.get(frames))
score = evaluator.run.remote(copy_ref)

# 写法二。直接把原先的引用交给评测进程，二选一
score = evaluator.run.remote(frames)
```

<RayTransferLab />

图里每份输入独立，只消费一次。假设每个新对象最初仅在发布节点有副本，按原始字节传输，不计元数据、协议、压缩、重试和小分数。评测也在甲时，第一种写法让帧从甲去乙，再以新对象的身份回到甲。四份一共跨机 $4\times128\times2=1024$ MiB。第二种写法的帧留在甲。把评测搬到丙，后者也要传 512 MiB。这幅图统计的是**跨节点的大对象载荷**，不能据此推断吞吐恰好快几倍。[Ray 的反例](https://docs.ray.io/en/latest/core/patterns/unnecessary-ray-get.html)里也能看到这条绕路。

还有一个隐蔽的取数点。若主程序只想知道哪些帧已经就绪，默认的 `ray.wait` 会等对象在本地可用。可以写成 `ray.wait(refs, num_returns=1, fetch_local=False)`，让它在对象已于集群某处可用时返回，接着把引用发给评测进程。前面的 CPU 脚本紧接着就要打印结果，在那里保留默认值很自然。

下载 <a :href="withBase('/examples/ray_ref_probe.py')" download>可直接运行的参数检查脚本</a>，它用两个本地 CPU 和 128 KiB 的小对象来查传参语义。我得到 `[('bytes', 131072), ('ObjectRef', 131072)]`。第一项对应 `inspect_argument.remote(frames)`，Ray 在函数执行前解析顶层引用。第二项对应 `inspect_argument.remote([frames])`，函数收到的列表里还是引用，要自己决定何时取值。这个实验验证了[引用在参数中的位置](https://docs.ray.io/en/latest/core/objects/index.html)会改变调用行为。跨机流量还需要在多机上看网络计数器。

## 帧没离开节点，为什么 GPU 还要等

把上一张图调回「评测也在甲」。假定解码器把帧输出到主机内存，评测模型已经在显卡上。现在跨机载荷是 0，显卡还得从主机读入这 128 MiB。前面省下来的那一趟路，到这里换成了另一道排队题。

五道口纳什在 [CPU 传输与 GPU 计算并行](https://www.bilibili.com/video/BV15Xxve1EtZ/) 的[配套实验](https://github.com/chunhuizhang/llm_aigc/blob/89a15def8d7987033fdc1322d938a0202e9f1843/tutorials/nn_basics/performance_optimization/pytorch_optimization.ipynb)里比较了两套写法。笔记本保留的五轮训练用时是 42.71 秒和 19.92 秒。看到这里我会先停一下。加载数据的进程数、`pin_memory` 和 `non_blocking` 都变了，训练循环里每批还会调用 `loss.item()` 取回标量。单凭这两行输出，分不出多少时间省在备数据，又有多少来自拷贝和计算的重叠。

我把这份视频切成四块，假设各块可以独立评测，最后再汇总分数。每块传上显卡花 4 ms，模型读这块数据算 7 ms。四块都已在主机的锁页内存中，先不计解码和汇总。试着从「同一条流」切到「双流 · 单缓冲」，然后再加一块显存缓冲区。

<RayHostPipelineLab />

第一次切换，结果仍是 44 ms。只要下一次上传会写到同一块显存，它就得等上一次推理读完。第二次切换后，上传②可以和推理①并行。第 8 ms 已经传完②，却还不能开始传③。③想用的第一块缓冲区，到第 11 ms 才空出来。**前面那道排队题里，空的是工作进程。这里还要等一块能安全改写的内存。**

设每块的上传和计算各用 $c,g$，一共 $n$ 块。用一条拷贝流和一条计算流，两套输入缓冲轮换，硬件允许两种操作同时跑且彼此不降速。第一块花 $c+g$ 才出结果。以后每隔 $\max(c,g)$ 出一块，较快的阶段会等较慢的阶段。

$$
\begin{aligned}
T_{\text{串行}}&=n(c+g),\\
T_{\text{双缓冲}}&=c+g+(n-1)\max(c,g),\\
\Delta T&=(n-1)\min(c,g).
\end{aligned}
$$

代回四块得到 $4+7+3\times7=32$ ms。多留 32 MiB 输入空间，理想情况下省 12 ms。把上传改成 7 ms、推理改成 4 ms，完工时间仍然是 32 ms。这回每次等数据的是计算流。单看总时长，连该优化哪一边都判断不出来。

### 一块缓冲区要等两个事件

`non_blocking=True` 让主机有机会在拷贝完成前继续提交工作。同一条 CUDA 流里，操作仍按顺序执行。要让下一块上传和当前计算在设备上重叠，还要看[可用的拷贝引擎、锁页内存和独立的流](https://docs.pytorch.org/tutorials/intermediate/pinmem_nonblock.html)。从 Ray 拿到本机对象，只能说明对象已经在这台机器上。若要额外复制到锁页内存，这段开销也得量。数据上卡之后，[GPU 从显存往片上搬多少](./roofline-prefill-decode.md)又是另一笔账。

下面是单个评测 Actor 内部的 CUDA 示例。`chunks` 是一组同形状、同类型的锁页 CPU 张量，整个调用中保持不变。假设模型在当前流上完成对输入的全部读取，输出不与输入共享存储。

```python
import torch

@torch.inference_mode()
def score_chunks(model, chunks):
    compute = torch.cuda.current_stream()
    upload = torch.cuda.Stream()
    slots = [torch.empty_like(chunks[0], device="cuda") for _ in range(2)]
    upload.wait_stream(compute)  # 等待这两块存储在原流上的准备工作
    done = [None, None]
    scores = []
    for i, x in enumerate(chunks):
        j = i % 2
        if done[j] is not None:
            upload.wait_event(done[j])       # 上一轮已读完，才可覆盖
        with torch.cuda.stream(upload):
            slots[j].copy_(x, non_blocking=True)
            ready = upload.record_event()
        compute.wait_event(ready)            # 这一块已写完，才可读取
        scores.append(model(slots[j]))
        done[j] = compute.record_event()
    compute.synchronize()
    return scores
```

[`wait_event` 让后续排入这条流的工作等待事件](https://github.com/pytorch/pytorch/blob/v2.10.0/torch/cuda/streams.py#L46-L100)，CPU 可以继续提交下一轮。只在函数末尾等整条计算流，方便调用者安全地复用输入。若模型把输入交给其他流处理，最后一个读者也得纳入依赖。这里写的是执行顺序，图中的毫秒数来自算例。

回到开头的 Job。我会先看两张卡有没有都分到视频。如果卡在等数据，就把每段的起始帧、实际回退位置和交付帧数一起打进日志，看时间花在了等下一份任务，还是花在了重复解码。等帧到齐，再挑一张繁忙的卡，在时间线上找上传②和推理①是不是真的交叠。

## 下一次提交 Job，我会先问哪一句

如果两张卡各算一半 batch，每一步都要一起更新同一份模型，我会先考虑 [torchrun 和 DDP](https://docs.pytorch.org/docs/stable/elastic/run.html)。这时候两边的同步有算法上的理由，直接删掉等待会改变训练。若是六组互不依赖的消融，平台已经能批量排队、保存各自的日志，直接提交六个 Job 就很方便。

再换成一个[会调用工具的 Agent](./agent-rollout-loss-mask.md)。有的请求一次就答完，有的中途要[并行查三组实验](./agent-prefix-cache-tools.md#三个工具结果都配错了-为什么输入却逐字相同)，等结果回来还要把返回值和原来的调用一一配对，再接着生成。评测模型又想一直留在显存里。到了这里，能用几行 Python 决定哪一份接着去哪儿，就很有用了。

所以我会把问题问得再具体一点。**下一份工作是在提交之前就知道，还是要看上一份的结果才能决定？** 前者常常一张作业表就能写清楚。后者值得把派发逻辑写进程序里，这也是我会从 [Ray Core 的 Task 和 Actor](https://docs.ray.io/en/latest/core/index.html) 开始的地方。

---

[← Back to Articles](./)

<script setup>
import { withBase } from 'vitepress'
import RayDispatchLab from '../.vitepress/theme/components/RayDispatchLab.vue'
import RayPlacementLab from '../.vitepress/theme/components/RayPlacementLab.vue'
import RayTransferLab from '../.vitepress/theme/components/RayTransferLab.vue'
import RayHostPipelineLab from '../.vitepress/theme/components/RayHostPipelineLab.vue'
import GopSplitLab from '../.vitepress/theme/components/GopSplitLab.vue'
import PoolCpuLab from '../.vitepress/theme/components/PoolCpuLab.vue'
</script>
