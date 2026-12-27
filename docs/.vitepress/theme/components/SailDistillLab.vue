<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const temperature = ref(2)
const alpha = ref(0.2)
const scaled = ref(true)
const names = ['雨', '伞', '帆']
const colors = ['var(--sky)', 'var(--sand)', 'var(--mint)']
const format = (n: number) => (Math.abs(n) < 1e-10 ? '0.00000' : (n > 0 ? '+' : '−') + Math.abs(n).toFixed(Math.abs(n) < .000005 ? 6 : 5))
function reset() {
  alpha.value = 0.2
  temperature.value = 2
  scaled.value = true
}

function teacher(t: number) {
  const weights = [1, 25 ** (1 / t), 16 ** (1 / t)]
  const sum = weights.reduce((a, b) => a + b, 0)
  return weights.map(v => v / sum)
}
function terms(t: number, compensate: boolean) {
  const softGradient = (1 / 3 - teacher(t)[2]) / t * (compensate ? t * t : 1)
  const hard = alpha.value / 3
  const soft = (1 - alpha.value) * softGradient
  const flip = -softGradient / (1 / 3 - softGradient)
  return { hard, soft, total: hard + soft, flip }
}
const distributions = computed(() => [
  { label: '学生', probs: [1 / 3, 1 / 3, 1 / 3] },
  { label: '教师', probs: teacher(temperature.value) }
])
const current = computed(() => terms(temperature.value, scaled.value))
const x = (t: number) => 44 + 40 * (t - 1)
const y = (g: number) => 73 - g * 170
const lines = computed(() => [true, false].map(k => ({
  k, caption: k ? '乘 T²' : '不乘 T²', color: k ? 'var(--mint)' : 'var(--sand)',
  points: Array.from({ length: 141 }, (_, i) => {
    const t = 1 + i / 20
    return x(t) + ',' + y(terms(t, k).total).toFixed(3)
  }).join(' ')
})))
</script>

<template>
  <ArticleExperiment title="教师最看好「伞」，会让学生给「帆」加分吗？" hint="只更新「帆」的第一维，固定隐藏状态。图中画的是梯度，低于零线，做一次梯度下降后分数就会升高。">
    <label class="slider">温度 T<input v-model.number="temperature" type="range" min="1" max="8" step="0.1"><b>{{ temperature.toFixed(1) }}</b></label>
    <label class="slider">硬标签权重 α<input v-model.number="alpha" type="range" min="0" max="1" step="0.01"><b>{{ alpha.toFixed(2) }}</b></label>
    <div class="switches" role="group" aria-label="蒸馏项是否乘温度平方">
      <button v-for="line in lines" :key="line.caption" :aria-pressed="scaled === line.k" @click="scaled = line.k">{{ line.caption }}</button>
      <button @click="reset">重置</button>
    </div>
    <div class="dist">
      <div class="prob" v-for="d in distributions" :key="d.label">
        <span>{{ d.label }}</span>
        <div class="band">
          <span v-for="(p, i) in d.probs" :key="i" :style="{ width: p * 100 + '%', background: colors[i] }"
            :aria-label="names[i] + (100 * p).toFixed(2) + '%'">
            {{ p > .29 ? names[i] + ' ' : '' }}{{ p > .21 ? (p * 100).toFixed(1) + '%' : '' }}
          </span>
        </div>
      </div>
      <small>当前温度下，教师依次给雨、伞、帆分配 {{ distributions[1].probs.map(p => (100 * p).toFixed(2) + '%').join('、') }}</small>
    </div>
    <div class="chart">
      <div class="legend">
        <strong>「帆」的总梯度</strong>
        <span v-for="line in lines" :key="line.caption"><i :style="{ color: line.color, borderTopStyle: line.k ? 'solid' : 'dashed' }"/>{{ line.caption }}</span>
      </div>
      <svg viewBox="0 0 342 156" role="img" :aria-label="'温度 ' + temperature + ' 时，乘温度平方的总梯度 ' + format(terms(temperature, true).total) + '，不乘时 ' + format(terms(temperature, false).total)">
        <g v-for="tick in [.3, .15, 0, -.15, -.3]" :key="tick">
          <text x="37" :y="y(tick) + 4" text-anchor="end">{{ tick > 0 ? '+' : '' }}{{ tick }}</text>
          <line x1="44" x2="324" :y1="y(tick)" :y2="y(tick)" stroke="white" :opacity="tick === 0 ? .72 : .16"/>
        </g>
        <g v-for="t in 8" :key="t">
          <text :x="x(t)" y="149" text-anchor="middle">{{ t }}</text>
        </g>
        <text x="18" y="149">T</text>
        <line :x1="x(temperature)" :x2="x(temperature)" y1="8" y2="135" stroke="white" stroke-dasharray="2 3"/>
        <g v-for="line in lines" :key="line.caption" :opacity="scaled === line.k ? 1 : .68">
          <polyline :points="line.points" :stroke="line.color" fill="none" :stroke-width="scaled === line.k ? 2.8 : 1.8" :stroke-dasharray="line.k ? 'none' : '5 3'"/>
          <circle :cx="x(temperature)" :cy="y(terms(temperature, line.k).total)" :r="scaled === line.k ? 5 : 2.8"
            :fill="line.color" stroke="#132638" stroke-width="1.4"/>
        </g>
      </svg>
    </div>
    <div class="sum">
      <span>硬标签<strong>{{ format(current.hard) }}</strong></span>＋
      <span>软标签<strong>{{ format(current.soft) }}</strong></span>＝
      <span>总梯度<b>{{ format(current.total) }}</b></span>
    </div>
    <template #reading>
      当前两项在 <b>α ≈ {{ current.flip.toFixed(5) }}</b> 时抵消。
      {{ Math.abs(current.total) < 1e-10 ? '现在正好抵消。' : current.total > 0 ? '现在硬标签占上风。' : '现在软标签占上风。' }}
      学习率 0.3，走一步后「帆」的分数从 1 变到 <b>{{ (1 - 0.3 * current.total).toFixed(6) }}</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.dist{display:grid;gap:7px}
.prob{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px;align-items:center}
.prob .band{height:30px;white-space:nowrap}
.chart{background:#132638;color:#eef7ff;border-radius:12px;padding:10px 5px 4px}
.legend{display:flex;justify-content:center;gap:7px 16px;flex-wrap:wrap;padding:0 4px;font-size:12px}
.legend span{display:flex;gap:5px;align-items:center}
.legend i{display:inline-block;width:22px;border-top-width:2px}
.chart svg{display:block;margin:auto;width:100%;max-width:480px;font-size:13px;fill:#eef7ff}
.sum{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;gap:4px;text-align:center;align-items:end;font-size:13px}
.sum span{display:grid;gap:2px}
@media(max-width:430px){.legend{gap:4px 9px}.sum{font-size:12px;gap:1px}.prob .band span{font-size:11px}}
</style>
