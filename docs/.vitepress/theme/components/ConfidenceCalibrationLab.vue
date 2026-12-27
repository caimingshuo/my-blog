<script setup lang="ts">
import { computed, ref } from 'vue'

const bins = ref(1)
const threshold = ref(80)
const uniform = ref(false)
const groups = [
  { score: 55, right: 8 },
  { score: 65, right: 5 },
  { score: 85, right: 10 },
  { score: 95, right: 7 },
]
const data = computed(() => groups.flatMap(g => Array.from({ length: 10 }, (_, i) =>
  ({ score: uniform.value ? 75 : g.score, correct: Number(i < g.right) })
)))
const buckets = computed(() => {
  const width = 100 / bins.value
  return Array.from({ length: bins.value }, (_, idx) => {
    const lower = idx * width
    const upper = lower + width
    const members = data.value.filter(item => item.score > lower && item.score <= upper)
    const n = members.length
    if (!n) return { n, lower, upper, confidence: 0, accuracy: 0 }
    return { n, lower, upper,
      confidence: members.reduce((s, p) => s + p.score, 0) / n,
      accuracy: members.reduce((s, p) => s + p.correct, 0) * 100 / n
    }
  }).filter(b => b.n > 0)
})
const ece = computed(() => buckets.value.reduce(
  (total, b) => total + Math.abs(b.accuracy - b.confidence) * b.n / data.value.length, 0))
const selected = computed(() => data.value.filter(item => item.score >= threshold.value))
const right = computed(() => selected.value.reduce((s, p) => s + p.correct, 0))
const ticks = [50, 60, 70, 80, 90, 100]
const x = (v: number) => 40 + (v - 50) * 5.75
const y = (v: number) => 174 - (v - 50) * 3.1
</script>

<template>
  <section class="confidence" aria-label="同一组二选一判断的置信度校准和筛图实验">
    <div class="row">
      <b>置信度</b>
      <div class="options" role="group" aria-label="按原分数或统一分数评估">
        <button type="button" :aria-pressed="!uniform" @click="uniform=false">原分数</button>
        <button type="button" :aria-pressed="uniform" @click="uniform=true">都报 75%</button>
      </div>
    </div>
    <div class="row" style="margin-top:8px">
      <b>等宽分桶</b>
      <div class="options" role="group" aria-label="置信度分桶数">
        <button v-for="n in [1, 4, 10]" :key="n" type="button" :aria-pressed="bins === n"
          @click="bins = n">{{ n }} 桶</button>
      </div>
    </div>
    <div class="row explanation" aria-live="polite">
      <span>组内正确率 ↑</span>
      <span>{{ buckets.length }} 个非空桶 · 全部 40 张 ECE <b>{{ ece }}%</b></span>
    </div>
    <svg viewBox="0 0 354 203" role="img" aria-label="可靠性图，点到对角线的竖直距离代表每个非空桶的绝对校准误差。图后列出数值。">
      <g v-for="v in ticks" :key="v">
        <path :d="'M40 ' + y(v) + ' H327.5 M' + x(v) + ' 19 V174'" stroke="var(--hair)" fill="none" />
        <text x="32" :y="y(v)+4" text-anchor="end">{{ v }}%</text>
        <text :x="x(v)" y="193" text-anchor="middle">{{ v }}%</text>
      </g>
      <path d="M40 174 L327.5 19" stroke="currentColor" opacity=".72" stroke-width="1.35" stroke-dasharray="4 4" />
      <g v-for="b in buckets" :key="b.lower" :class="b.confidence > b.accuracy ? 'over' : 'under'">
        <line :x1="x(b.confidence)" :y1="y(b.confidence)" :x2="x(b.confidence)" :y2="y(b.accuracy)" stroke="var(--color)" stroke-width="2.5" />
        <circle :cx="x(b.confidence)" :cy="y(b.accuracy)" r="5.4" :fill="b.confidence === b.accuracy ? 'var(--accent)' : 'var(--color)'" />
      </g>
    </svg>
    <div class="axis">桶内平均置信度 →</div>
    <div class="numbers" aria-live="polite">
      <div v-for="b in buckets" :key="b.lower" :class="b.confidence > b.accuracy ? 'over' : 'under'">
        <span>({{ b.lower }}, {{ b.upper }}]%</span>
        <span>{{ b.n }} 张</span>
        <span>{{ b.confidence }}% → {{ b.accuracy }}%</span>
        <b :class="{ equal: b.confidence === b.accuracy }">{{ b.accuracy === b.confidence ? '吻合' : b.accuracy < b.confidence ? '高估' : '低估' }}</b>
      </div>
    </div>
    <div class="row threshold">
      <b>自动采用门槛</b>
      <div class="options" role="group" aria-label="自动采用门槛">
        <button v-for="value in [50, 80, 90]" :key="value" type="button"
          :aria-pressed="threshold === value" @click="threshold = value">{{ value }}%</button>
      </div>
    </div>
    <div class="stats" aria-live="polite">
      <div>自动采用<b>{{ selected.length }} / 40</b></div>
      <div>其中判错<b>{{ selected.length - right }} 张</b></div>
      <div>其中正确率<b>{{ selected.length ? right * 100 / selected.length + '%' : '无定义' }}</b></div>
    </div>
    <div v-if="uniform" class="note">40 张都给 75%，门槛只能全收或全拒。没有样本过线时，正确率没有定义。</div>
    <div class="note">上图始终统计全部样本，展示二选一胜出概率所在的 50% 至 100%。下面只统计置信度达到门槛的判断。</div>
  </section>
</template>

<style scoped>
.confidence {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --muted: var(--read-faint, var(--vp-c-text-2));
  --hair: color-mix(in srgb, var(--ink) 15%, transparent);
  margin: 28px 0; padding: clamp(12px, 3vw, 22px);
  color: var(--ink); background: color-mix(in srgb, var(--accent) 5%, transparent);
  border: 1px solid var(--hair); border-radius: 18px;
  font: 14px/1.55 system-ui, sans-serif; font-variant-numeric: tabular-nums;
}
.row, .options { display: flex; flex-wrap: wrap; align-items: center; gap: 6px }
.row { justify-content: space-between }
.options button {
  min-width: 4em; font: inherit; color: inherit; border: 1px solid var(--hair); cursor: pointer;
  padding: 6px; border-radius: 8px; background: transparent;
}
.options button[aria-pressed=true] {
  color: var(--ink); background: color-mix(in srgb, var(--accent) 16%, transparent);
  border-color: var(--accent); font-weight: 650;
}
.options button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.explanation, .note { margin-top: 14px; font-size: .93em; color: var(--muted) }
.explanation b { color: var(--accent); font-size: 1.28em }
.confidence svg { display: block; width: 100%; max-width: 510px; margin: 0 auto; overflow: visible }
.confidence text { fill: var(--muted); font: 11px system-ui, sans-serif }
.axis { text-align: center; font-size: .93em; color: var(--muted); margin-bottom: 12px }
.over { --color: color-mix(in srgb, #efa957 76%, var(--ink)) }
.under { --color: color-mix(in srgb, #4bceb6 76%, var(--ink)) }
.numbers > div {
  display: grid; grid-template-columns: 1.1fr .65fr 1.3fr .5fr; align-items: center;
  border-top: 1px solid var(--hair); gap: 4px; padding: 6px 0;
}
.numbers b { color: var(--color); text-align: right }
.numbers .equal, .stats b { color: var(--accent) }
.threshold { margin-top: 10px; padding-top: 16px; border-top: 1px solid var(--hair) }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: 14px; color: var(--muted) }
.stats b { display: block; font-size: 1.4em }
@media (max-width: 520px) {
  .confidence { font-size: 12px }
  .options { gap: 3px }
  .options button { min-width: 3.55em }
  .confidence text { font-size: 12px }
}
</style>
