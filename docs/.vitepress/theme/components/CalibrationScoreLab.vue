<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const original = [55, 65, 85, 95]
const correct = [8, 5, 10, 7]
const presets = [
  { label: '原分数', values: original },
  { label: '都报 75%', values: [75, 75, 75, 75] },
  { label: '按组报正确率', values: correct.map(n => n * 10) },
  { label: '都报 100%', values: [100, 100, 100, 100] }
]
const scores = ref([...original])
const selected = ref(3)
const rate = computed(() => correct[selected.value] / 10)
const q = computed(() => scores.value[selected.value] / 100)
const mae = (v: number) => rate.value * (1 - v) + (1 - rate.value) * v
const brier = (v: number) => rate.value * (1 - v) ** 2 + (1 - rate.value) * v ** 2

// Keep integer percentages as keys. Merging equal forecasts changes both
// terms of the decomposition, even though every label stays fixed.
const groups = computed(() => {
  const merged = new Map<number, { n: number, right: number }>()
  scores.value.forEach((score, i) => {
    const g = merged.get(score) ?? { n: 0, right: 0 }
    g.n += 10
    g.right += correct[i]
    merged.set(score, g)
  })
  return Array.from(merged, ([score, { n, right }]) => ({
    score, n, right, accuracy: right / n, gap: score / 100 - right / n
  }))
})
const summary = computed(() => {
  let ece = 0, resolution = 0, reliability = 0, absolute = 0
  for (const g of groups.value) {
    const weight = g.n / 40
    ece += weight * Math.abs(g.gap)
    resolution += weight * (g.accuracy - .75) ** 2
    reliability += weight * g.gap ** 2
    absolute += (g.right * (1 - g.score / 100) + (g.n - g.right) * g.score / 100) / 40
  }
  return { ece, resolution, reliability, absolute, brier: .1875 - resolution + reliability }
})
const ticks = [0, .25, .5, .75, 1]
const x = (v: number) => 41 + 212 * v
const y = (v: number) => 157 - 140 * v
const curve = computed(() => Array.from({ length: 101 }, (_, i) =>
  x(i / 100).toFixed(2) + ',' + y(brier(i / 100)).toFixed(2)
).join(' '))
</script>

<template>
  <ArticleExperiment class="score" title="要少挨罚，这十张该报多少分？"
    hint="点一档调它的报分。曲线始终只算选中的十张，散点图把全部 40 张按新分数重新分组。">
    <div class="switches" role="group" aria-label="同时改四档报分">
      <button type="button" v-for="preset in presets" :key="preset.label"
        :aria-pressed="preset.values.every((v, i) => v === scores[i])"
        @click="scores = [...preset.values]">{{ preset.label }}</button>
    </div>
    <div class="selector" role="group" aria-label="选一档单独调分">
      <button type="button" v-for="(n, i) in correct" :key="i" :aria-pressed="selected === i" @click="selected = i">
        <small>原 {{ original[i] }}%</small>
        <span>对 {{ n }} 张</span>
        <b>{{ scores[i] }}%</b>
      </button>
    </div>
    <label class="slider">原 {{ original[selected] }}% 档改报
      <input type="range" min="0" max="100" step="1" v-model.number="scores[selected]">
      <b>{{ scores[selected] }}%</b>
    </label>
    <div class="plots">
      <div>
        <strong>这 10 张的平均损失</strong>
        <svg viewBox="0 0 276 188" role="img"
          :aria-label="'报 ' + scores[selected] + '% 时，MAE 为 ' + mae(q).toFixed(4) + '，Brier 为 ' + brier(q).toFixed(4)">
          <g v-for="t in ticks" :key="t">
            <path :d="'M41 ' + y(t) + 'H253'" stroke="var(--edge)" />
            <text x="34" :y="y(t)+4" text-anchor="end">{{ t }}</text>
            <text :x="x(t)" y="179" text-anchor="middle">{{ t * 100 }}%</text>
          </g>
          <path :d="'M' + x(q) + ' 17V157'" stroke="currentColor" stroke-dasharray="3 3" />
          <line :x1="x(0)" :x2="x(1)" :y1="y(mae(0))" :y2="y(mae(1))" stroke="var(--linear)" stroke-width="2.3"/>
          <polyline :points="curve" stroke="var(--signal)" stroke-width="2.3" fill="none" />
          <circle :cx="x(rate)" :cy="y(brier(rate))" r="7" stroke="var(--signal)" stroke-width="1.4" fill="none" />
          <rect :x="x(q)-5" :y="y(mae(q))-5" width="10" height="10" fill="var(--linear)" />
          <circle :cx="x(q)" :cy="y(brier(q))" r="3.5" fill="var(--signal)" />
        </svg>
        <div class="split values"><span>■ MAE {{ mae(q).toFixed(4) }}</span><b>● Brier {{ brier(q).toFixed(4) }}</b></div>
        <small>横轴为报分。空心圈在 {{ rate * 100 }}%，此处 Brier 最低。{{ rate === .5 ? 'MAE 全程不变。' : 'MAE 在 100% 最低。' }}</small>
      </div>
      <div>
        <strong>全部 40 张合成 {{ groups.length }} 组</strong>
        <svg viewBox="0 0 276 188" role="img"
          :aria-label="groups.map(g => '报 ' + g.score + '% 的 ' + g.n + ' 张中对了 ' + g.right + ' 张').join('，')">
          <g v-for="t in ticks" :key="t">
            <path :d="'M41 ' + y(t) + 'H253'" stroke="var(--edge)" />
            <text x="34" :y="y(t)+4" text-anchor="end">{{ t * 100 }}%</text>
            <text :x="x(t)" y="179" text-anchor="middle">{{ t * 100 }}%</text>
          </g>
          <path d="M41 157L253 17" stroke="currentColor" stroke-dasharray="4 4" />
          <g v-for="g in groups" :key="g.score">
            <line :x1="x(g.score / 100)" :x2="x(g.score / 100)" :y1="y(g.score / 100)" :y2="y(g.accuracy)" stroke="var(--linear)" stroke-width="2.5" />
            <circle :cx="x(g.score / 100)" :cy="y(g.accuracy)" :r="6 * Math.sqrt(g.n / 10)"
              :fill="g.score === scores[selected] ? 'var(--signal)' : 'var(--ink)'">
              <title>报 {{ g.score }}% 的 {{ g.n }} 张里对了 {{ g.right }} 张</title>
            </circle>
          </g>
        </svg>
        <div class="split values"><span>同分分组</span><b>ECE {{ (summary.ece * 100).toFixed(2) }}%</b></div>
        <small>横轴为报分，纵轴为正确率。点的面积对应张数，竖线表示偏差。</small>
      </div>
    </div>
    <template #reading>
      全部 40 张的 MAE 为 {{ summary.absolute.toFixed(4) }}，Brier 为 <b>{{ summary.brier.toFixed(4) }}</b>。
      <div class="pieces">
        <div><small>不确定性</small>0.1875</div>
        <div><small>减分辨率 D</small>− {{ summary.resolution.toFixed(4) }}</div>
        <div><small>加校准误差 C</small>+ {{ summary.reliability.toFixed(4) }}</div>
      </div>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.score { --linear:color-mix(in srgb,#e9813e 70%,var(--ink)) }
.selector { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px }
.selector button { padding:7px 2px; display:grid; gap:3px; justify-items:center }
.selector b { font-size:17px }
.slider b { min-width:3em; text-align:right }
.plots { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,248px),1fr)); gap:16px }
.plots svg { display:block; width:100%; max-width:360px; margin:6px auto }
.plots text { fill:var(--faint); font:12px system-ui,sans-serif }
.values { font-size:13px; margin-bottom:6px }
.values span { color:var(--linear) }
.pieces { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px; margin-top:12px; text-align:center; font-weight:600 }
.pieces small { display:block; margin-bottom:3px; font-weight:400 }
@media (max-width:420px) {
  .selector { gap:4px }
  .selector button, .selector small, .pieces small { font-size:11px }
  .selector b { font-size:14px }
  .score .slider { gap:5px; font-size:12px }
  .values { font-size:12px }
}
</style>
