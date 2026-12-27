<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const k = ref(7)
const temperature = ref(1)
const counts = computed(() => [15 - k.value, 5, 10, k.value])
const margins = [.55, .65, .85, .95].map(c => Math.log(c / (1 - c)))
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
const chooseTen = [1, 10, 45, 120, 210, 252, 210, 120, 45, 10, 1]
const high = computed(() => sigmoid(margins[3] / temperature.value))
const probabilities = computed(() => chooseTen.map((n, i) =>
  n * high.value ** i * (1 - high.value) ** (10 - i)
))

function logLikelihood(t: number) {
  return margins.reduce((sum, m, i) =>
    sum - (10 - counts.value[i]) * m / t - 10 * Math.log1p(Math.exp(-m / t)), 0)
}
function slope(beta: number) {
  return margins.reduce((s, m, i) => s + m * (counts.value[i] - 10 * sigmoid(beta * m)), 0)
}
const fit = computed(() => {
  // At all five settings the root in inverse temperature lies between 0 and 2.
  let lo = 0, hi = 2
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2
    if (slope(mid) > 0) lo = mid
    else hi = mid
  }
  const t = 2 / (lo + hi)
  return { t, logL: logLikelihood(t) }
})
const relative = (t: number) => Math.exp(logLikelihood(t) - fit.value.logL)
const tiny = (x: number) => x < .0001 ? x.toExponential(2) : x.toFixed(4)
const percent = (x: number) => (100 * x).toFixed(2) + '%'
const xCount = (i: number) => 39 + 22 * i
const xTemp = (t: number) => 38 + (t - .5) * 220 / 3.5
const y = (v: number) => 135 - 118 * v
const curve = computed(() => Array.from({length: 351}, (_, i) => {
  const t = .5 + i / 100
  return xTemp(t).toFixed(2) + ',' + y(relative(t)).toFixed(2)
}).join(' '))
</script>

<template>
  <ArticleExperiment class="likelihood" title="同样答对 30 张，该升温还是降温？"
    hint="先拖动温度看概率柱，再调整 95% 组的答对数看似然峰。每次只在 55% 和 95% 两组之间交换对错。">
    <div class="split">
      <div class="switches" role="group" aria-label="95% 组答对张数">
        95% 组答对
        <button type="button" v-for="n in [6, 7, 8, 9, 10]" :key="n" :aria-pressed="k === n" @click="k = n">{{ n }}</button>
      </div>
      <button type="button" @click="k = 7; temperature = 1">恢复默认</button>
    </div>
    <div class="groups" aria-label="各组答对数">
      <div v-for="(n, i) in counts" :key="i">
        <small>{{ [55,65,85,95][i] }}% 组</small>
        <div class="dots" aria-hidden="true">
          <span v-for="j in 10" :key="j" :class="{correct: j <= n}"></span>
        </div>
        <span>对 {{ n }} 张</span>
      </div>
    </div>
    <label class="slider">温度 T
      <input type="range" min="0.5" max="4" step="0.01" v-model.number="temperature" />
      <b>{{ temperature.toFixed(2) }}</b>
    </label>
    <div class="charts">
      <div>
        <strong>固定温度，95% 组能对几张？</strong>
        <svg viewBox="0 0 278 164" role="img" :aria-label="'十张中每张答对概率为 ' + percent(high) + '，恰好答对 ' + k + ' 张的概率为 ' + tiny(probabilities[k])">
          <g v-for="p in [0, .5, 1]" :key="p">
            <path :d="'M28 ' + y(p) + ' H270'" stroke="var(--edge)" />
            <text x="23" :y="y(p) + 4" text-anchor="end">{{ p }}</text>
          </g>
          <g v-for="(p, i) in probabilities" :key="i">
            <rect :x="xCount(i) - 8" :y="y(p)" width="16" :height="118 * p" :fill="i === k ? 'var(--signal)' : 'var(--sky)'"/>
            <text :x="xCount(i)" y="155" text-anchor="middle" :class="{selected: i === k}">{{ i }}</text>
          </g>
          <path :d="'M' + xCount(k) + ' ' + (y(probabilities[k]) - 3) + 'l-4 -7h8z'" fill="var(--signal)"/>
        </svg>
        <small>每张答对的概率为 {{ percent(high) }}。横轴为答对张数，恰好对 {{ k }} 张的概率为 <b>{{ tiny(probabilities[k]) }}</b>。</small>
      </div>
      <div>
        <strong>固定 40 张的对错，哪个 T 更合适？</strong>
        <svg viewBox="0 0 278 164" role="img" :aria-label="'相对似然曲线，峰顶温度为 ' + fit.t.toFixed(3) + '，当前温度的相对似然为 ' + tiny(relative(temperature))">
          <g v-for="v in [0, .5, 1]" :key="v">
            <path :d="'M28 ' + y(v) + ' H270'" stroke="var(--edge)" />
            <text x="23" :y="y(v) + 4" text-anchor="end">{{ v }}</text>
          </g>
          <text v-for="t in [.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]" :key="t" :x="xTemp(t)" y="155" text-anchor="middle">{{ t }}</text>
          <polyline :points="curve" fill="none" stroke="currentColor" stroke-width="2"/>
          <path :d="'M' + xTemp(fit.t) + ' 17V135'" stroke="currentColor" stroke-dasharray="3 3"/>
          <circle :cx="xTemp(fit.t)" cy="17" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
          <circle :cx="xTemp(temperature)" :cy="y(relative(temperature))" r="4.5" fill="var(--signal)"/>
        </svg>
        <small>横轴为温度，空心圈标出峰顶 <b>T = {{ fit.t.toFixed(3) }}</b>。实心点的相对似然为 <b>{{ tiny(relative(temperature)) }}</b>。</small>
      </div>
    </div>
    <template #reading>
      原分数的平均值和准确率都是 75%。按当前对错分布拟合，需<b>{{ fit.t > 1 ? '升温' : '降温' }}</b>，平均负对数似然从原温度的 {{ (-logLikelihood(1) / 40).toFixed(4) }} 降到 {{ (-fit.logL / 40).toFixed(4) }}。拟合后原 95% 组报 {{ percent(sigmoid(margins[3] / fit.t)) }}，实际对了 {{ k }} 张。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.groups { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; text-align:center }
.dots { margin:5px auto; max-width:105px; display:grid; gap:3px; grid-template-columns:repeat(5,minmax(0,1fr)) }
.dots span { aspect-ratio:1; border-radius:3px; background:var(--hatch); border:1px solid var(--edge) }
.dots .correct { background:var(--mint) }
.slider b { min-width:3em; text-align:right }
.charts { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,254px),1fr)); gap:16px }
.charts strong { font-size:13px }
.charts svg { display:block; width:100%; max-width:365px; margin:6px auto }
.charts text { font:13px system-ui,sans-serif; fill:var(--faint) }
.charts .selected { font-weight:700; fill:var(--signal) }
@media(max-width:430px) {
  .likelihood .switches { gap:4px }
  .likelihood .switches button { padding:6px 4px; min-width:30px }
  .groups { gap:5px; font-size:12px }
  .dots { gap:2px }
}
</style>
