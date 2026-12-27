<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const advantage = ref(-1)
const tenths = ref(16)
const entropy = ref(false)
const kl = ref(false)
const r = computed(() => tenths.value / 10)
const p = computed(() => r.value / 5)
const loss = (x: number) => advantage.value < 0 ? Math.min(3, Math.max(0.8, x)) : -Math.min(1.2, x)
const knees = computed(() => advantage.value < 0 ? [0.8, 3] : [1.2])
const x = (v: number) => 33 + 70 * v
const y = (v: number) => 135 - 35 * v
const line = computed(() => [0, ...knees.value, 4.5].map(v => x(v) + ',' + y(loss(v))).join(' '))
const grads = computed(() => {
  const a = advantage.value
  const prob = p.value
  const ratio = r.value
  const active = a < 0 ? ratio > 0.8 && ratio < 3 : ratio < 1.2
  const pg = knees.value.includes(ratio) ? null : active ? -a * ratio * (1 - prob) / 5 : 0
  const h = entropy.value ? 0.1 * prob * (1 - prob) * Math.log(prob / (1 - prob)) / 5 : 0
  const k = kl.value ? 0.1 * (1 - 0.5 / prob) * (1 - prob) / 5 : 0
  return { pg, h, k, total: pg === null ? null : pg + h + k }
})
function signed(v: number | null) {
  return v === null ? '折点' : (v > 0 ? '+' : '') + v.toFixed(5)
}
</script>

<template>
  <ArticleExperiment title="第二个「7」被选中了，哪一项还在推它？" hint="横轴是概率比 r，纵轴是这格的策略损失，尚未除以 5。旧策略给「7」的概率是 20%。">
    <div class="switches" role="group" aria-label="模型写出的 7 的优势">
      <button v-for="a in [-1, 1]" :key="a" type="button" :aria-pressed="advantage === a" @click="advantage = a">优势 {{ a === -1 ? '−1' : '+1' }}</button>
    </div>
    <div class="switches" role="group" aria-label="概率比示例">
      <button v-for="v in [6,16,35]" :key="v" type="button" :aria-pressed="tenths === v" @click="tenths = v">r = {{ v/10 }}</button>
    </div>
    <label class="slider">概率比 r
      <input v-model.number="tenths" type="range" min="2" max="45" step="1" :aria-valuetext="r.toFixed(1)"/>
      <b>{{ r.toFixed(1) }}</b>
    </label>
    <svg viewBox="0 0 364 209" role="img" :aria-label="'策略损失在 r 等于 ' + knees.join(' 和 ') + ' 处转折，当前为 ' + loss(r).toFixed(1)">
      <g v-for="v in [-1,0,1,2,3]" :key="v">
        <line x1="33" x2="348" :y1="y(v)" :y2="y(v)" :class="{zero:v === 0}"/>
        <text x="24" :y="y(v)+5" text-anchor="end">{{ v }}</text>
      </g>
      <g v-for="v in [0, ...knees, 4.5]" :key="v">
        <line :x1="x(v)" :x2="x(v)" y1="20" y2="184" stroke-dasharray="4,3"/>
        <text :x="x(v)" y="202" text-anchor="middle">{{ v }}</text>
      </g>
      <polyline :points="line" fill="none"/>
      <line class="marker" :x1="x(r)" :x2="x(r)" y1="20" y2="184"/>
      <circle :cx="x(r)" :cy="y(loss(r))" r="5"/>
    </svg>
    <div class="split">
      <span>新概率 <b>{{ (p*100).toFixed(0) }}%</b></span>
      <span>这格的策略损失 <b>{{ loss(r).toFixed(1) }}</b></span>
    </div>
    <div class="switches">
      <button type="button" :aria-pressed="entropy" @click="entropy = !entropy">熵 {{ entropy ? '开' : '关' }}</button>
      <button type="button" :aria-pressed="kl" @click="kl = !kl">KL {{ kl ? '开' : '关' }}</button>
      <small>开启时系数各为 0.1</small>
    </div>
    <div>
      <small>各项对「7」的 logit 的偏导，已经除以 5</small>
      <div class="values">
        <div>策略项<b>{{ signed(grads.pg) }}</b></div>
        <div>负熵项<b>{{ signed(grads.h) }}</b></div>
        <div>KL 项<b>{{ signed(grads.k) }}</b></div>
        <div>合计<b>{{ signed(grads.total) }}</b></div>
      </div>
    </div>
    <small>其他四格的比值都取 1。普通裁剪计入 {{ (advantage < 0 ? r < 0.8 : r > 1.2) ? '1/5' : '0/5' }}，第二道裁剪计入 {{ advantage < 0 && r > 3 ? '1/5' : '0/5' }}。</small>
    <template #reading>
      工具的「7」始终不计入。模型的「7」始终占五格中的一格。
      <template v-if="grads.pg === null">这里左右斜率不同，图中不指定折点导数。</template>
      <template v-else-if="grads.pg === 0">曲线在此处是平的。{{ grads.total ? '正则项仍然会改变合计梯度。' : '此时这格的直接梯度为零。' }}</template>
      <template v-else>只看策略项，做梯度下降会{{ grads.pg > 0 ? '压低' : '抬高' }}这个 logit。</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
svg {display:block;width:100%;max-width:480px;margin:auto;overflow:visible}
svg text {fill:currentColor;font-size:14px}
svg line {stroke:var(--edge)}
svg .marker, svg .zero {stroke:currentColor;opacity:0.55}
svg polyline {stroke:var(--signal);stroke-width:3;stroke-linejoin:round}
svg circle {fill:var(--signal);stroke:var(--ink);stroke-width:1.5}
.values {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,93px),1fr));gap:8px;margin-top:6px}
.values div {border-left:2px solid var(--edge);padding-left:7px}
.values b {display:block;font:600 14px/1.7 ui-monospace,monospace}
</style>
