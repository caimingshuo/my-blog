<script setup lang="ts">
import { computed, ref } from 'vue'

const rows = ref(256)
const tflops = ref(400)
const bandwidth = ref(2)
const history = ref(1024)
const settings = [
  { label: '新位置数', value: rows, options: [1, 32, 128, 256, 512] },
  { label: 'TFLOP/s', value: tflops, options: [200, 400, 800] },
  { label: '带宽 TB/s', value: bandwidth, options: [1, 2, 4] },
  { label: '历史长度', value: history, options: [128, 1024, 8192] },
]

function reset() {
  rows.value = 256
  tflops.value = 400
  bandwidth.value = 2
  history.value = 1024
}

const d = 4096
const ridge = computed(() => tflops.value / bandwidth.value)
const crossRows = computed(() => Math.ceil(ridge.value * d / (d - 2 * ridge.value)))
// Both axes cover 2^-1 to 2^10. P is in TFLOP/s and H in TB/s.
const x = (v: number) => 36 + (Math.log2(v) + 1) * 28
const y = (v: number) => 170 - (Math.log2(v) + 1) * 14
const ticks = [1, 4, 16, 64, 256, 1024]
const points = computed(() => [
  { label: 'Q 投影', bytes: 2 * d * (d + 2 * rows.value), ops: 2 * rows.value * d * d },
  { label: '历史 KV', bytes: rows.value * history.value * 4096, ops: 4 * rows.value * history.value * d }
].map(({ label, ops, bytes }) => {
  const ai = ops / bytes
  const math = ops / (tflops.value * 1e6)
  const io = bytes / (bandwidth.value * 1e6)
  return {
    label, ai, math, io,
    limit: Math.max(math, io),
    memory: bytes / 2 ** 20,
    rate: Math.min(ai * bandwidth.value, tflops.value),
  }
}))
function fmt(n: number) {
  if (n < 0.01) return (n * 1000).toFixed(2) + ' ns'
  return n >= 1000 ? (n / 1000).toFixed(2) + ' ms' : n.toFixed(2) + ' μs'
}
</script>

<template>
  <section class="roof" aria-label="单层 Q 投影与历史注意力的 Roofline 计算器">
    <div class="top"><b>Qwen3-8B · 单层估算</b><button type="button" class="reset" @click="reset">恢复默认</button></div>
    <div v-for="group in settings" :key="group.label" role="group" class="setting" :aria-label="group.label">
      <span>{{ group.label }}</span>
      <button v-for="n in group.options" :key="n" type="button"
        :aria-pressed="n === group.value.value" @click="group.value.value = n">{{ n }}</button>
    </div>
    <div class="plot-head"><span>上界 · TFLOP/s</span><span>拐点 {{ ridge }} FLOP/byte</span></div>
    <svg viewBox="0 0 366 196" role="img" aria-label="理论吞吐上界，圆点为 Q 投影，菱形为历史注意力。数值见下方。">
      <g v-for="n in ticks" :key="n">
        <path :d="'M36 ' + y(n) + 'H344M' + x(n) + ' 16V170'" stroke="var(--hair)" fill="none" />
        <text :x="x(n)" y="187" text-anchor="middle">{{ n }}</text>
        <text x="30" :y="y(n) + 3.5" text-anchor="end">{{ n }}</text>
      </g>
      <path :d="'M'+x(ridge)+' '+y(tflops)+'V170'" stroke="currentColor" opacity=".55" stroke-dasharray="3 4" />
      <polyline :points="[x(.5),y(.5*bandwidth),x(ridge),y(tflops),344,y(tflops)].join(' ')"
        fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
      <circle :cx="x(points[0].ai)" :cy="y(points[0].rate)" r="5.5" class="q" />
      <path d="M 0 -6.5 L 6.5 0 0 6.5 -6.5 0 Z" :transform="'translate('+x(points[1].ai)+' '+y(points[1].rate)+')'" class="kv" />
    </svg>
    <div class="axis">算术强度 · FLOP/byte（双对数轴）</div>
    <div class="metrics" aria-live="polite">
      <div v-for="(p, i) in points" :key="p.label" :class="i ? 'kv' : 'q'">
        <b>{{ i ? '◆' : '●' }} {{ p.label }} · {{ p.math > p.io ? '算力' : '带宽' }}受限</b>
        <div class="limit">{{ fmt(p.limit) }}</div>
        <div>计算 {{ fmt(p.math) }}</div>
        <div>搬运 {{ fmt(p.io) }}</div>
        <div>{{ p.memory.toFixed(p.memory % 1 ? 3 : 0) }} MiB</div>
        <div>{{ p.ai.toFixed(2) }} FLOP/byte</div>
      </div>
    </div>
    <div class="note" aria-live="polite">Q 投影需要合并到 <b>{{ crossRows }} 行</b> 才能达到当前拐点。历史长度 {{ history }} 时，{{ rows }} 条请求共需读旧 KV <b>{{ (points[1].memory * 36 / 1024).toFixed(3) }} GiB</b>（36 层合计）。</div>
    <div class="note">大字为各项时间下界。Q 投影适用于两组请求，历史 KV 只计 Decode 读旧位置和对应乘加。未计当前步注意力、其他算子和调度。</div>
  </section>
</template>

<style scoped>
.roof {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --muted: var(--read-faint, var(--vp-c-text-2));
  --hair: color-mix(in srgb, var(--ink) 15%, transparent);
  margin: 28px 0; padding: clamp(12px, 3vw, 22px);
  color: var(--ink); background: color-mix(in srgb, var(--accent) 5%, transparent);
  border: 1px solid var(--hair); border-radius: 18px;
  font: 14px/1.55 system-ui, sans-serif; font-variant-numeric: tabular-nums;
}
.top, .setting, .plot-head { display: flex; gap: 6px; align-items: center }
.top, .plot-head { justify-content: space-between }
.top { margin-bottom: 12px }
.setting { margin-top: 6px }
.setting span { flex: 0 0 6em; color: var(--muted) }
.roof button {
  padding: 6px 2px; min-width: 0; flex: 1; cursor: pointer; font: inherit; color: inherit;
  border: 1px solid var(--hair); border-radius: 8px; background: transparent;
}
.roof button[aria-pressed=true] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 15%, transparent); font-weight: 700 }
.roof button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.roof .reset { flex: none; padding: 4px 8px; border: none; color: var(--accent) }
.plot-head, .axis, .note { font-size: .92em; color: var(--muted) }
.plot-head { margin-top: 18px }
.roof svg { display: block; width: 100%; max-width: 540px; margin: 0 auto; overflow: visible }
.roof text { fill: var(--muted); font: 10.5px system-ui, sans-serif }
.axis { text-align: center; margin-bottom: 16px }
.q { --dot: var(--accent); fill: var(--dot) }
.kv { --dot: color-mix(in srgb, #4bceb6 70%, var(--ink)); fill: var(--dot) }
.roof circle, .roof path.kv { stroke: var(--read-surface, #1a1b23); stroke-width: 1.4 }
.metrics { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; color: var(--muted) }
.metrics > div { padding-top: 10px; border-top: 2px solid var(--dot) }
.metrics b { color: var(--dot) }
.limit { font-size: 1.42em; font-weight: 650; margin: 4px 0; color: var(--ink) }
.note { margin-top: 12px }
.note b { color: var(--ink) }
.plot-head { flex-wrap:wrap }
@media (max-width: 520px) {
  .roof { font-size: 12px }
  .setting { gap: 3px }
  .setting span { flex-basis: 5em }
  .metrics { gap: 8px }
  .roof text { font-size: 11px }
}
</style>
