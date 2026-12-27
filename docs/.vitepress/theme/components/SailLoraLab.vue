<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const words = ['雨', '伞', '帆']
const initial = [[1, 0], [1, 1], [1, -1]]
const shared = ref(false)
const angle = ref(0)
const zero = ref(false)
const dot = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1]
const fmt = (x: number) => (Math.abs(x) < 1e-10 ? 0 : x).toFixed(3)
const pair = (v: number[]) => '(' + v.map(fmt).join(', ') + ')'

// At B = 0, dA vanishes. Only the projected row gradients enter the first SGD step.
function step(deg: number, tied: boolean) {
  const rad = deg * Math.PI / 180
  const a = zero.value ? [0, 0] : [Math.cos(rad), Math.sin(rad)]
  const grad = [[1/3, tied ? -1 : 0], [-2/3, 0], [1/3, 0]]
  const b = grad.map(g => -0.3 * dot(g, a))
  const w = initial.map((v, i) => v.map((x, j) => x + b[i] * a[j]))
  const h = tied ? w[0] : initial[0]
  const z = w.map(row => dot(row, h))
  const p = Math.exp(z[2]) / z.reduce((sum, score) => sum + Math.exp(score), 0)
  return { a, b, w, h, z, p }
}

const result = computed(() => step(angle.value, shared.value))
const x = (deg: number) => 34 + deg * 1.5
const y = (score: number) => 14 + (1 - score) * 220
const curves = computed(() => [false, true].map(tied =>
  Array.from({ length: 181 }, (_, deg) => x(deg) + ',' + y(step(deg, tied).z[2])).join(' ')
))
function preset(deg: number) {
  zero.value = deg < 0
  angle.value = Math.max(0, deg)
}
</script>

<template>
  <ArticleExperiment title="基表冻结后，沿哪个方向改「帆」？" hint="每次都从同一张三词表出发，B 从零开始，用学习率 0.3 走一步。两条曲线比较同一增量结构接在不同位置的结果。">
    <div class="switches" role="group" aria-label="增量参与哪些计算">
      <button :aria-pressed="!shared" @click="shared = false">只接输出</button>
      <button :aria-pressed="shared" @click="shared = true">查表也共享</button>
    </div>
    <div class="switches" role="group" aria-label="初始方向">
      <button :aria-pressed="!zero && angle === 0" @click="preset(0)">A 水平</button>
      <button :aria-pressed="!zero && angle === 90" @click="preset(90)">A 竖直</button>
      <button :aria-pressed="zero" @click="preset(-1)">A 也置零</button>
    </div>
    <label class="slider">A 的方向<input type="range" min="0" max="180" v-model.number="angle" @input="zero = false"><b>{{ zero ? '无' : angle + '°' }}</b></label>
    <div class="chart">
      <div class="split">
        <strong>「帆」更新后的分数</strong>
        <span><i/>只接输出</span><span><i class="solid"/>查表也共享</span>
      </div>
      <svg viewBox="0 0 326 152" role="img" :aria-label="'当前模式的分数为 ' + fmt(result.z[2])">
        <g v-for="n in [1, 0.75, 0.5]" :key="n">
          <path :d="'M34 ' + y(n) + 'h270'"/>
          <text x="27" :y="y(n)+4" text-anchor="end">{{ n }}</text>
        </g>
        <g v-for="deg in [0, 45, 90, 135, 180]" :key="deg">
          <path :d="'M' + x(deg) + ' 14v110'"/>
          <text :x="x(deg)" y="143" text-anchor="middle">{{ deg }}°</text>
        </g>
        <polyline :points="curves[1]" stroke="var(--signal)"/>
        <polyline :points="curves[0]" stroke="var(--ink)" stroke-dasharray="5 4"/>
        <g v-if="!zero">
          <path :d="'M' + x(angle) + ' 14v110'" class="cursor"/>
          <circle :cx="x(angle)" :cy="y(result.z[2])" r="5" fill="var(--sand)" stroke="var(--ink)" stroke-width="1.5"/>
        </g>
      </svg>
      <small v-if="zero">两个因子都从零开始，所有方向都停在 1，两条线重合。</small>
    </div>
    <div class="split"><span>A = {{ pair(result.a) }}</span><span>新 h = {{ pair(result.h) }}</span></div>
    <div class="rows">
      <small>词</small><small>新 B</small><small>输出有效行</small><small>分数</small>
      <template v-for="(word, i) in words" :key="word">
        <strong>{{ word }}</strong><span>{{ fmt(result.b[i]) }}</span>
        <span>{{ pair(result.w[i]) }}</span><strong>{{ fmt(result.z[i]) }}</strong>
      </template>
    </div>
    <template #reading>
      「帆」的输入行是 <b>{{ pair(shared ? result.w[2] : initial[2]) }}</b>。
      输出分数从 1 变为 <b>{{ result.z[2].toFixed(4) }}</b>，概率从 33.33% 变为 <b>{{ (result.p * 100).toFixed(2) }}%</b>。
      <template v-if="!zero && shared && angle === 90">「帆」的两行都没动，整笔分差来自「雨」。</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.chart{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;font-size:12px;color:var(--faint)}
.chart strong{color:var(--ink);font-size:14px}
.chart i{display:inline-block;vertical-align:middle;width:18px;margin-right:5px;border-top:2px dashed var(--ink)}
.chart i.solid{border-top:2px solid var(--signal)}
.chart svg{width:min(100%,475px);justify-self:center;overflow:visible}
.chart path{fill:none;stroke:var(--edge)}
.chart .cursor{stroke:var(--ink);stroke-dasharray:2 3}
.chart polyline{fill:none;stroke-width:2.2}
.chart text{font:12px system-ui,sans-serif;fill:currentColor}
.rows{display:grid;grid-template-columns:0.55fr 1fr 2.6fr 1fr;align-items:center;row-gap:4px;text-align:center;font-size:13px}
.rows>*{padding:5px 0;white-space:nowrap}
.rows>:nth-last-child(-n+4){background:var(--wash);color:var(--signal);font-weight:650}
.rows>:nth-last-child(4){border-radius:8px 0 0 8px}
.rows>:last-child{border-radius:0 8px 8px 0}
@media(max-width:480px){.rows,.rows small{font-size:12px}.chart text{font-size:14px}}
</style>
