<script setup lang="ts">
import { computed, ref } from 'vue'

const distance = ref(19)
const mode = ref(0)
const lifetime = ref(5)
const gap = ref(2)
const choices = ['只标末端', 'C 和末端', '只标 C']
const values = [
  { label: '新增位置', target: distance, options: [1, 8, 19, 20, 28] },
  { label: '间隔 / 分', target: gap, options: [2, 8, 70] },
  { label: 'TTL / 分', target: lifetime, options: [5, 60] },
]
function reset() {
  distance.value = 19
  mode.value = 0
  lifetime.value = 5
  gap.value = 2
}
const prefix = 9216
const suffix = 640
const standard = 2 * prefix + suffix
const rate = computed(() => lifetime.value === 5 ? 1.25 : 2)
const timeOK = computed(() => gap.value < lifetime.value)
const inRange = computed(() => distance.value < 20)
const reachable = computed(() => mode.value !== 0 || inRange.value)
const hit = computed(() => reachable.value && timeOK.value)
const read = computed(() => hit.value ? prefix : 0)
const normal = computed(() => mode.value === 2 ? suffix : 0)
const write = computed(() => prefix + suffix - read.value - normal.value)
const cost = computed(() => (prefix + write.value) * rate.value + read.value * 0.1 + normal.value)
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 })
const x = (i: number) => 15 + 6 * (i + 19)
const result = computed(() => {
  if (!timeOK.value) return '旧记录已过期。即使直接在 C 查，也得重写。'
  if (!reachable.value) return '旧记录尚在，但末端窗口只回到 C 后第 ' + (distance.value - 19) + ' 个位置。'
  if (mode.value === 2) return '直接在 C 命中。新增的 640 个 token 按普通输入计。'
  return inRange.value ? '从末端往前，第 ' + (distance.value + 1) + ' 个候选就是 C。' : '末端窗口够不到 C，第二个断点在 C 直接命中。'
})
</script>

<template>
  <section class="lab" aria-label="改变断点距离和缓存有效期，计算两次调用的输入费用">
    <div class="head"><b>回查第几个位置能看到 C？</b><button type="button" class="reset" @click="reset">恢复默认</button></div>
    <div v-for="item in values" :key="item.label" class="row" role="group" :aria-label="item.label">
      <span>{{ item.label }}</span>
      <button v-for="n in item.options" :key="n" type="button" :aria-pressed="n === item.target.value" @click="item.target.value = n">{{ n }}</button>
    </div>
    <div class="row" role="group" aria-label="第二次请求的断点">
      <button v-for="(name, i) in choices" :key="name" type="button" :aria-pressed="mode === i" @click="mode = i">{{ name }}</button>
    </div>
    <svg viewBox="0 0 312 138" role="img" aria-label="每小格为一个回查位置，虚线表示旧记录的位置。每个断点的查找范围向左延伸 20 格，彩条标出最大窗口。">
      <text :x="x(0)" y="14" text-anchor="middle">C · {{ timeOK ? '有记录' : '已过期' }}</text>
      <path :d="'M' + x(0) + ' 18V135'" stroke="currentColor" stroke-dasharray="3 3" opacity=".7"/>
      <rect v-for="i in 20 + distance" :key="i" :x="x(i-20)-2.2" y="23" width="4.4" height="16" rx="1"
        :fill="i === 20 ? (timeOK ? 'var(--ok)' : 'var(--warn)') : i > 20 ? 'var(--accent)' : 'var(--hair)'"/>
      <text x="12" y="60">从末端回查</text>
      <text x="300" y="60" text-anchor="end">{{ mode === 2 ? '未标' : 'C 在第 ' + (distance + 1) + ' 位' }}</text>
      <text x="12" y="111">从 C 回查</text>
      <text x="300" y="111" text-anchor="end">{{ mode === 0 ? '未标' : 'C 在第 1 位' }}</text>
      <g v-for="(end, i) in [distance, 0]" :key="i" :transform="'translate(0 ' + (67+51*i) + ')'">
        <path d="M12 8H300" stroke="var(--hair)"/>
        <g v-if="i === 0 ? mode !== 2 : mode !== 0">
          <rect v-for="k in 20" :key="k" :x="x(end + 1 - k)-2.4" y="0" width="4.8" height="16" rx="1" fill="var(--accent)" opacity=".45"/>
          <circle :cx="x(end)" cy="8" r="4" fill="var(--accent)"/>
          <path v-if="end < 20" :d="'M' + x(0) + ' 0 l6 8 -6 8 -6 -8Z'" :fill="timeOK ? 'var(--ok)' : 'var(--warn)'" stroke="currentColor" stroke-width=".7"/>
        </g>
      </g>
    </svg>
    <div class="key"><span>● 起点，向左最多 20 格</span><span>◆ 窗口覆盖 C</span></div>
    <div aria-live="polite">
      <div class="summary"><b :style="{ color: hit ? 'var(--ok)' : 'var(--warn)' }">{{ hit ? '命中。' : '未命中。' }}</b>{{ result }}</div>
      <div class="stats">
        <div>第二次读 / 写<b>{{ fmt(read) }} / {{ fmt(write) }}</b>普通输入 {{ fmt(normal) }} token</div>
        <div>两次合计 · 输入等价量<b>{{ fmt(cost) }}</b>比全价 {{ cost > standard ? '贵' : '省' }} {{ (100 * Math.abs(cost / standard - 1)).toFixed(1) }}%</div>
      </div>
    </div>
    <div class="foot">全价 {{ fmt(standard) }}。写入 ×{{ rate }}，读取 ×0.1。窗口展示可查范围，命中后即可停止。</div>
  </section>
</template>

<style scoped>
.lab {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --muted: var(--read-faint, var(--vp-c-text-2));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --hair: color-mix(in srgb, var(--ink) 17%, transparent);
  --ok: color-mix(in srgb, #00aa98 68%, var(--ink));
  --warn: color-mix(in srgb, #e57339 68%, var(--ink));
  margin: 28px 0; padding: clamp(12px, 3vw, 22px); color: var(--ink);
  border: 1px solid var(--hair); border-radius: 18px;
  background: color-mix(in srgb, var(--accent) 4%, transparent);
  font: 14px/1.6 system-ui, sans-serif; font-variant-numeric: tabular-nums;
}
.head, .row, .key { display:flex; align-items: center; gap: 6px }
.head { justify-content:space-between; margin-bottom:14px; flex-wrap:wrap }
.row { margin-top:6px }
.row span { flex: 0 0 6em; color:var(--muted) }
.lab button {
  flex: 1; min-width: 0; padding: 6px 2px; border-radius: 8px;
  font:inherit; color:inherit; background:transparent; border:1px solid var(--hair); cursor:pointer;
}
.lab button[aria-pressed=true] { background: color-mix(in srgb,var(--accent) 12%,transparent); border-color:var(--accent); font-weight:650 }
.lab button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.lab .reset { flex:none; color:var(--accent); padding: 3px; border:none }
.lab svg { display:block; width:100%; max-width:460px; margin:14px auto 0 }
.lab text { fill:var(--muted); font: 12px system-ui, sans-serif }
.key { flex-wrap: wrap; justify-content: center; gap: 4px 14px; font-size: .94em }
.stats { display:grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; margin-top: 16px; color:var(--muted) }
.stats > div { border-top: 1px solid var(--hair); padding-top: 10px }
.stats b { display:block; font-size:1.35em; margin:4px 0; color:var(--ink) }
.summary { margin-top:12px; color:var(--ink) }
@media (max-width:520px) {
  .lab { font-size:12px }
  .row { gap:3px }
  .row span { flex-basis:5.25em }
  .stats { gap:8px }
}
.foot { color:var(--muted); font-size:.93em; margin-top:12px }
.stats b { font-size:1.22em }
</style>
