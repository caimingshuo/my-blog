<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

// pool_cpu_probe.py, CPython 3.13.9 / Apple M5 Pro, GIL enabled.
// Each [worker, start ms, end ms, thread CPU ms] belongs to one real run.
const samples = {
  wait: [
    { wall:312.386, cpu:0.107, runs:[309.441,311.174,312.386,312.563,314.013],
      trace:[[0,0.054,101.075,0.015],[0,101.1,121.121,0.018],[0,121.146,141.162,0.012],[0,141.178,226.209,0.02],[0,226.27,260.266,0.02],[0,260.305,312.308,0.022]] },
    { wall:175.005, cpu:0.086, runs:[171.72,172.119,175.005,175.827,178.266],
      trace:[[0,0.035,99.937,0.013],[1,0.045,20.07,0.018],[1,20.085,40.106,0.019],[1,40.114,125.126,0.01],[0,99.952,136.968,0.01],[1,125.138,174.952,0.016]] },
    { wall:175.914, cpu:0.128, runs:[171.502,175.121,175.914,176.703,177.994],
      trace:[[0,0.364,100.5,0.021],[1,0.375,20.4,0.018],[1,20.556,40.583,0.021],[1,40.777,125.692,0.024],[0,100.743,137.772,0.02],[1,125.884,175.277,0.025]] }
  ],
  pixels: [
    { wall:262.8, cpu:262.529, runs:[262.032,262.693,262.8,262.803,270.193],
      trace:[[0,0.026,87.764,87.692],[0,87.772,102.523,14.73],[0,102.526,117.07,14.527],[0,117.074,189.573,72.443],[0,189.58,218.994,29.388],[0,218.997,262.779,43.748]] },
    { wall:263.645, cpu:263.494, runs:[261.661,262.517,263.645,264.789,264.959],
      trace:[[0,0.029,168.695,87.626],[1,12.204,40.246,15.479],[1,40.265,67.654,14.816],[1,67.667,221.449,72.432],[0,168.71,216.106,28.659],[0,216.116,263.632,44.482]] },
    { wall:154.769, cpu:281.288, runs:[153.316,153.694,154.769,157.168,157.298],
      trace:[[0,0.156,94.701,94.503],[1,0.164,15.727,15.56],[1,15.751,31.396,15.637],[1,31.431,108.228,76.772],[0,94.756,127.2,32.436],[1,108.27,154.668,46.38]] }
  ],
  zlib: [
    { wall:250.443, cpu:250.136, runs:[249.553,250.199,250.443,250.461,252.75],
      trace:[[0,0.031,83.666,83.569],[0,83.678,97.458,13.771],[0,97.463,111.305,13.826],[0,111.311,180.778,69.404],[0,180.789,208.644,27.847],[0,208.652,250.41,41.718]] },
    { wall:146.105, cpu:261.492, runs:[144.39,145.418,146.105,146.671,149.256],
      trace:[[0,0.034,86.679,86.612],[1,0.053,14.729,14.661],[1,14.733,29.463,14.726],[1,29.465,102.191,72.684],[0,86.687,115.746,29.041],[1,102.197,146.081,43.768]] },
    { wall:146.634, cpu:264.345, runs:[145.744,146.438,146.634,146.826,147.157],
      trace:[[0,0.141,88.914,88.726],[1,0.147,14.961,14.813],[1,15.001,29.649,14.648],[1,29.675,103.62,73.884],[0,88.985,118.402,29.411],[1,103.671,146.546,42.863]] }
  ]
}
type Job = keyof typeof samples
const kinds: { key:Job, label:string, note:string }[] = [
  {key:'wait',label:'等待',note:'每单位请求休眠 16 ms。等待能并发，几乎不消耗工作线程的 CPU 时间。'},
  {key:'pixels',label:'逐像素计数',note:'每单位用 Python 逐个判断 1 MiB 中的字节是否至少为 128。'},
  {key:'zlib',label:'zlib 压缩',note:'每单位用 zlib 压缩同一块 1 MiB 数据。压缩期间可以释放 GIL。'}
]
const kind = ref<Job>('pixels')
const focus = ref(0)
const names = ['单线程','双线程','双进程']
const labels = 'ABCDEF'
const rows = computed(() => samples[kind.value].map((r,i) => {
  const [lane,start,end,cpu] = r.trace[focus.value]
  return { ...r, name:names[i], cores:r.cpu/r.wall, speed:samples[kind.value][0].wall/r.wall,
    lanes:i===0 ? 1 : 2, active:{lane,elapsed:end-start,cpu} }
}))
const scale = 320
const pct = (v:number) => (100 * v / scale) + '%'
</script>

<template>
  <ArticleExperiment title="两条时间线重叠了，用了几个核？"
    hint="同一列代表同一时刻。彩条表示函数已开始、还没返回，斜纹表示没有任务在执行。下方的紫条按实际消耗的 CPU 时间计算。">
    <div class="switches">
      <button v-for="item in kinds" :key="item.key" :aria-pressed="kind===item.key" @click="kind=item.key">{{ item.label }}</button>
    </div>
    <small>{{ kinds.find(x => x.key===kind)?.note }} 以下每一行取五次整批用时居中的那一次。</small>
    <div class="switches jobs">
      <span>跟踪</span>
      <button v-for="(letter,i) in labels" :key="letter" :aria-pressed="focus===i" @click="focus=i">{{ letter }}</button>
    </div>
    <div class="plots">
      <small class="split"><span>0</span><span>80</span><span>160</span><span>240</span><span>320 ms</span></small>
      <div v-for="r in rows" :key="r.name" class="pool">
        <div class="split"><strong>{{ r.name }}</strong><span>{{ r.wall.toFixed(1) }} ms · {{ r.speed.toFixed(2) }} 倍速</span></div>
        <div v-for="lid in r.lanes" :key="lid" class="line" aria-hidden="true">
          <template v-for="([slot,begin,end],i) in r.trace" :key="i">
            <span v-if="slot===lid-1" :class="{selected:i===focus}" :style="{left:pct(begin),width:pct(end-begin)}">{{ labels[i] }}</span>
          </template>
        </div>
        <div class="ratio">
          <div><i :style="{width:r.cores*50+'%'}"></i></div>
          <span>{{ r.cores < .01 ? '＜0.01' : r.cores.toFixed(2) }} 核</span>
        </div>
        <small>{{ labels[focus] }} 历时 {{ r.active.elapsed.toFixed(1) }} ms，CPU 用时 {{ r.active.cpu.toFixed(2) }} ms</small>
      </div>
    </div>
    <details>
      <summary>查看每组五次整批用时（ms）</summary>
      <div v-for="r in rows" :key="r.name">{{ r.name }} · {{ r.runs.map(x=>x.toFixed(1)).join(' / ') }}</div>
    </details>
    <template #reading>
      双线程合计消耗 <b>{{ rows[1].cpu.toFixed(2) }} ms</b> 的 CPU 时间，除以整批 {{ rows[1].wall.toFixed(2) }} ms，
      平均占用约 {{ rows[1].cores.toFixed(4) }} 个核。
      <template v-if="kind==='pixels'">双进程把整批用时降到 <b>{{ rows[2].wall.toFixed(1) }} ms</b>。双线程时再看 A，条带中间还夹着等另一个线程的时间。</template>
      <template v-else-if="kind==='wait'">两种并发方案都缩短了等待，工作线程消耗的 CPU 时间都很少。</template>
      <template v-else>两种并发方案都能动用一个以上的核。这里的倍速只和单线程压缩比较。</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
@media(max-width:420px){
  .article-experiment .jobs{display:grid;grid-template-columns:auto repeat(6,minmax(0,1fr));gap:4px}
  .jobs button{min-width:0;padding:6px 0}
}
.plots,.pool{display:grid;gap:5px}
.pool+.pool{margin-top:10px}
.line{position:relative;height:21px;border-radius:4px;background:var(--hatch)}
.line span{position:absolute;top:0;box-sizing:border-box;display:grid;place-items:center;height:100%;border-right:1px solid var(--dark);background:var(--sky);color:var(--dark);font:600 10px/1 system-ui}
.line span:nth-child(even){background:var(--mint)}
.line span.selected{background:var(--sand);box-shadow:inset 0 0 0 1px var(--dark)}
.ratio{display:grid;grid-template-columns:1fr auto;align-items:center;gap:10px;font-size:12px}
.ratio div{height:7px;position:relative;background:var(--wash);border-radius:3px}
.ratio div:after{content:"";position:absolute;left:50%;top:-2px;height:11px;border-right:1px solid var(--faint)}
.ratio i{display:block;height:100%;background:var(--signal);border-radius:3px}
details{font-size:12px;color:var(--faint)}
summary{cursor:pointer}
</style>
