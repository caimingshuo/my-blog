<script setup lang="ts">
import { computed, ref } from 'vue'

const temp = ref(1)
const rule = ref(0)
const rules = ['≥ 80%', '≥ 90%', '前 20 张', '全部']
const rows = [
  { c: 0.95, errors: 3 },
  { c: 0.85, errors: 0 },
  { c: 0.65, errors: 5 },
  { c: 0.55, errors: 2 },
]
const pct = (x: number) => (100 * x).toFixed(1) + '%'
const scores = computed(() => rows.map(({c, errors}) => {
  const q = 1 / (1 + Math.pow((1 - c) / c, 1 / temp.value))
  const brier = errors * q * q + (10 - errors) * (1 - q) ** 2
  const nll = -errors * Math.log1p(-q) - (10 - errors) * Math.log(q)
  return { c, q, brier, nll }
}))
const loss = computed(() => ({
  brier: scores.value.reduce((s, r) => s + r.brier, 0) / 40,
  nll: scores.value.reduce((s, r) => s + r.nll, 0) / 40,
}))
const cut = computed(() => [0.8, 0.9, null, null][rule.value])
const selected = computed(() => rule.value === 2 ? 2 : scores.value.filter(r => r.q >= (cut.value ?? 0)).length)
const curve = rows.map((_, i) => {
  const n = 10 * (i + 1)
  const errors = rows.slice(0, i + 1).reduce((s, r) => s + r.errors, 0)
  const risk = errors / n
  const z = 1.96
  const center = (risk + z*z/(2*n)) / (1 + z*z/n)
  const half = (z / (1 + z*z/n)) * Math.sqrt(risk * (1-risk)/n + z*z/(4*n*n))
  return { n, errors, risk, lo: center-half, hi: center+half }
})
const active = computed(() => curve[selected.value - 1])
const x = (n: number) => 40 + n * 5.9
const y = (p: number) => 152 - 185*p
const coords = curve.map(p => [x(p.n), y(p.risk)].join(',')).join(' ')
const sx = (q: number) => 45 + 374*(q - .5)
</script>

<template>
  <section class="lab" aria-label="演示给二选一置信度做温度缩放后的风险与覆盖率">
    <div class="head"><b>换一把评分尺，谁会被送去复核？</b><button class="reset" type="button" @click="temp = 1; rule = 0">恢复默认</button></div>
    <div class="row" role="group" aria-label="温度">
      <span>温度 T</span>
      <button v-for="t in [.5, 1, 1.25, 2, 3]" :key="t" type="button" @click="temp=t" :aria-pressed="temp===t">{{ t }}</button>
    </div>
    <div class="row" role="group" aria-label="自动采用规则">
      <button v-for="(label, i) in rules" :key="i" type="button" @click="rule=i" :aria-pressed="rule===i">{{ label }}</button>
    </div>
    <div class="panels">
      <div>
        <svg viewBox="0 0 308 193" role="img" aria-label="四组分别显示原置信度与变换后的分数，虚线为固定门槛。每组十张。">
          <text x="3" y="14">原分</text><text x="152" y="14" text-anchor="middle">每组 10 张</text><text x="304" y="14" text-anchor="end">新分</text>
          <path v-if="cut" :d="'M'+sx(cut)+' 23V161'" stroke="var(--warn)" stroke-width="1.8" stroke-dasharray="4 3"/>
          <g v-for="(row, i) in scores" :key="row.c" :transform="'translate(0 ' + (39+36*i) + ')'" :style="{'--dot': i < selected ? 'var(--ok)' : 'var(--muted)'}">
            <text x="3" y="4">{{ Math.round(row.c*100) }}%</text>
            <path d="M45 0H232" stroke="var(--hair)"/>
            <path :d="'M'+sx(row.c)+' 0H'+sx(row.q)" stroke="var(--dot)" stroke-width="2.5"/>
            <circle :cx="sx(row.c)" cy="0" r="5" fill="none" stroke="var(--dot)" stroke-width="1.5"/>
            <circle :cx="sx(row.q)" cy="0" r="3.7" fill="var(--dot)"/>
            <text x="304" y="4" text-anchor="end" :style="{ fill: 'var(--dot)', fontWeight: i < selected ? 700 : 400 }">{{ pct(row.q) }}</text>
          </g>
          <text x="45" y="181" text-anchor="middle">50%</text>
          <text x="232" y="181" text-anchor="middle">100%</text>
        </svg>
        <div class="key">○ 原分　● 新分　<span style="color:var(--ok)">绿色为自动采用</span></div>
      </div>
      <div>
        <svg viewBox="0 0 308 193" role="img" aria-label="横轴为自动采用比例，纵轴为其中的错误率。竖线表示逐点 Wilson 区间。空心圆圈出当前选择。">
          <text x="40" y="14">错误率</text>
          <g v-for="v in [0,.2,.4,.6]" :key="v">
            <path :d="'M40 '+y(v)+'H288'" stroke="var(--hair)"/>
            <text x="35" :y="y(v)+4" text-anchor="end">{{ Math.round(v*100) }}%</text>
          </g>
          <polyline :points="coords" fill="none" stroke="var(--accent)" stroke-width="2"/>
          <g v-for="p in curve" :key="p.n">
            <path :d="'M-5 0H5M0 0V'+(y(p.lo)-y(p.hi))+'m-5 0h10'" :transform="'translate('+x(p.n)+' '+y(p.hi)+')'" stroke="currentColor" opacity=".65" fill="none"/>
            <circle :cx="x(p.n)" :cy="y(p.risk)" r="4" fill="var(--accent)"/>
            <text :x="x(p.n)" y="181" text-anchor="middle">{{ p.n*2.5 }}%</text>
          </g>
          <circle v-if="active" :cx="x(active.n)" :cy="y(active.risk)" r="8" fill="none" stroke="var(--ok)" stroke-width="2.3"/>
          <text x="40" y="181" text-anchor="middle">0%</text>
        </svg>
        <div class="key">覆盖率 →　竖线为 95% Wilson 区间</div>
      </div>
    </div>
    <div aria-live="polite">
      <div class="stats">
        <div>全部 40 张 · Brier<b>{{ loss.brier.toFixed(4) }}</b>平均负对数似然 {{ loss.nll.toFixed(4) }}</div>
        <div>自动采用 {{ selected*10 }} 张 · 留给人 {{ 40-selected*10 }} 张<b>{{ active ? '错 ' + active.errors + ' 张' : '未采用' }}</b>风险 {{ active ? pct(active.risk) : '无定义' }}</div>
      </div>
      <div class="summary" v-if="active">覆盖率 {{ pct(active.n/40) }}。此点的错误率区间约为 {{ pct(active.lo) }} 至 {{ pct(active.hi) }}。</div>
      <div class="summary" v-else>没有判断过线，风险的分母是 0。换成「前 20 张」再比较。</div>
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
.panels { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%, 254px),1fr)); gap:8px }
.lab text { font-size:13px }
.stats b { font-size:1.3em }
</style>
