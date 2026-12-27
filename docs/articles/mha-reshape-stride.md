# MHA 切头少写一次 transpose，为什么能偷看下一个 token？

*Published: December 27, 2026*

给一段因果注意力写单元测试，我想做一个很简单的检查。句子开头是「下」，后面接「雨」还是「雪」，第一个位置的输出都应该一样。它还没读到第二个字。

把 `is_causal=True` 写好，检查 Q、K、V 的形状都对，再看注意力矩阵，右上角也全是零。**这时候改掉「雨」，「下」的输出居然还会变。** 怎么构造出这样的反例？

五道口纳什在[《数学基础与 PyTorch》第 6 期](https://www.bilibili.com/video/BV1RphN6DEeQ/)提出了一个更小的问题，写多头注意力（MHA）为什么先 reshape 再 permute？我拿十二个数试了一遍。下面这个反例只改 V 的一行代码，连 Q 和 K 都可以省得去算。

## 第一行只看自己，自己是谁

假设有三个位置「下、雨、了」，每个位置投影出四个数，前两个交给头 0，后两个交给头 1。这里手工指定分词，并用从零开始的编号当作 Value 的数值，方便认出它们原来放在哪里。

| 位置 | 头 0 | 头 1 |
| --- | --- | --- |
| 0 · 下 | 0，1 | 2，3 |
| 1 · 雨 | 4，5 | 6，7 |
| 2 · 了 | 8，9 | 10，11 |

[PyTorch 的 SDPA 接口](https://docs.pytorch.org/docs/2.10/generated/torch.nn.functional.scaled_dot_product_attention.html)在这个例子里按 `[batch, head, token, channel]` 读数据。要从 `[1, 3, 4]` 得到 `[1, 2, 3, 2]`，下面两行都能运行。

```python
import torch

x = torch.arange(12, dtype=torch.float32).view(1, 3, 4)
a = x.reshape(1, 3, 2, 2).transpose(1, 2)
b = x.reshape(1, 2, 3, 2)
assert a.shape == b.shape
print(a[0, 1, 0].tolist(), b[0, 1, 0].tolist())
# [2.0, 3.0] [6.0, 7.0]
```

我特意挑了头 1 的第一个位置。沿着 `b` 的读法，先给头 0 分完六个数，头 1 自然从第七个数开始。回表里一查，它拿到的是「雨」的后两个数。对于注意力算子，它们的坐标依然是头 1、位置 0。**掩码检查的是传进来的位置编号，没法替我核对那一行数据的来历。**

下面点选任意一个头里的任意一格。先盯住「下」的头 1，把「先拆再换轴」切到「直接改形状」，再切到「换轴后连续化」。留意后两次的步长和读到的数。

<MhaStrideLab />

## 同样走两步，为什么读到不同的数

记 $t$ 是位置，$h$ 是头，$c$ 是头内通道。先省略 batch，下标都从零算。我要的对应关系是

$$
V[h,t,c]=X[t,2h+c].
$$

原表每一行连续存放四个数。「往下一个词走」就要越过四个数，「换到下一个头」只要跨过两个。落到一维存储里的元素偏移就是 $4t+2h+c$。如果直接改成目标形状，按头分两大段，每段三个词，每词两个数，偏移变成了 $6h+2t+c$。

这几个系数就是 stride。读[多维张量和 einops](https://www.bilibili.com/video/BV173DrY5EAL/)里的换轴操作时，我喜欢先算一遍它们。在没有额外存储偏移的例子里，用坐标和 stride 做个内积，就知道去哪儿读。单位是张量元素，换算成字节还得乘上每个元素的大小。

| 张量 | 形状 | 步长 |
| --- | --- | --- |
| 原表 `x` | 1, 3, 4 | 12, 4, 1 |
| 只拆最后一维 | 1, 3, 2, 2 | 12, 4, 2, 1 |
| 再交换词轴和头轴 `a` | 1, 2, 3, 2 | 12, 2, 4, 1 |
| 直接改形状 `b` | 1, 2, 3, 2 | 12, 6, 2, 1 |
| `a.contiguous()` | 1, 2, 3, 2 | 12, 6, 2, 1 |

交换两个轴可以写成 `transpose(1, 2)`，也可以把新轴的完整顺序写出来，`permute(0, 2, 1, 3)`。这里两者都只改了看待原表的方式，底下那十二个数待在原处。

最后两行很容易误判。对 `a` 做[连续化](https://docs.pytorch.org/docs/2.10/generated/torch.Tensor.contiguous.html)，PyTorch 会把头 0 的六个数依次写成 `0, 1, 4, 5, 8, 9`，然后才轮到头 1。现在沿着新存储走六步，读到的恰好是 2。**两个张量连形状和步长都相同，仍然可以装着不同的数据。** 给已经错位的 `b` 补一次连续化，只会原样返回它。

## 真让注意力读一遍

接着用上面的 `x`。把所有 Q 和 K 设为零，关掉 dropout。每一行在可见位置上取平均，第一行的权重精确地是 $[1,0,0]$。我把「雨」那一行全加 100，模拟只替换了第二个词的 Value。为了能直接读出是哪一个头出了问题，先不乘输出投影。

```python
from torch.nn.functional import scaled_dot_product_attention as sdpa

def first_token(values, split):
    v = split(values)
    z = torch.zeros_like(v)
    out = sdpa(z, z, v, is_causal=True, dropout_p=0.0)
    return out[0, :, 0, :].flatten().tolist()

changed = x.clone()
changed[:, 1] += 100
for split in (
    lambda t: t.view(1, 3, 2, 2).transpose(1, 2),
    lambda t: t.view(1, 2, 3, 2),
):
    print(first_token(x, split), first_token(changed, split))
```

```text
[0.0, 1.0, 2.0, 3.0] [0.0, 1.0, 2.0, 3.0]
[0.0, 1.0, 6.0, 7.0] [0.0, 1.0, 106.0, 107.0]
```

只检查头 0 会漏掉这个错误。另一个容易让测试通过的特例是单步解码，当前投影只有一个词。把长度为 1 的轴挪到头轴两侧，上面的两种切法恰好读到相同的数。只用单步输入测过切头函数，换到整段 prefill 才发现异常，就值得拿三个位置重跑一遍。

如果训练时还有 dropout，做这个对照前要显式把它关掉。SDPA 会按收到的 `dropout_p` 参数执行丢弃。只切到模型的评估模式，调用处仍传入非零概率，两次输出就可能在输入完全相同时也不一样。

## 掩码没漏，哪几行输出还会跟着未来变

刚才只改了一个词、看了第一行。现在轮流给三个词加一个很小的量，保留每一行输出。我要画一张三行三列的表，列号 $j$ 对应改动的原词，行号 $t$ 对应观测的输出。每格写的是输入多 1，输出多多少。同一个头只看第一个通道就够了，因为我给一个词的四个通道加了相同的量。

先看默认的头 1。顶部三个 **V 槽** 按注意力实际收到的顺序列出数据来源。点「了」，第二行的变化量仍是 50，第三行却从约 33.33 跳到 66.67。回头数一数每行能看到几个「了」，就知道这两个数字怎么来的。再换到头 0，观察右上角和主对角线。

<MhaSourceLab />

这张表叫作雅可比矩阵。它和注意力权重矩阵长得很像，两张表的列却回答了不同的问题。权重矩阵里编号 2 的列问「分给槽 2 多少权重」，这里编号 2 的列问「分给原词『了』多少权重」。当两个槽都装了「了」的东西，就得把两份权重加起来。

这条规则可以从偏移量推出来。把一个头里的 $D$ 个通道看成一块。设有 $T$ 个词、$H$ 个头，原表按词连续排列。直接改形状后，头 $h$ 在槽 $s$ 里读到第 $b=hT+s$ 块。原表每词有 $H$ 块，做一次带余除法就能查回它的来历。

$$
m(h,s)=\left\lfloor \frac{hT+s}{H}\right\rfloor,
\qquad r(h,s)=(hT+s)\bmod H.
$$

商 $m$ 是原词，余数 $r$ 是原头。正确换轴时则有 $m(h,s)=s$、$r(h,s)=h$。固定 Q、K，把词 $j$ 各通道的增量记成 $\delta_j$，对第一个通道的加权和求导，得到

$$
\begin{aligned}
O_{h,t,0} &= \sum_s \alpha_{h,t,s}
  \left(X_{m(h,s),\,r(h,s)D}+\delta_{m(h,s)}\right),\\
J^h_{t,j} &= \frac{\partial O_{h,t,0}}{\partial\delta_j}
 =\sum_{s:\,m(h,s)=j}\alpha_{h,t,s}.
\end{aligned}
$$

这里的权重 $\alpha$ 和增量无关，所以图里一次加 100 也能直接乘这个导数。头 1 的三个槽按顺序来自「雨、了、了」。第二行只平均前两个槽，第三行平均全部三个槽，于是「了」分到的比例从 $1/2$ 变成 $2/3$。再选「换轴 · 无掩码」，每行都会均分给三个原词。如果自己的测试关掉掩码也没看到未来位置的影响，就得检查被扰动的输入有没有真的传到输出端。

## 让自动求导核对九个格子

接着上面的 `x` 和 `sdpa`，给每个词加一个可以单独求导的标量。让 [PyTorch 算雅可比](https://docs.pytorch.org/docs/2.10/generated/torch.autograd.functional.jacobian.html)时，函数返回两个头、每头三个输出，输入只有三个标量，得到的形状恰好是 `[2, 3, 3]`。

```python
def probe(d):
    v = (x + d[None, :, None]).reshape(1, 2, 3, 2)
    q = torch.zeros_like(v)
    return sdpa(q, q, v, is_causal=True)[0, :, :, 0]

J = torch.autograd.functional.jacobian(probe, x.new_zeros(3))
print((6 * J).round().int())  # 乘公分母，方便逐格对照
```

```text
tensor([[[6, 0, 0],
         [6, 0, 0],
         [4, 2, 0]],

        [[0, 6, 0],
         [0, 3, 3],
         [0, 2, 4]]], dtype=torch.int32)
```

头 0 值得单看。右上角全零，每一行加起来也都是 6。只看这两项，它很像一个正常的因果注意力头。可第二行对「雨」的导数为零，明明应该有一半。换句话说，它通过了「看不到明天」的测试，却没通过「能读到今天」的测试。

还有一种更隐蔽的错误。如果只在每个词内部对调两个头，上图的三列会完全正确。原因是我给四个通道加了同一个数，刻意抹去了头之间的差异。此时可以换回开头的编号输入，逐个通道查。下面的期望值直接从词的位置和通道号算出来，能抓住这种错位。

```python
for h in range(2):
    for t in range(3):
        expected = 4 * t + 2 * h + torch.arange(2, dtype=x.dtype)
        torch.testing.assert_close(a[0, h, t], expected)
```

在完整模型里改一个输入词，Q 和 K 也会变，注意力权重本身的导数会多出一项。实际排查时，我先对同一个前缀拼两段后缀，比较各层前缀隐状态。找到最早分岔的一层，再固定该层的 Q、K 单测 V。如果这时数据来源都对，就要沿 Q、K 和位置编码继续往前查。单个样本上某个导数刚好为零，只说明沿这次扰动方向没测到影响。

## 换到有缓存的解码，再核对一次行号

修好切头之后，我还想让「了」单独算一次，和整段运行的最后一行对齐。假设缓存里已经有「下、雨」，刚刚又把「了」的 K、V 接了进去。现在 Q 只剩最后一个词，K、V 仍有三个词。沿用上面 $Q=K=0$ 的设置，头 0 的首通道要对 0、4、8 求平均，答案应该是 4。

这里若照抄 `is_causal=True`，按 [PyTorch 2.10 的非方阵约定](https://docs.pytorch.org/docs/2.10/generated/torch.nn.functional.scaled_dot_product_attention.html)，掩码会对齐左上角。仅剩的这个查询被当成第 0 行，看到的就只有「下」。

| 查询 | 下 | 雨 | 了 | 首通道输出 |
| --- | ---: | ---: | ---: | ---: |
| 整段运行的末行 | 1/3 | 1/3 | 1/3 | 4 |
| 单独取一行，按左上角对齐 | 1 | 0 | 0 | 0 |
| 按缓存中的绝对位置对齐 | 1/3 | 1/3 | 1/3 | 4 |

```python
k = torch.zeros_like(a)
q = k[:, :, -1:]
past = 2
allow = torch.arange(3)[None, :] <= past + torch.arange(1)[:, None]
print(sdpa(q, k, a, is_causal=True)[0, 0, 0, 0].item())
print(sdpa(q, k, a, attn_mask=allow)[0, 0, 0, 0].item())
# 0.0
# 4.0
```

这里的布尔值 `True` 表示允许读取，假定缓存从零连续编号，没有补齐位。本例只追加一个词，三列全允许，去掉掩码也能得到 4。但如果一次追加两个词，第一个新增查询就必须屏蔽第二个新增词。把可见条件写成「键的位置不大于查询的绝对位置」，能同时覆盖这两种情况。排错时我会把这项测试和切头测试分开，避免把两种位置错误都归到 `reshape` 上。

<CachedMaskLab />

切到「缓存 1 词」，看第一个新增查询「雨」。这里把头 0 的首通道 $[0,4,8]$ 当作读数尺。按左上角对齐读到 0，按绝对位置对齐得到 2，直接放开得到 4。三种写法的输出形状相同，一次就能用数值分清漏读、正确和偷看。

## 三个词都看得见，「了」怎么还读错了

上面那张表有个盲点。把零向量转任意角度，得到的还是零。就算程序把「了」的位置写成了 0，只要掩码算对，测出来照旧是 4。我想换一组 Q、K，让位置写错时也能从输出里看出来。

先看五道口纳什的 [Sin Position Encoding 的简洁实现（RoPE 基础）](https://www.bilibili.com/video/BV1KN411p73o/)。在[他的正余弦编码笔记](https://github.com/chunhuizhang/bert_t5_gpt/blob/c8b73f6eac02fe6a548a286c52405eed1324d8c6/tutorials/sin_position_encoding.ipynb)里，位置是十行一列，通道编号 0、2、4 排成一行。两者广播，每个位置就有了三个角度。对第 $i$ 对通道，每走一个词，角度增加 $\omega_i=10000^{-2i/d}$ 弧度，这里 $d=6$。

把正弦和余弦两张表沿最后一轴叠起来，得到 $[10,3,2]$，再把后两维压成 6。把笔记里的 `stack` 改成沿第二轴叠放，展平以后形状完全一样，每一对的搭档却换了。只验第 0 行就够区分下面这两种排法。

| 叠放后再展平 | 第 0 行 |
| --- | --- |
| 每个频率各放一对 | 0，1，0，1，0，1 |
| 先放三列正弦，再放三列余弦 | 0，0，0，1，1，1 |

[原始 Transformer](https://arxiv.org/pdf/1706.03762#page=6)把位置编码加到词嵌入上。单独抽出一个频率，记 $u_t=(\sin(t\omega),\cos(t\omega))$。套一下两角差的余弦公式，就有 $u_m^\top u_n=\cos((n-m)\omega)$。要是先加上词向量，展开内积时还会有词和位置的交叉项。

从这里我沿着 [RoFormer 第 3.2 节](https://arxiv.org/pdf/2104.09864#page=4)往缓存解码多走一步。让正弦和余弦做旋转矩阵的系数。取一个二维头，记逆时针旋转 $\phi$ 的矩阵为 $R(\phi)$，对查询和键分别转过各自位置指定的角度。

$$
\begin{aligned}
\tilde q_m &= R(m\omega)q,\quad
\tilde k_n = R(n\omega)k,\\
\tilde q_m^\top\tilde k_n
&= q^\top R((n-m)\omega)k.
\end{aligned}
$$

第一支向量转置，旋转角度就取了负号。固定内容 $q,k$，两边都往后挪十个词，内积不变。下面把所有 $q,k$ 都设成 $(1,0)$，于是转完正好是 $(\cos\phi,\sin\phi)$。默认用第一对通道的 $\omega=1$，也可以拖动转角看看别的频率。

写回开头的四维张量时，还有个轴要核对。假设两头共用转角，三行角度表算出的余弦要整形成 `[1,1,3,1]`，才能沿两个头广播。假如在换轴前就旋转，输入还是 `[1,3,2,2]`，余弦就要排成 `[1,3,1,1]`。碰巧词数和头数一样时，广播错了也不会报错。

<RopePhaseLab />

缓存里存着已经转过的「下、雨」两个键。现在只处理「了」，它在新张量里是第 0 行，在整句里是第 2 行。右图把新来的 Q、K 都按第 0 行旋转，旧键原封不动。掩码始终允许它读全部三个词。

先点「雨」。原先相位差是 $1-2=-1$，漏加缓存长度后成了 $1-0=1$。余弦相同，内积都是 0.5403。再点「了」，自己对自己的内积也始终是 1。**只查最近两个键，这个错误又躲了过去。**

点回「下」。它的内积从 $\cos 2\approx-0.4161$ 跳到 1，和「了」打平了。两端分到相同的权重，拿 0、4、8 加权平均，必然又回到中点 4。正确结果约为 5.2108。刚才「雨」的内积虽然没动，它分到的权重却从 34.6% 降到了 26.5%。下面让最后一个键兼任查询，把三个内积各除以 $\sqrt 2$ 再算权重。

```python
def last_read(pos):
    angle = torch.tensor(pos, dtype=torch.float64)
    keys = torch.stack((angle.cos(), angle.sin()), dim=-1)
    weights = ((keys @ keys[-1]) / 2**0.5).softmax(dim=0)
    return (weights @ keys.new_tensor([0, 4, 8])).item()

print(round(last_read([0, 1, 2]), 4), round(last_read([0, 1, 0]), 4))
# 5.2108 4.0
```

拖动「整句起点」，两边的指针都在转，两个读数却各自不动。整句平移只能检查相对位置有没有保持。要查漏加缓存长度，得把整句末行和分段解码的同一行逐项对上，尤其别跳过缓存最远端的那个键。另一个[查 17 号和 71 号实验的例子](./agent-prefix-cache-tools.md#前-25-个位置完全相同-为什么查-71-还会读到-17)里，位置多算了 21 个，原因就出在两条请求共用的缓存对象上。

## 两张卡把数据原样送回，为什么还会偷看

刚才只要弄清「了」在整句的第几行就行。要是把它放到另一张卡上，两张卡各自都有一个第 0 行，谁来给它们排先后？

顺着五道口纳什[关于 DeepSpeed Ulysses 和 Ring Attention 的选题](https://www.bilibili.com/video/BV1tsVZzbEXh/)，我在[配套笔记](https://github.com/chunhuizhang/pytorch_distribute_tutorials/blob/e7a1f00bcbed64ddc0b99262ec749e6733ddc728/tutorials/3D-parallel/SP-%E5%BA%8F%E5%88%97%E5%B9%B6%E8%A1%8C.ipynb)里看到一对名字，`gather_seq_scatter_heads` 和 `gather_heads_scatter_seq`。把开头的「下雨了」补一个「！」，让序列和头数都能被 2 整除，正好能把这两步各走一遍。

卡 0 存「下雨」，卡 1 存「了！」。每张卡都有两个词、两个头。给每个词继续编四个号，「！」拿到 12 到 15。只跟踪头 1，卡 0 手里有 $(2,3)$ 和 $(6,7)$。不管本地怎么换轴，它都读不到「了」的 $(10,11)$。

[Ulysses 论文第 3.1 节](https://arxiv.org/pdf/2309.14509#page=4)的办法是做一次 all-to-all。两张卡各自把头 0 的数据交给卡 0，头 1 的交给卡 1，发给自己的那份留在本地。Q、K、V 都按这个规则分。省掉 batch，每张卡上的形状从 `[2 词, 2 头, 2 通道]` 变成 `[4 词, 1 头, 2 通道]`。算完注意力再反过来，前两个查询的结果回卡 0，后两个回卡 1。这样每个词又能凑齐两个头。

这么小的例子还能把跨卡的数点清楚。卡 0 给卡 1 送去的是「下雨」的头 1，每个词两个通道，算上 Q、K、V，一共送出 12 个数。回程时它负责把「了！」的头 0 的结果送给卡 1，只需送 4 个数。反方向一样。即使收发前后的元素总数相同，这次换轴也得让数据真正跨过设备边界。

记 $r$ 为原卡号，$i$ 为卡内词序，$h$ 为头号。原来卡 $r$ 上的 $V_r[i,h,c]$，现在应该在卡 $h$ 的第 $2r+i$ 行。**卡号从哪儿来，决定了这一行能看见谁。**

<UlyssesRouteLab />

点「卡 1 在前」，假设接收端把两段 Q、K、V 都拼反了，回程也按完全相反的操作拆开。头 1 的首通道排成 $[10,14,2,6]$。「下」的查询被挤到了第三行，因果掩码准它读前三个数。送回去时它仍坐在卡 0 的第一行，手里却拿着 $(10+14+2)/3=26/3$。给「了」加 100，「下」就多了 $100/3$。

有个很容易写出来的单元测试会放过这个错误。把注意力临时换成恒等函数，跑一趟收发，要求 16 个数原样回来。下面在 CPU 上用张量的第一个轴代表设备，两种拼法都能通过。再把中间一步换回 $Q=K=0$ 时的前缀平均，结果立刻分开。

```python
v4 = torch.arange(16, dtype=torch.float64).view(2, 2, 2, 2)

def gather(v, reverse):
    blocks = v.permute(2, 0, 1, 3)  # 头、原卡、卡内位置、通道
    if reverse:
        blocks = blocks.flip(1)
    return blocks.reshape(2, 4, 2)

def send_back(o, reverse):
    blocks = o.reshape(2, 2, 2, 2)
    if reverse:
        blocks = blocks.flip(1)
    return blocks.permute(1, 2, 0, 3)

for reverse in (False, True):
    v = gather(v4, reverse)
    torch.testing.assert_close(send_back(v, reverse), v4)
    o = v.cumsum(1) / torch.arange(1, 5)[None, :, None]
    print(send_back(o, reverse)[0, 0, 1, 0].item())
# 2.0
# 8.666666666666666
```

还有一个办法能把问题定位到掩码。暂时保留拼反的块，给每一行贴上原来的位置号 $p=[2,3,0,1]$。用 $p_j\le p_i$ 判断第 $i$ 个查询能否看第 $j$ 个键。「下」在第三行，这一行的允许项就从 $[1,1,1,0]$ 变成 $[0,0,1,0]$。拿同一份 V 重算，又能读到 2。把位置号也跟着拼反的好处是，拿到任意一块数据都能独立核对它的身份。

如果用[分块的 Ring Attention](https://arxiv.org/pdf/2310.01889#page=4)，可以让查询留在原卡，沿环传递 K、V 块。仍看头 1，卡 1 上的「了」在本地只能读到 10，等卡 0 的块传来，又读到 2 和 6。两个块各算一个平均数，再取平均会得到 $(10+4)/2=7$。正确答案是 6，因为第二块有两个可见词，得给它两份权重。这里所有可见分数相同，才可以直接数词。一般情形要按各块在同一尺度下的 softmax 分母加权。[分块 softmax 的四个数](./roofline-prefill-decode.md#换成-flashattention-那-1-gib-能省掉吗)可以接着试，哪怕两块一样长，直接取平均也会错。

所以我会在收发测试中间多查一项，按全局位置核对每个头拿到的 V。要是刚离开投影层时编号已经错了，那就得把检查再往前挪一步。

## 到真实的投影层里找 V

再给每一行的左边插入四个 Q 通道和四个 K 通道。这是把三次线性投影合并成一次矩阵乘法时常见的排布，假定三组等宽，顺序是整段 Q、整段 K、整段 V。现在把整张表从 0 编到 35。

```python
qkv = torch.arange(36).view(1, 3, 12)
_, _, v = qkv.chunk(3, dim=-1)
heads = v.view(1, 3, 2, 2).transpose(1, 2)
print(v.storage_offset(), heads.stride(), heads[0, 1, 0].tolist())
# 8 (36, 2, 12, 1) [10, 11]
```

这次读头 1、位置 0，要先从大表的开头走八步到 V，再加上头轴的两步。沿位置轴再迈一步则要跨十二个元素。夹在两行 V 之间的 Q 和 K，切片时都留在了原地。此时 V 整体不连续，照样能用 `view` 把最后一维拆开。

如果权重导出工具把每个头自己的 Q、K、V 排在一起，第一行就变成了 `Q0 K0 V0 Q1 K1 V1`，每段两个数。头 0 的 V 在第 4、5 号元素，按上面的 `chunk` 写法却会读到 8、9，正好是头 1 的 K。排查模型转换前后数值不一致时，最好在刚做完投影的位置就把这两组数对上。

<QkvOffsetLab />

先切到「按头交错」，再点头 0。虚框和实色分开了。接着点回头 1，两处竟然又重合了。交错后 V 的起点从 8 变成 4，头步长从 2 变成 6。偏移量恰好在头 1 处相等，$8+2=4+6=10$。换到「雨」「了」也一样，因为两种排布的行步长都是 12。**只验最后一个头，哪怕遍历所有词，也找不出这个错误。**

## 三个词打了九次分，怎么每次都在和自己比

刚才从投影层取出了 V。回头看旁边的 Q、K，我想给「雨」算一行注意力分数。假如有个层能接收两组向量，给每一对打分，设成三个输出通道，喂进去三个词，出来刚好是三行三列。可以直接给它加因果掩码吗？

五道口纳什在[用 einsum 拆解 torch.nn.Bilinear](https://www.bilibili.com/video/BV1De411X7ei/)的[配套笔记](https://github.com/chunhuizhang/llm_aigc/blob/89a15def8d7987033fdc1322d938a0202e9f1843/tutorials/nn_basics/einsum_einops/einsum_bilinear.ipynb)里写了两层循环。外层遍历 128 对输入，内层遍历 40 个输出通道。留意内层那一步，换掉的是权重矩阵，两边拿的始终是外层指定的那一对。把两层循环写成 [`einsum`](https://docs.pytorch.org/docs/2.10/generated/torch.einsum.html)，这个区别缩成了一个字母。

先把 [`Bilinear`](https://docs.pytorch.org/docs/2.10/generated/torch.nn.Bilinear.html) 的偏置关掉，列出逐行打分和全体词对打分各自需要的下标。这里 $t$ 是查询的位置，$s$ 是键的位置，$o$ 是输出通道。每个通道有一张矩阵 $A_o$。

$$
\begin{aligned}
Y_{to}&=\sum_{i,j}X_{ti}(A_o)_{ij}K_{tj},\\
S_{ts}&=\sum_{i,j}X_{ti}A_{ij}K_{sj}.
\end{aligned}
$$

第一行的两个输入共用 $t$，所以「雨」只和「雨」算。第二行给键另起一个下标 $s$，却让所有词对共用同一张矩阵。写成 $Q=XA$，第二行就成了熟悉的 $QK^\top$。

在真正的多头注意力里，假设查询和键都是把同一份四维输入右乘各自的投影矩阵得到的，不加偏置。把某个头的两张投影矩阵记成 $W_Q,W_K$，每张只有两列。先把中间两项乘起来，这个头用的双线性矩阵就是 $W_Q W_K^\top$。它虽然有四行四列，每一列却都是 $W_Q$ 那两列的线性组合，秩最多为 2。要是测试里还偷懒让两张投影矩阵一模一样，分数表就会对称。整张转置一遍也查不出错。

下面是我给「下雨了」设计的测试。从开头那张表借来头 0 的三个向量 $(0,1),(4,5),(8,9)$，把这份数各抄一遍给 $X$ 和 $K$。特意挑一张矩阵，让每个词给自己打的分全是零。

$$
A=\begin{pmatrix}0&-1\\1&0\end{pmatrix},
\quad (a,b)A=(b,-a).
$$

这样「雨」的查询是 $(5,-4)$，配上「下」的键得 $5\times0-4\times1=-4$。把两个词反过来，「下」的查询是 $(1,0)$，配「雨」却得 $+4$。只要核对一个偏离对角线的数，就能查出行列有没有写反。

<MhaBilinearLab />

盯住第二行第一列。在「所有词对」里，「雨」只看前两个键，分数为 $(-4,0)$。各除以 $\sqrt2$ 再做 softmax，「下」只分到约 5.58%，拿 0 和 4 加权，读到 3.7768。切到「对调行列」，在这两个可见的格子里只换了一个正负号，读数就变成了 0.2232。

再点「逐行算三路」。这里我故意让三个通道的权重都等于 $A$。每行都把自己和自己比了三次，九个零套上掩码，「雨」读到 2。**三种写法都给了我一张方表，主对角线也逐项相等。** 下面代码的最后一行，正好会放过这种错。

```python
X = torch.arange(12.).reshape(3, 4)[:, :2]
K = X.clone()
A = torch.tensor([[0., -1.], [1., 0.]])
m = torch.nn.Bilinear(2, 2, 3, bias=False)
with torch.no_grad():
    m.weight.copy_(A.expand_as(m.weight))

Y = m(X, K)
S = torch.einsum("ti,ij,sj->ts", X, A, K)
torch.testing.assert_close(Y, torch.einsum("ti,oij,tj->to", X, m.weight, K))
torch.testing.assert_close(S, (X @ A) @ K.T)
assert Y.shape == S.shape == S.T.shape == (3, 3)
torch.testing.assert_close(Y.diagonal(), S.diagonal())
```

我会再加一个测试。固定所有查询，只给「下」的键首维加 1。点一下图里的按钮，轮流切换三种算法。正确的表应该只有第一列动，增量正好是三个查询的首维 $1,5,9$。转置后动的是第一行，增量仍是这三个数。逐行打分也只动第一行，三个通道却只各多了 1。

要是只查掩码之后的权重，「下」只能看自己，分数变了也永远分给自己 100%。把断点往前挪到缩放和掩码之前，看这一列的三个差值，就能把键轴、查询轴和输出通道分清楚。

## 拼头时为什么又常见一次 contiguous

看 [nanoGPT 的注意力实现](https://github.com/karpathy/nanoGPT/blob/f08abb45bd2285627d17da16daea14dda7e7253e/model.py#L52-L74)，算完注意力，又有一行 `transpose(1, 2).contiguous().view(B, T, C)`。这里要把同一个词的各头结果拼在一起，好交给输出投影。

假设算子返回的是一个按 `[B,H,T,D]` 连续存储的张量。沿用上面的尺寸，换回 `[B,T,H,D]` 后，步长成了 `(12, 2, 6, 1)`。我想把最后两维合成四个通道，却发现读完头 0 的两个数，得跳过别的词才能到头 1。四个通道之间没有统一的步长。

[`view` 对合并相邻维有要求](https://docs.pytorch.org/docs/2.10/generated/torch.Tensor.view.html)。这里头轴步长应等于头内通道数乘通道步长，实际却是 $6\ne2\times1$。连续化把同一词的数据排到一起，`view` 就能工作了。也可以在换轴之后用 [`reshape`](https://docs.pytorch.org/docs/2.10/generated/torch.reshape.html)，它允许在需要时复制。具体内核返回的布局可能不同，如果换回来已经连续，这次 `contiguous()` 不会再搬一份。

这也给了我一个检查[融合注意力实现](./flashattention-3-and-hopper-hardware-optimization.md)的顺序。先查接口约定的轴顺序，再用带编号的输入逐项比对 `v[0,h,t]` 和 `x[0,t,2*h:2*h+2]`，跨卡时在收齐头的输入后再对一次全局位置，最后改掉后缀，验证前缀输出。这些都过了，才去 profiler 里找哪一次拷贝值得省。要是第一行已经读到了「雨」，再快的内核也只会更快地把答案泄露出去。

---

[← Back to Articles](./)

<script setup>
import MhaBilinearLab from '../.vitepress/theme/components/MhaBilinearLab.vue'
import RopePhaseLab from '../.vitepress/theme/components/RopePhaseLab.vue'
import UlyssesRouteLab from '../.vitepress/theme/components/UlyssesRouteLab.vue'
import MhaStrideLab from '../.vitepress/theme/components/MhaStrideLab.vue'
import MhaSourceLab from '../.vitepress/theme/components/MhaSourceLab.vue'
import QkvOffsetLab from '../.vitepress/theme/components/QkvOffsetLab.vue'
import CachedMaskLab from '../.vitepress/theme/components/CachedMaskLab.vue'
</script>
