<script setup lang="ts">
import { computed, ref } from 'vue'

const angle = ref(120)
const count = ref(2)
const fixed = (n: number) => Math.abs(n) < 0.00005 ? '0.0000' : n.toFixed(4)
const signed = (n: number) => (n >= 0.00005 ? '+' : '') + fixed(n)
const data = computed(() => {
  const theta = angle.value * Math.PI / 180
  const c = angle.value === 90 ? 0 : Math.cos(theta)
  const collinear = angle.value === 180 || angle.value === 0
  const s = collinear ? 0 : Math.sin(theta)
  const p = Math.exp(-s) / (1 + Math.exp(s) + Math.exp(-s))
  const a = count.value / 12
  const b = (4 - count.value) * p / 4
  const x = a + b * c
  const y = b * s
  const mag = Math.hypot(x, y)
  return { a, b, x, y, c, s, p, collinear, mag, share: mag / (a + b),
    dzA: -0.3 * x, dzB: -0.3 * (x * c + y * s) }
})
// Draw both contributions head-to-tail. Separate collinear arrows into parallel lanes.
const arrows = computed(() => {
  const { a, b, c, s, x, y, collinear } = data.value
  const lane = collinear ? 30 : 0
  return [
    { id: 'A', name: 'A 贡献', x0: 0, y0: -lane, dx: a, dy: 0 },
    { id: 'B', name: 'B 贡献', x0: a, y0: 0, dx: b * c, dy: b * s },
    { id: 'G', name: '合梯度', x0: 0, y0: lane, dx: x, dy: y }
  ].map(item => {
    const scale = 490
    const length = Math.hypot(item.dx, item.dy) * scale
    const degrees = Math.atan2(-item.dy, item.dx) * 180 / Math.PI
    const transform = 'translate(' + (180 + item.x0 * scale) + ' ' + (92 + item.y0) + ') rotate(' + degrees + ')'
    return { ...item, transform, length, tip: Math.min(9, length * .65) }
  })
})
function preset(deg: number, n: number) {
  angle.value = deg
  count.value = n
}
</script>

<template>
  <section class="sail-batch" aria-label="同一输出行在四个位置的梯度如何相加">
    <div class="presets">
      <button type="button" @click="preset(120, 2)">斜交 120°</button>
      <button type="button" @click="preset(180, 2)">正好抵消</button>
      <button type="button" @click="preset(180, 3)">反向升分</button>
    </div>
    <label class="angle">夹角 θ
      <input type="range" min="0" max="180" step="15" v-model.number="angle">
      <b>{{ angle }}°</b>
    </label>
    <div class="ratio" role="group" aria-label="四个位置的 A 与 B 配比">
      <span>A ∶ B</span>
      <button v-for="n in [1,2,3]" :key="n" type="button" :aria-pressed="count === n"
        @click="count = n">{{ n }} ∶ {{ 4-n }}</button>
    </div>
    <div class="plane">
      <svg viewBox="0 0 360 162" role="img" :aria-label="'合梯度为 (' + fixed(data.x) + ', ' + fixed(data.y) + ')'">
        <g class="gridlines">
          <path v-for="x in [33,82,131,180,229,278,327]" :key="x" :d="'M' + x + ' 10 V133'"/>
          <path d="M16 43H344 M16 92H344"/>
        </g>
        <g class="axes">
          <path d="M14 92H346l-5 -3 M346 92l-5 3 M180 134V9l-3 5 M180 9l3 5"/>
        </g>
        <g class="ticks" text-anchor="middle">
          <text x="82" y="151">−0.2</text>
          <text x="180" y="151">0</text>
          <text x="278" y="151">+0.2</text>
          <text x="350" y="83">x</text>
          <text x="169" y="16">y</text>
        </g>
        <g v-if="data.collinear" class="guides">
          <path :d="'M' + (180 + 490*data.a) + ' 62 v30 M' + (180 + 490*data.x) + ' 92 v30'"/>
        </g>
        <g v-for="a in arrows" :key="a.id" :class="a.id" :transform="a.transform">
          <template v-if="a.length > .001">
            <circle r="2.2" fill="currentColor"/>
            <path :d="'M0 0 H' + (a.length-a.tip*.8)" stroke="currentColor" stroke-width="3.4"/>
            <path :d="'M' + a.length + ' 0 l-' + a.tip + ' -5 v10z'" fill="currentColor"/>
          </template>
          <circle v-else r="5" fill="none" stroke-width="3" stroke="currentColor"/>
        </g>
      </svg>
      <div class="vectors">
        <div v-for="a in arrows" :key="a.id">
          <b :class="a.id">● {{ a.name }}</b>
          <span>({{ fixed(a.dx) }}, {{ fixed(a.dy) }})</span>
        </div>
      </div>
      <div class="hint">{{ data.collinear ? '三支箭头共线，分行画以免重叠。空心圆表示零向量。' : '从原点沿 A 再走 B，终点与合梯度的箭头重合。' }}</div>
    </div>
    <div class="meter">合成后保留的长度
      <div aria-hidden="true"><i :style="{width: 100*data.share+'%'}" /></div>
      <b>{{ (100*data.share).toFixed(1) }}%</b>
    </div>
    <div class="scores" aria-live="polite">
      <span>上下文</span><span>「帆」概率</span><span>分数变化</span>
      <b>A × {{ count }}</b><span>0.3333</span><strong>{{ signed(data.dzA) }}</strong>
      <b>B × {{ 4-count }}</b><span>{{ fixed(data.p) }}</span><strong>{{ signed(data.dzB) }}</strong>
    </div>
    <div class="hint">概率取自更新前。固定隐藏状态，只更新「帆」这一行，学习率为 0.3。</div>
  </section>
</template>

<style scoped>
.sail-batch {
  --a:var(--read-accent,var(--vp-c-brand-1)); --muted:var(--read-faint,var(--vp-c-text-2));
  --line:var(--read-hairline,var(--vp-c-divider)); --ink:var(--read-ink,var(--vp-c-text-1));
  --wash:color-mix(in srgb,var(--a) 9%,transparent);
  border:1px solid var(--line); border-radius:18px; padding:clamp(12px,3vw,22px);
  color:var(--ink); font:14px/1.5 system-ui,sans-serif; font-variant-numeric:tabular-nums; margin:26px 0;
}
.sail-batch button {
  border:1px solid var(--line); font:inherit; color:inherit; border-radius:8px;
  padding:4px; min-height:40px; cursor:pointer;
}
.sail-batch button:hover,.sail-batch button[aria-pressed=true] {background:var(--wash); border-color:var(--a)}
.sail-batch :is(button,input):focus-visible {outline:2px solid var(--a); outline-offset:2px}
.presets,.ratio,.vectors,.scores {display:grid; grid-template-columns:repeat(3,1fr); text-align:center; gap:6px}
.ratio {grid-template-columns:3.3em repeat(3,1fr); align-items:center}
.ratio>span {text-align:left}
.angle,.meter {display:flex; gap:9px; align-items:center; margin:12px 0}
.angle input {min-width:45px; width:0; flex:1; accent-color:var(--a); height:32px}
.angle b,.meter b {color:var(--a); text-align:right; min-width:3.8em}
.plane {margin:16px 0; background:var(--wash); padding:6px 10px 12px; border-radius:12px}
.plane svg {display:block; width:100%; max-width:500px; margin:auto}
.gridlines,.axes,.guides {fill:none; stroke:var(--muted); stroke-width:1}
.gridlines {opacity:.2; stroke-dasharray:2 4}
.axes {opacity:.6}
.guides {stroke-dasharray:3 3}
.ticks {fill:var(--muted); font:13px system-ui,sans-serif}
.A {color:color-mix(in srgb,#168cd1 74%,var(--ink))}
.B {color:color-mix(in srgb,#df7829 73%,var(--ink))}
.G {color:var(--ink)}
.vectors {font-size:13px; margin:8px 0}
.vectors span {display:block; font-family:ui-monospace,monospace; font-size:12px}
.meter>div {flex:1; height:8px; background:var(--wash); border-radius:5px; overflow:hidden}
.meter i {display:block; height:100%; background:var(--a)}
.hint,.scores>span:nth-child(-n+3) {font-size:13px; color:var(--muted)}
.scores {border-top:1px solid var(--line); padding:10px 0}
.scores strong {color:var(--a)}
@media(max-width:600px){
  .sail-batch,.hint,.scores>span:nth-child(-n+3) {font-size:12px}
  .vectors {display:flex; flex-direction:column; max-width:230px; margin:8px auto}
  .vectors>div {display:flex; justify-content:space-between; gap:3px; align-items:center}
  .vectors span {font-size:11px}
  .plane {padding:6px}
  .plane svg {overflow:visible}
}
</style>
