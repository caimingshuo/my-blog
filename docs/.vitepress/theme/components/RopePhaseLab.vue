<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const tokens = ['下', '雨', '了']
const index = ref(0)
const start = ref(0)
const omega = ref(1)
const unit = (angle: number) => ({ x: Math.cos(angle), y: Math.sin(angle) })
const fixed = (n: number) => (Math.abs(n) < 0.00005 ? 0 : n).toFixed(4)
const percent = (n: number) => (100 * n).toFixed(1) + '%'

function query(usePast: boolean) {
  const m = start.value + (usePast ? 2 : 0)
  const q = unit(m * omega.value)
  const keys = [start.value, start.value + 1, m].map((n, i) => {
    const k = unit(n * omega.value)
    const dot = q.x * k.x + q.y * k.y
    return { n, i, k, dot, exp: Math.exp(dot / Math.SQRT2) }
  })
  const sum = keys.reduce((s, key) => s + key.exp, 0)
  const row = keys.map(key => ({ ...key, prob: key.exp / sum }))
  const pick = row[index.value]
  const projection = { x: pick.dot * q.x, y: pick.dot * q.y }
  const phase = (pick.n - m) * omega.value
  const arc = phase === 0 ? '' : [
    'M', .32 * q.x, .32 * q.y, 'A .32 .32 0', Math.abs(phase) > Math.PI ? 1 : 0,
    phase > 0 ? 1 : 0, .32 * pick.k.x, .32 * pick.k.y
  ].join(' ')
  const out = row.reduce((s, key) => s + 4 * key.i * key.prob, 0)
  return { title: usePast ? '按整句位置' : '漏加缓存长度', m, q, row, pick, projection, phase, arc, out }
}
const pair = computed(() => [query(true), query(false)])
function reset() {
  index.value = 0
  start.value = 0
  omega.value = 1
}
</script>

<template>
  <ArticleExperiment title="「了」读哪一个键时，内积会露馅？" hint="两个圆里都是单位向量。青色箭头是「了」的 Q，橙色圆点是所选词的 K。白色方块把 K 投影到 Q 所在的直线上。">
    <div class="switches" role="group" aria-label="选择观察的键">
      <small>观察 K</small>
      <button v-for="(token, i) in tokens" :key="token" :aria-pressed="index === i" @click="index = i">{{ token }}</button>
      <button @click="reset">重置</button>
    </div>
    <label class="slider">每步转角 ω<input type="range" v-model.number="omega" min="0" max="1.6" step=".01"><b>{{ omega.toFixed(2) }} 弧度</b></label>
    <label class="slider">整句起点<input type="range" v-model.number="start" min="0" max="12" step="1"><b>{{ start }}</b></label>
    <div class="compare">
      <div v-for="run in pair" :key="run.title" class="reading">
        <strong>{{ run.title }}</strong>
        <small>Q 位置 {{ run.m }} · K 位置 {{ run.pick.n }}</small>
        <svg viewBox="-56 -56 112 112" role="img" :aria-label="run.title + '，了与' + tokens[index] + '的内积 ' + fixed(run.pick.dot)">
          <circle r="43" stroke="#849dab" stroke-width=".6" fill="none"/>
          <path d="M-51 0H51M0 -51V51" stroke="#7f96ab" stroke-width=".5"/>
          <path v-for="t in 24" :key="t" d="M43 0h-2" stroke="#adc3d7" stroke-width=".7" :transform="'rotate(' + (t * 15) + ')'"/>
          <g transform="scale(43,-43)">
            <path v-if="run.arc" :d="run.arc" stroke="#f3e19e" stroke-width=".025" fill="none"/>
            <line :x1="-run.q.x" :y1="-run.q.y" :x2="run.q.x" :y2="run.q.y" stroke="#80dfcf" stroke-width=".015" stroke-dasharray=".05 .04" />
            <line :x2="run.pick.k.x" :y2="run.pick.k.y" stroke="#ffc07c" stroke-width=".048" />
            <line :x1="run.projection.x" :y1="run.projection.y" :x2="run.pick.k.x" :y2="run.pick.k.y" stroke="#fff" stroke-dasharray=".055 .055" stroke-width=".018"/>
            <g :transform="'rotate(' + (run.m * omega * 180 / Math.PI) + ')'">
              <path d="M0 0H.91" stroke="#80dfcf" stroke-width=".042"/>
              <path d="M1 0L.82 .092L.82 -.092Z" fill="#80dfcf"/>
            </g>
            <circle :cx="run.pick.k.x" :cy="run.pick.k.y" r=".087" fill="#172a3d" stroke="#ffc07c" stroke-width=".052"/>
            <rect :x="run.projection.x - .043" :y="run.projection.y - .043" width=".086" height=".086" fill="white"/>
          </g>
        </svg>
        <small>相位差 {{ run.phase.toFixed(2) }} 弧度</small>
        <span>内积 <b>{{ fixed(run.pick.dot) }}</b></span>
      </div>
    </div>
    <small>读「了」这一行 · 上面是内积，色条是除以 √2 再做 softmax 的权重</small>
    <div class="scores">
      <small>键</small><small v-for="run in pair" :key="run.title">{{ run.title }}</small>
      <template v-for="(token, i) in tokens" :key="token">
        <button :aria-pressed="index === i" @click="index = i">{{ token }}</button>
        <div v-for="run in pair" :key="run.title" :class="{ picked: i === index }">
          <span>{{ fixed(run.row[i].dot) }}</span>
          <div class="track"><span :style="{ width: percent(run.row[i].prob) }"/><strong>{{ percent(run.row[i].prob) }}</strong></div>
        </div>
      </template>
    </div>
    <template #reading>
      沿用 V 的首通道 0、4、8，整句运行读到 <b>{{ fixed(pair[0].out) }}</b>，漏加缓存长度读到 <b>{{ fixed(pair[1].out) }}</b>。
      {{ omega === 0 ? '没有旋转，两个写法都回到简单平均。' : index === 0 ? '缓存里的「下」和新来的「了」在右图被分到了同一个位置。' : index === 1 ? '相位差一正一负，余弦相同。留意分母里「下」那一项。' : '新增的 Q 和 K 一起错位，自身的内积仍是 1。' }}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.reading{display:grid;justify-items:center;gap:2px}
.reading svg{width:100%;max-width:185px;margin:5px 0;background:#172a3d;border-radius:14px}
.scores{display:grid;grid-template-columns:auto repeat(2,minmax(0,1fr));text-align:center;align-items:center;gap:6px 12px;font-size:13px}
.track{display:grid;position:relative;background:color-mix(in srgb,var(--ink) 6%,transparent);border-radius:4px;overflow:hidden}
.track span{position:absolute;height:100%;background:color-mix(in srgb,var(--signal) 22%,transparent)}
.picked .track span{background:color-mix(in srgb,var(--signal) 44%,transparent)}
.track strong{position:relative;font-size:12px}
@media(max-width:430px){.compare,.scores{gap:5px}.reading small{font-size:11px}}
</style>
