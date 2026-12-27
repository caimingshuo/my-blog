<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const mode = ref(0)
const levels = [
  { label: '90%', z: 1.645, alpha: .1 },
  { label: '95%', z: 1.96, alpha: .05 },
  { label: '99%', z: 2.576, alpha: .01 },
]
const level = ref(levels[1])
const target = ref(5)
const coverage = ref(25)

const required = computed(() => {
  const r = target.value / 100
  const { alpha, z } = level.value
  return Math.ceil(mode.value === 0
    ? Math.log(alpha) / Math.log1p(-r)
    : z ** 2 * (1 / (4 * r ** 2) - 1))
})
function limit(n: number) {
  const { alpha, z } = level.value
  const result = mode.value === 0
    ? -Math.expm1(Math.log(alpha) / n)
    : z / (2 * Math.sqrt(n + z ** 2))
  return (100 * result).toFixed(4) + (mode.value === 0 ? '%' : ' 个百分点')
}

const y = (prob: number) => 155 - 131 * prob
const plan = computed(() => {
  const n = required.value
  const c = coverage.value / 100
  const mean = Math.round(n / c) // Coverage choices all give integer means.
  const spread = Math.ceil(3 * Math.sqrt(n * (1 - c)) / c)
  const first = mean - spread
  const last = mean + spread
  const x = (total: number) => 39 + 266 * (total - first) / (last - first)

  // T is the input index of the nth selected item. Sum the negative
  // binomial mass in order. Use logs since c ** n can underflow.
  let logMass = n * Math.log(c)
  let probability = 0
  let atMean = 0
  let enough = 0
  let atEnough = 0
  const points: string[] = []
  for (let t = n; t <= last; t++) {
    probability += Math.exp(logMass)
    if (t === mean) atMean = probability
    if (!enough && probability >= .95) {
      enough = t
      atEnough = probability
    }
    if (t >= first) points.push(x(t).toFixed(2) + ',' + y(probability).toFixed(2))
    logMass += Math.log((1 - c) * t / (t - n + 1))
  }
  return {
    first, last, points: points.join(' '),
    marks: [
      { label: '按平均数筛', t: mean, p: atMean, x: x(mean), color: 'var(--signal)' },
      { label: '想有 95% 把握，筛', t: enough, p: atEnough, x: x(enough), color: 'var(--second)' },
    ],
  }
})
</script>

<template>
  <ArticleExperiment class="sample-plan" title="要复核多少张过线图，又得先筛多少张？"
    hint="先定风险报告的要求，再看一批新图能不能凑齐复核量。图中假设每张图独立过线，覆盖率已知。">
    <div class="switches" role="group" aria-label="风险报告的要求">
      <button v-for="(name, i) in ['零错时的单侧上限', '双侧 Wilson 半宽']" :key="i"
        type="button" :aria-pressed="mode === i" @click="mode = i">{{ name }}</button>
    </div>
    <div class="switches" role="group" aria-label="风险置信水平">
      风险置信水平
      <button v-for="l in levels" :key="l.label" type="button"
        :aria-pressed="level.label === l.label" @click="level = l">{{ l.label }}</button>
    </div>
    <div class="switches" role="group" aria-label="目标值">
      {{ mode === 0 ? '上限不超' : '半宽不超（百分点）' }}
      <button v-for="r in [2, 5, 10]" :key="r" type="button"
        :aria-pressed="target === r" @click="target = r">{{ r }}{{ mode === 0 ? '%' : '' }}</button>
    </div>
    <div class="requirement">
      复核 <b>{{ required }} 张过线图</b>
      <small>{{ mode === 0 ? '假设全对，单侧上限' : '按 z = ' + level.z + ' 计算，半宽上界' }}</small>
      <span>{{ required - 1 }} 张为 {{ limit(required - 1) }}，{{ required }} 张为 {{ limit(required) }}。</span>
    </div>
    <div class="switches" role="group" aria-label="预计过线比例">
      覆盖率
      <button v-for="c in [10, 25, 50]" :key="c" type="button"
        :aria-pressed="coverage === c" @click="coverage = c">{{ c }}%</button>
    </div>
    <svg viewBox="0 0 330 189" role="img" :aria-label="'横轴为待筛总张数，纵轴为至少有 ' + required + ' 张过线的概率'">
      <text x="39" y="13">凑齐 {{ required }} 张的概率</text>
      <g v-for="p in [0, .5, .95]" :key="p">
        <path :d="'M39 ' + y(p) + 'H305'" stroke="var(--edge)" :stroke-dasharray="p ? '4 3' : 'none'" />
        <text x="33" :y="y(p) + 4" text-anchor="end">{{ p * 100 }}%</text>
      </g>
      <polyline :points="plan.points" fill="none" stroke="currentColor" stroke-width="1.8" />
      <g v-for="mark in plan.marks" :key="mark.label">
        <path :d="'M' + mark.x + ' ' + y(mark.p) + 'V155'" :stroke="mark.color" stroke-dasharray="4 2" />
        <circle :cx="mark.x" :cy="y(mark.p)" r="4" :fill="mark.color" />
        <text :x="mark.x" y="170" text-anchor="middle" :fill="mark.color">{{ mark.t }}</text>
      </g>
      <text x="39" y="170" text-anchor="middle">{{ plan.first }}</text>
      <text x="305" y="170" text-anchor="middle">{{ plan.last }}</text>
      <text x="172" y="187" text-anchor="middle">待筛总张数</text>
    </svg>
    <template #reading>
      <div v-for="mark in plan.marks" :key="mark.label" class="split">
        <span :style="{ color: mark.color }">● {{ mark.label }} {{ mark.t }} 张</span>
        <span>凑齐概率 {{ (mark.p * 100).toFixed(2) }}%</span>
      </div>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.sample-plan { --second:color-mix(in srgb,#d66d18 70%,var(--ink)) }
.requirement { padding:12px 14px; background:var(--wash); border-radius:10px }
.requirement b { font-size:16px }
.requirement small { display:block; margin-top:4px }
.sample-plan svg { width:100%; max-width:450px; margin:auto; display:block; fill:currentColor; font:12px system-ui,sans-serif; font-variant-numeric:tabular-nums }
.sample-plan .split + .split { margin-top:6px }
</style>
