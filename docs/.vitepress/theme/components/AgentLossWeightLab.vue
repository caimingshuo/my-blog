<script setup lang="ts">
import { computed, ref } from 'vue'

const count = ref(5)
const position = ref(0)
const theta = computed(() => position.value / 100)
const cases = [
  { label: '两条等长', n: 1, x: 0 },
  { label: '反向更新', n: 5, x: 0 },
  { label: '移到右边', n: 5, x: 80 },
]
const left = -1.4, right = 1.4
const px = (t: number) => 32 + (t - left) * 324 / (right - left)
const py = (v: number) => 170 - 95 * v
const softplus = (x: number) => Math.log1p(Math.exp(x))
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
const loss = (t: number, w: number) => w * softplus(2 * t) + (1 - w) * softplus(-0.8 * t)
const grad = (t: number, w: number) => 2 * w * sigmoid(2 * t) - 0.8 * (1 - w) * sigmoid(-0.8 * t)
const series = computed(() => [
  { label: '每个 token 等权', key: 'tokens', w: 1 / (count.value + 1) },
  { label: '每条轨迹等权', key: 'sequences', w: 0.5 },
].map(r => {
  const l = loss(theta.value, r.w)
  const g = grad(theta.value, r.w)
  const to = g > 0.000001 ? '← 往左' : g < -0.000001 ? '往右 →' : '停在原处'
  return { ...r, l, g, to }
}))
const curves = computed(() => [1 / (count.value + 1), 0.5].map(w =>
  Array.from({ length: 141 }, (_, i) => {
    const t = left + i * 0.02
    return px(t).toFixed(2) + ',' + py(loss(t, w)).toFixed(2)
  }).join(' ')
))
const outcome = computed(() => {
  if (count.value === 1) return '每条轨迹各占一半，两条曲线重合。'
  if (series.value[0].g * series.value[1].g < 0)
    return '同一个参数起点，两条曲线在这里一升一降。梯度下降会走向相反两侧。'
  return '两种权重给出了不同的斜率。试着把 θ 拉回 0，比较 B 有 2 格和 3 格时的方向。'
})
</script>

<template>
  <section class="weight-lab" aria-label="两种掩码损失聚合方式的损失曲线与导数">
    <div class="presets" role="group" aria-label="例子">
      <button v-for="c in cases" :key="c.label" type="button" :aria-pressed="count === c.n && position === c.x"
        @click="count = c.n; position = c.x">{{ c.label }}</button>
    </div>
    <div class="controls">
      <label>
        <span>轨迹 B 的有效格数 <b>{{ count }}</b></span>
        <input v-model.number="count" type="range" min="1" max="9" step="1" />
      </label>
      <label>
        <span>共享参数 θ <b>{{ theta.toFixed(2) }}</b></span>
        <input v-model.number="position" type="range" min="-140" max="140" step="5"
          :aria-valuetext="theta.toFixed(2)" />
      </label>
    </div>
    <div v-for="r in series" :key="r.key" class="weights" :class="r.key">
      <div class="legend"><span>{{ r.label }}</span><span>A 占 {{ (r.w * 100).toFixed(1) }}%</span></div>
      <div class="track" aria-hidden="true">
        <span class="a" :style="{ flex: r.w + ' 1 0' }">A</span>
        <span v-for="i in count" :key="i" :style="{ flex: (1-r.w)/count + ' 1 0' }">B</span>
      </div>
    </div>
    <svg class="plot" viewBox="0 0 376 205" role="img" aria-label="损失随参数变化。实线按 token 平均，虚线按轨迹平均，竖线标出当前参数">
      <g v-for="v in [0, 0.5, 1, 1.5]" :key="v">
        <line class="grid" x1="32" x2="356" :y1="py(v)" :y2="py(v)"/>
        <text x="26" :y="py(v) + 5" text-anchor="end">{{ v }}</text>
      </g>
      <text x="32" y="16">损失</text>
      <text x="373" y="194" text-anchor="end">θ</text>
      <g v-for="v in [-1, -0.5, 0, 0.5, 1]" :key="v">
        <line class="grid" :x1="px(v)" :x2="px(v)" y1="24" y2="174"/>
        <text :x="px(v)" y="194" text-anchor="middle">{{ v }}</text>
      </g>
      <line class="cursor" :x1="px(theta)" :x2="px(theta)" y1="18" y2="170"/>
      <g v-for="(r, i) in series" :key="r.key" :class="r.key">
        <polyline :points="curves[i]" fill="none"/>
        <circle :cx="px(theta)" :cy="py(r.l)" :r="i ? 3.1 : 6.8"/>
      </g>
    </svg>
    <div class="results" aria-live="polite">
      <div v-for="r in series" :key="r.key" :class="r.key">
        <div class="legend"><span>{{ r.label }}</span></div>
        <div>损失 {{ r.l.toFixed(4) }}</div>
        <div>斜率 {{ r.g > 0 ? '+' : '' }}{{ r.g.toFixed(4) }}</div>
        <b>{{ r.to }}</b>
      </div>
    </div>
    <div class="note">{{ outcome }}</div>
  </section>
</template>

<style scoped>
.weight-lab {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --line: color-mix(in srgb, var(--ink) 18%, transparent);
  color: var(--ink); font: 14px/1.6 system-ui, sans-serif; font-variant-numeric: tabular-nums;
  border: 1px solid var(--line); border-radius: 18px; padding: clamp(12px, 3vw, 24px); margin: 26px 0;
  container-type: inline-size; background: color-mix(in srgb, var(--accent) 3%, transparent);
}
.presets { display: flex; gap: 6px; flex-wrap: wrap }
.presets button {
  cursor: pointer; color: inherit; font-size: 13px; padding: 8px 4px; flex: 1 0 auto;
  border-radius: 22px; border: 1px solid var(--line);
}
.presets button[aria-pressed=true] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent) }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.controls { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin: 18px 0 6px }
.controls span, .legend { display: flex; justify-content: space-between; align-items: center }
input { display: block; width: 100%; min-width: 0; margin: 0; accent-color: var(--accent); height: 30px; cursor: pointer }
.tokens { --color: var(--accent) }
.sequences { --color: var(--ink) }
.weights { margin-top: 12px }
.legend { font-size: 13px }
.legend span:first-child::before { content: ''; display: inline-block; vertical-align: middle; width: 20px; margin-right: 6px; border-top: 3px solid var(--color) }
.sequences .legend span:first-child::before { border-top-style: dashed }
.track { display: flex; border-radius: 6px; overflow: hidden; gap: 2px; margin-top: 4px }
.track span { text-align: center; background: color-mix(in srgb, var(--ink) 8%, transparent); padding: 2px 0; font-size: 13px }
.track span.a { background: color-mix(in srgb, var(--color) 25%, transparent); font-weight: 650 }
.plot { margin: 16px auto 8px; display: block; width: 100%; max-width: 490px; overflow: visible }
.plot text { fill: currentColor; font-size: 13px }
.grid { stroke: var(--line); stroke-width: 0.8 }
.cursor { stroke: currentColor; opacity: 0.55; stroke-width: 1.25 }
polyline { stroke: var(--color); stroke-width: 3 }
.sequences polyline { stroke-dasharray: 7 4; stroke-width: 2.4 }
circle { fill: var(--color) }
.results { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-block: 1px solid var(--line); padding: 12px 0; margin: 12px 0 }
.results > div { display: grid; text-align: center; justify-items: center; line-height: 1.8 }
.results > div + div { border-left: 1px solid var(--line) }
.results b { color: var(--color); font-size: 16px }
.note { font-size: 13px; color: color-mix(in srgb, var(--ink) 78%, transparent) }
@container (max-width: 400px) {
  .presets button, .legend, .results, .track span { font-size: 12px }
  .legend span:first-child::before { width: 14px; margin-right: 3px }
  .controls { grid-template-columns: 1fr; gap: 5px; font-size: 13px }
  .plot text { font-size: 16px }
}
</style>
