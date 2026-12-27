<script setup lang="ts">
import { computed, ref } from 'vue'

const group = ref(4)
const probability = ref(10)
const mode = ref(0)
const options = ['期望梯度', '64 次采样的标准差']
const moments = (q: number, g: number) => {
  let binom = 1
  const rows = Array.from({ length: g + 1 }, (_, k) => {
    if (k) binom = binom * (g - k + 1) / k
    const mass = binom * q ** k * (1 - q) ** (g - k)
    const c = k * (g - k) / (g * g)
    const loo = c * g / (g - 1)
    return { k, mass, loo, grpo: c / (Math.sqrt(loo) + 1e-6) }
  })
  const summarize = (field: 'loo' | 'grpo') => {
    const mean = rows.reduce((s, r) => s + r.mass * r[field], 0)
    const variance = rows.reduce((s, r) => s + r.mass * (r[field] - mean) ** 2, 0)
    return [mean, Math.sqrt(variance * g / 64)]
  }
  return { rows, silent: rows[0].mass + rows[g].mass, loo: summarize('loo'), grpo: summarize('grpo') }
}
const here = computed(() => moments(probability.value / 100, group.value))
const samples = computed(() => Array.from({ length: 101 }, (_, i) => moments(i / 100, group.value)))
const axis = computed(() => mode.value ? [0, 0.02, 0.04, 0.06, 0.08] : [0, 0.125, 0.25, 0.375, 0.5])
const px = (v: number) => 52 + 3.05 * v
const py = (v: number) => 169 - v * 146 / axis.value[4]
const metrics = [
  { key: 'grpo', label: 'GRPO' },
  { key: 'loo', label: 'RLOO' },
] as const
const polylines = computed(() => metrics.map(({ key }) =>
  samples.value.map((s, j) => px(j).toFixed(2) + ',' + py(s[key][mode.value]).toFixed(2)).join(' ')
))
const maxMass = computed(() => Math.max(...here.value.rows.map(r => r.mass)))
function pct(p: number) {
  return p < 0.0001 ? '<0.01%' : (p * 100).toFixed(2) + '%'
}
</script>

<template>
  <section class="sampling" aria-label="二项分布下 RLOO 与 GRPO 梯度的期望和标准差">
    <div class="buttons" role="group" aria-label="每组回答数">
      <button v-for="g in [2,4,8,16,32]" :key="g" type="button" :aria-pressed="group === g"
        @click="group = g">{{ g }} 份</button>
    </div>
    <label>
      <span>单次答对概率 q <b>{{ probability }}%</b></span>
      <input v-model.number="probability" type="range" min="1" max="99" step="1" :aria-valuetext="probability + '%'" />
    </label>
    <div class="legend">一组答对 K 份的概率 · 最高柱 {{ pct(maxMass) }}</div>
    <div class="masses" role="img" :aria-label="'灰柱代表全错或全对，概率合计 ' + pct(here.silent)">
      <div v-for="r in here.rows" :key="r.k" class="slot" :title="'K = ' + r.k + '，概率 ' + pct(r.mass)">
        <div :class="{ silent: !r.k || r.k === group }" :style="{ height: 100 * r.mass / maxMass + '%' }"></div>
      </div>
    </div>
    <div class="ticks" aria-hidden="true">
      <template v-for="r in here.rows" :key="r.k">
        <small v-if="r.k % Math.max(1, group / 4) === 0"
          :style="{ left: 'calc(9px + (100% - 18px) * ' + (r.k + 0.5) / (group + 1) + ')' }">{{ r.k }}</small>
      </template>
    </div>
    <div class="stats" aria-live="polite">
      <div><small>全错或全对</small><b>{{ pct(here.silent) }}</b></div>
      <div><small>有对有错的预期组数</small><b>{{ (64 / group * (1 - here.silent)).toFixed(2) }} / {{ 64 / group }}</b></div>
    </div>
    <div class="buttons" role="group" aria-label="下图纵轴">
      <button v-for="(name, i) in options" :key="name" type="button" :aria-pressed="mode === i"
        @click="mode = i">{{ name }}</button>
    </div>
    <div class="keys" aria-live="polite">
      <span v-for="m in metrics" :key="m.key" :class="m.key">
        {{ m.label }} <b>{{ here[m.key][mode].toFixed(5) }}</b>
      </span>
    </div>
    <svg viewBox="0 0 380 205" role="img" :aria-label="options[mode] + '随答对概率的变化。实线 GRPO，虚线 RLOO。'">
      <g v-for="v in axis" :key="v">
        <line class="grid" x1="52" x2="357" :y1="py(v)" :y2="py(v)"/>
        <text x="45" :y="py(v) + 5" text-anchor="end">{{ v }}</text>
      </g>
      <g v-for="v in [0,25,50,75,100]" :key="v">
        <line class="grid" :x1="px(v)" :x2="px(v)" y1="23" y2="173"/>
        <text :x="px(v)" y="193" text-anchor="middle">{{ v }}%</text>
      </g>
      <line class="cursor" :x1="px(probability)" :x2="px(probability)" y1="16" y2="169"/>
      <g v-for="(m, i) in metrics" :key="m.key" :class="m.key">
        <polyline :points="polylines[i]" fill="none"/>
        <circle :cx="px(probability)" :cy="py(here[m.key][mode])" :r="i ? 3.5 : 6"/>
      </g>
    </svg>
    <div class="legend">横轴为单次答对概率 q。{{ mode ? '把 64 份回答分成 ' + 64 / group + ' 个独立组，取组梯度均值，图中画出该均值的标准差。' : '同一道题重复采样。虚线也是真实期望奖励对 z 的导数。' }}</div>
  </section>
</template>

<style scoped>
.sampling {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --line: color-mix(in srgb, var(--ink) 18%, transparent);
  color: var(--ink); font: 14px/1.6 system-ui, sans-serif; font-variant-numeric: tabular-nums;
  border: 1px solid var(--line); border-radius: 18px; padding: clamp(12px, 3vw, 24px); margin: 26px 0;
  container-type: inline-size; background: color-mix(in srgb, var(--accent) 3%, transparent);
}
.buttons { display: flex; gap: 6px; flex-wrap: wrap }
.buttons button {
  cursor: pointer; color: inherit; font-size: 13px; padding: 8px 4px; flex: 1 0 auto;
  border-radius: 22px; border: 1px solid var(--line);
}
.buttons button[aria-pressed=true] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent) }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
label { display: grid; margin: 16px 0 8px }
label span { display: flex; align-items: center; justify-content: space-between }
input { display: block; width: 100%; margin: 0; accent-color: var(--accent); height: 30px; cursor: pointer }
.legend { color: color-mix(in srgb, var(--ink) 78%, transparent); font-size: 13px }
.masses {
  display: flex; gap: 2px; height: 76px; margin: 12px 10px 0; border-bottom: 1px solid var(--line);
  background: linear-gradient(transparent 49%, var(--line) 49%, var(--line) 50%, transparent 50%);
}
.slot { position: relative; flex: 1; display: flex; align-items: flex-end; justify-content: center }
.slot > div { background: var(--accent); width: 100%; max-width: 70px; border-radius: 3px 3px 0 0 }
.slot .silent { background: color-mix(in srgb, var(--ink) 45%, transparent) }
.ticks { position: relative; margin: 1px 0 8px; width: 100%; height: 21px }
.ticks small { position: absolute; transform: translateX(-50%); font-size: 12px }
.stats { display: grid; grid-template-columns: 2fr 3fr; padding: 10px 0; margin-bottom: 18px; text-align: center; border-block: 1px solid var(--line) }
.stats > div + div { border-left: 1px solid var(--line) }
.stats b { display: block; font: 600 18px/1.6 ui-monospace, monospace }
.stats small { font-size: 13px }
.keys { display: flex; justify-content: space-evenly; margin: 16px auto 0; gap: 8px; font-size: 13px }
.keys span::before { display: inline-block; margin-right: 4px; width: 18px; vertical-align: middle; border-top: 3px solid var(--color); content: '' }
.keys .loo::before { border-top-style: dashed }
.grpo { --color: var(--accent) }
.loo { --color: var(--ink) }
svg { display: block; width: 100%; max-width: 490px; overflow: visible; margin: 0 auto 8px }
svg text { fill: currentColor; font-size: 13px }
.grid { stroke: var(--line); stroke-width: 0.8 }
.cursor { stroke: currentColor; opacity: 0.55; stroke-width: 1.25 }
polyline { stroke: var(--color); stroke-width: 3 }
.loo polyline { stroke-dasharray: 7 4; stroke-width: 2.4 }
circle { fill: var(--color) }
@container (max-width: 400px) {
  .buttons button, .keys, .stats small, .legend { font-size: 12px }
  .stats b { font-size: 16px }
  .buttons { gap: 4px }
  .keys span::before { width: 14px }
  svg text { font-size: 16px }
}
</style>
