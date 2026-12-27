<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const chance = ref(80)
const mode = ref(0)
const modes = [
  { label: '当前样本', note: '按当前策略抽取，固定抽到的答案，直接对 K3 求导。' },
  { label: '旧日志', note: '从正确率为 50% 的旧策略取样，直接对 K3 求导。' },
  { label: '旧日志乘权重', note: '旧样本乘上当前概率除以旧概率，权重的分子也参与求导。' },
]
const fixed = (x: number) => x.toFixed(5)
const signed = (x: number) => (x > 0 ? '+' : '') + fixed(x)
const data = computed(() => {
  const q = chance.value / 100
  const rows = [42, 41].map((answer, i) => {
    const current = i === 0 ? q : 1 - q
    const sample = mode.value === 0 ? current : 0.5
    const weight = mode.value === 2 ? current / sample : 1
    const score = i === 0 ? 1 - q : -q
    const logRatio = Math.log(0.5 / current)
    const k3 = Math.expm1(logRatio) - logRatio
    const direct = -Math.expm1(logRatio) * score
    const extra = mode.value === 2 ? k3 * score : 0
    return { answer, sample, weight, value: sample * weight * k3, grad: sample * weight * (direct + extra) }
  })
  const dropped = rows.reduce((sum, row) => sum + row.sample ** 3 * row.grad, 0)
  const mixed = 1 - rows[0].sample ** 4 - rows[1].sample ** 4
  const reverse = q * Math.log(2 * q) + (1 - q) * Math.log(2 * (1 - q))
  const reverseGrad = q * (1 - q) * Math.log(q / (1 - q))
  const forward = -0.5 * Math.log(4 * q * (1 - q))
  const forwardGrad = q - 0.5
  const totals = [
    { label: '样本期望', value: rows[0].value + rows[1].value, grad: rows[0].grad + rows[1].grad },
    { label: '反向 KL', value: reverse, grad: reverseGrad },
    { label: '正向 KL', value: forward, grad: forwardGrad }
  ]
  // Shared scale within each panel, including all three estimators at this q.
  const maxValue = Math.max(0.01, reverse, forward, 0.25 / (q * (1 - q)) - 1 - forward)
  const maxGrad = Math.max(0.01, Math.abs(reverseGrad), Math.abs(forwardGrad),
    0.5 * Math.abs(q - 0.5) * ((1 - q) / q + q / (1 - q)))
  return { rows, totals, maxValue, maxGrad, mixed, dropped, filtered: (totals[0].grad - dropped) / mixed }
})
</script>

<template>
  <ArticleExperiment title="同一行 K3，数值和导数各自对上了谁？" hint="只比较一个位置的 KL 惩罚，系数为 1。参考策略与旧策略都给 42 一半概率，始终固定。">
    <label class="slider">当前答对率
      <input type="range" min="5" max="95" step="1" v-model.number="chance" :aria-valuetext="chance + '%'">
      <b>{{ chance }}%</b>
    </label>
    <div class="switches" role="group" aria-label="采样和求导方式">
      <button v-for="(m,i) in modes" :key="m.label" type="button" :aria-pressed="i === mode" @click="mode = i">{{ m.label }}</button>
    </div>
    <small>{{ modes[mode].note }}</small>
    <div class="answers">
      <div class="band" aria-hidden="true">
        <span :style="{ width: 100 * data.rows[0].sample + '%', background: 'var(--sky)' }"></span>
        <span :style="{ width: 100 * data.rows[1].sample + '%', background: 'var(--sand)' }"></span>
      </div>
      <div v-for="row in data.rows" :key="row.answer" class="answer">
        <strong>{{ row.answer }} · {{ Math.round(100 * row.sample) }}%</strong>
        <span>权重 {{ row.weight.toFixed(2) }}</span>
        <span>值 {{ fixed(row.value) }}</span>
        <span>导数 {{ signed(row.grad) }}</span>
      </div>
      <small>色带表示抽到两种答案的机会。每行的值和导数已经乘过抽样概率，两行相加得到样本期望。</small>
    </div>
    <div class="panel">
      <strong>数值 · 从零往右</strong>
      <div v-for="(r,i) in data.totals" :key="r.label" class="meter">
        <span>{{ r.label }}</span>
        <span class="track"><i :class="{ estimate:i === 0 }" :style="{ width: 100 * r.value / data.maxValue + '%' }"></i></span>
        <span>{{ fixed(r.value) }}</span>
      </div>
    </div>
    <div class="panel">
      <strong>对 z 的导数 · 中线为零，左负右正</strong>
      <div v-for="(r,i) in data.totals" :key="r.label" class="meter">
        <span>{{ r.label }}</span>
        <span class="track signed">
          <i :class="{ estimate:i === 0 }" :style="{ left: 50 + Math.min(0,50 * r.grad / data.maxGrad) + '%', width: 50 * Math.abs(r.grad) / data.maxGrad + '%' }"></i>
        </span>
        <span>{{ signed(r.grad) }}</span>
      </div>
    </div>
    <div class="panel">
      <strong>如果每四份一组，扔掉同分组</strong>
      <div class="band" aria-hidden="true">
        <span :style="{ width: 100 * data.mixed + '%', background: 'var(--mint)' }"></span>
      </div>
      <small>绿色占 {{ (100 * data.mixed).toFixed(2) }}%，是能留下的组。斜纹里的同分组对原平均导数贡献 {{ signed(data.dropped) }}。只在留下的组内平均，导数变为 <b>{{ signed(data.filtered) }}</b>。</small>
    </div>
    <template #reading>
      <template v-if="chance === 50">当前策略和参考策略重合，数值和导数都等于零。拖动答对率，让两个分布分开。</template>
      <template v-else-if="mode === 0">数值等于反向 KL。固定答案直接反传，平均导数等于正向 KL 的导数。要得到反向 KL 的导数，还差 <b>{{ signed(data.totals[1].grad - data.totals[0].grad) }}</b>。</template>
      <template v-else-if="mode === 1">换成旧日志，答对和答错各占一半，数值和平均导数都偏离了反向 KL 的结果。</template>
      <template v-else>让权重一起求导，数值和平均导数都对上了反向 KL。这里仅有一次选择，两种答案都有机会被旧策略抽到。</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.answers,.panel {display:grid;gap:8px}
.answer {display:grid;gap:4px 12px;grid-template-columns:repeat(2,minmax(0,1fr));font-size:13px}
.answer strong::before {content:'';display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;background:var(--sky)}
.answer + .answer strong::before {background:var(--sand)}
.panel {padding-top:12px;border-top:1px solid var(--edge)}
.meter {display:grid;grid-template-columns:4.6em minmax(0,1fr) 5.3em;gap:5px;align-items:center;font-size:13px}
.meter span:last-child {text-align:right}
.track {display:block;position:relative;border-radius:3px;background:var(--edge);height:13px}
.track i {display:block;position:absolute;height:100%;border-radius:3px;background:var(--faint)}
.track .estimate {background:var(--signal)}
.signed::after {content:'';position:absolute;top:-3px;bottom:-3px;left:50%;width:1px;background:var(--ink)}
@media(min-width:800px){.answer {grid-template-columns:repeat(4,minmax(0,1fr))}}
</style>
