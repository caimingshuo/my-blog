<script setup lang="ts">
import { computed, ref } from 'vue'

const batch = ref(256)
const history = ref(1024)
const budget = ref(36)
const page = ref(16)
const settings = [
  { label: '并发 M', target: batch, options: [32, 92, 128, 256, 512] },
  { label: '历史 S', target: history, options: [512, 1023, 1024, 4096] },
  { label: 'KV 池 GiB', target: budget, options: [12, 24, 36, 48] },
  { label: '每页位置', target: page, options: [16, 64] },
]
function reset() {
  batch.value = 256
  history.value = 1024
  budget.value = 36
  page.value = 16
}

const slotGiB = 36 * 4096 / 2 ** 30
const pivot = 368 * 2 ** 20 / 4096
const perRequest = computed(() => page.value * Math.ceil((history.value + 1) / page.value))
const used = computed(() => perRequest.value * batch.value * slotGiB)
const maxBatch = computed(() => Math.floor(budget.value / (perRequest.value * slotGiB)))
const old = computed(() => batch.value * history.value)
const readMiB = computed(() => old.value * 4096 / 2 ** 20)
const x = (m: number) => 44 + 51 * Math.log2(m / 16)
const y = (s: number) => 200 - 29 * Math.log2(Math.max(128, Math.min(s, 8192)) / 128)
const point = (m: number, s: number) => [x(m), y(s)].map(n => n.toFixed(2)).join(',')
const equal = [point(16, pivot / 16), point(512, pivot / 512)].join(' ')
// At each integer M, reserve one new position. Omit runs of identical page counts.
const ceiling = computed(() => {
  const maxHistory = (m: number) => Math.floor(budget.value / (slotGiB * page.value * m)) * page.value - 1
  const points: string[] = []
  for (let m = 16; m <= 512; m++) {
    const s = maxHistory(m)
    if (s > 8192 && maxHistory(m+1) > 8192) continue
    if (m > 16 && m < 512 && maxHistory(m-1) === s && s === maxHistory(m+1)) continue
    points.push(point(m,s))
  }
  return points.join(' ')
})
</script>

<template>
  <section class="lab" aria-label="比较每层历史 KV 与线性权重的读取量，估算 36 层缓存能否放下下一步">
    <div class="head"><b>再写一个位置，显存还够吗？</b><button class="reset" type="button" @click="reset">恢复默认</button></div>
    <div v-for="item in settings" :key="item.label" class="row" role="group" :aria-label="item.label">
      <span>{{ item.label }}</span>
      <button v-for="n in item.options" :key="n" type="button" :aria-pressed="item.target.value === n" @click="item.target.value = n">{{ n }}</button>
    </div>
    <svg viewBox="0 0 318 242" role="img" aria-label="横轴为并发，纵轴为每条历史长度，均为对数轴。实线两侧读量大小互换，阴影超出缓存预算。">
      <text x="44" y="14">历史 S</text>
      <g v-for="s in [128,256,512,1024,2048,4096,8192]" :key="'s' + s">
        <path :d="'M44 ' + y(s) + 'H299'" stroke="var(--hair)" />
        <text x="38" :y="y(s)+4" text-anchor="end">{{ s }}</text>
      </g>
      <g v-for="m in [16,32,64,128,256,512]" :key="m">
        <path :d="'M' + x(m) + ' 26V200'" stroke="var(--hair)" />
        <text :x="x(m)" y="218" text-anchor="middle">{{ m }}</text>
      </g>
      <text x="172" y="238" text-anchor="middle">并发 M</text>
      <polygon :points="'44,26 ' + ceiling + ' 299,26'" fill="var(--warn)" opacity=".17"/>
      <polyline :points="ceiling" stroke="var(--warn)" stroke-width="1.6" stroke-dasharray="4 3" fill="none"/>
      <polyline :points="equal" stroke="var(--ok)" stroke-width="2" fill="none"/>
      <path :d="'M44 ' + y(history) + 'H' + x(batch) + 'V200'" stroke="currentColor" opacity=".55" fill="none" stroke-dasharray="2 3"/>
      <circle :cx="x(batch)" :cy="y(history)" r="5.5" stroke="var(--ink)" stroke-width="1.6" fill="var(--accent)"/>
    </svg>
    <div class="key"><span style="color:var(--ok)">━━ 线上方旧 KV 读得多</span><span style="color:var(--warn)">┄┄ 阴影内超预算</span><span>● 当前批次</span></div>
    <div aria-live="polite">
      <div class="stats">
        <div>旧 KV 读量 · 每层<b>{{ readMiB.toFixed(2) }} MiB</b>权重的 {{ (old / pivot).toFixed(3) }} 倍</div>
        <div>本步分配后 · 36 层<b>{{ used.toFixed(3) }} GiB</b>各占 {{ perRequest / page }} 页</div>
      </div>
      <div class="summary">
        <b :style="{ color: used > budget ? 'var(--warn)' : 'var(--ok)' }">{{ used > budget ? '还缺' : '可放下，余' }} {{ Math.abs(budget-used).toFixed(4) }} GiB。</b>
        每条需 {{ history + 1 }} 个位置，分配 {{ perRequest }} 个。此池最多容纳 {{ maxBatch }} 条同长请求。
      </div>
    </div>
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
</style>
