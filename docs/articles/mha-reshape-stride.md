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

## 拼头时为什么又常见一次 contiguous

看 [nanoGPT 的注意力实现](https://github.com/karpathy/nanoGPT/blob/f08abb45bd2285627d17da16daea14dda7e7253e/model.py#L52-L74)，算完注意力，又有一行 `transpose(1, 2).contiguous().view(B, T, C)`。这里要把同一个词的各头结果拼在一起，好交给输出投影。

假设算子返回的是一个按 `[B,H,T,D]` 连续存储的张量。沿用上面的尺寸，换回 `[B,T,H,D]` 后，步长成了 `(12, 2, 6, 1)`。我想把最后两维合成四个通道，却发现读完头 0 的两个数，得跳过别的词才能到头 1。四个通道之间没有统一的步长。

[`view` 对合并相邻维有要求](https://docs.pytorch.org/docs/2.10/generated/torch.Tensor.view.html)。这里头轴步长应等于头内通道数乘通道步长，实际却是 $6\ne2\times1$。连续化把同一词的数据排到一起，`view` 就能工作了。也可以在换轴之后用 [`reshape`](https://docs.pytorch.org/docs/2.10/generated/torch.reshape.html)，它允许在需要时复制。具体内核返回的布局可能不同，如果换回来已经连续，这次 `contiguous()` 不会再搬一份。

这也给了我一个检查[融合注意力实现](./flashattention-3-and-hopper-hardware-optimization.md)的顺序。先查接口约定的轴顺序，再用带编号的输入逐项比对 `v[0,h,t]` 和 `x[0,t,2*h:2*h+2]`，最后改掉后缀，验证前缀输出。三项都过了，才去 profiler 里找哪一次拷贝值得省。要是第一行已经读到了「雨」，再快的内核也只会更快地把答案泄露出去。

---

[← Back to Articles](./)

<script setup>
import MhaStrideLab from '../.vitepress/theme/components/MhaStrideLab.vue'
</script>
