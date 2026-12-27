<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const words = ['下', '雨', '了']
const modes = ['所有词对', '对调行列', '逐行算三路']
const mode = ref(0)
const changed = ref(false)
const row = ref(1)
const col = ref(0)
const axis = computed(() => mode.value === 2 ? ['路 0', '路 1', '路 2'] : words)
const values = [0, 4, 8]

function cell(i: number, j: number) {
  const t = mode.value === 1 ? j : i
  const s = mode.value === 0 ? j : i
  const a = values[t]
  const b = a + 1
  const c = values[s] + Number(s === 0 && changed.value)
  const d = values[s] + 1
  return { t, s, a, b, c, d, score: b * c - a * d }
}
const grid = computed(() => words.map((_, i) => words.map((_, j) => cell(i, j))))
const selected = computed(() => grid.value[row.value][col.value])
const weights = computed(() => {
  const e = grid.value[row.value].map((v, j) => j <= row.value ? Math.exp(v.score / Math.SQRT2) : 0)
  const sum = e.reduce((a, b) => a + b)
  return e.map(x => x / sum)
})
const output = computed(() => weights.value.reduce((sum, p, i) => sum + p * values[i], 0))
const colors = ['var(--mint)', 'var(--sky)', 'var(--sand)']
const percent = (p: number) => (p * 100).toFixed(2) + '%'
</script>

<template>
  <ArticleExperiment title="同一张 3 × 3 表，哪一轴代表键？" hint="点一格查看两个向量的内积。角上的圆点标出用到了「下」这个键的格子，斜纹标出因果掩码会挡住的位置。">
    <div class="switches" role="group" aria-label="选择配对与排布方式">
      <button v-for="(label, i) in modes" :key="i" :aria-pressed="mode === i" @click="mode = i">{{ label }}</button>
    </div>
    <div class="split">
      <button :aria-pressed="changed" @click="changed = !changed">给「下」的键首维加 1</button>
      <small>K 下 = ({{ Number(changed) }}, 1)</small>
    </div>
    <div class="scores" role="group" aria-label="选择一格，查看对应的两个词和注意力输出">
      <small>分数</small>
      <strong v-for="label in axis" :key="label">{{ label }}</strong>
      <template v-for="(line, i) in grid" :key="i">
        <strong :class="{ active: row === i }">{{ words[i] }}</strong>
        <button v-for="(v, j) in line" :key="j" :class="{ masked: j > i, key: v.s === 0, active: row === i && j <= i }"
          :aria-label="words[i] + '行，' + axis[j] + '列，分数' + v.score + (j > i ? '，将被屏蔽' : '')"
          :aria-pressed="row === i && col === j" @click="row = i; col = j">{{ v.score }}</button>
      </template>
    </div>
    <div class="product">
      <span>Q {{ words[selected.t] }} = ({{ selected.b }}, {{ -selected.a }})</span>
      <span>K {{ words[selected.s] }} = ({{ selected.c }}, {{ selected.d }})</span>
      <strong>{{ selected.b }} × {{ selected.c }} − {{ selected.a }} × {{ selected.d }} = {{ selected.score }}</strong>
    </div>
    <div class="result">
      <small>把「{{ words[row] }}」这一行当成查询，按列读取 V</small>
      <div class="band" role="img" :aria-label="weights.map((p,i) => words[i] + ' ' + percent(p)).join('，')">
        <span v-for="(p, i) in weights" :key="i" :style="{ width: p * 100 + '%', background: colors[i] }">{{ p > 0.15 ? words[i] : '' }}</span>
      </div>
      <div class="shares">
        <span v-for="(p, i) in weights" :key="i">
          <i :style="{ background: colors[i] }"/>{{ words[i] }} {{ i > row ? '屏蔽' : percent(p) }}
        </span>
      </div>
    </div>
    <template #reading>
      V 首通道加权和为 <b>{{ output.toFixed(4) }}</b>。
      <template v-if="mode === 0">每列对应一个键。{{ col > row ? '选中格在未来，权重为零。' : '选中格的权重为 ' + percent(weights[col]) + '。' }}</template>
      <template v-else-if="mode === 1">列里变成了查询，却还按键去读 V。该行实际固定了「{{ words[row] }}」的键。</template>
      <template v-else>三列是三个相同的输出通道，强行当成三个键就只能对前缀取平均。</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.scores{display:grid;grid-template-columns:2.5em repeat(3,minmax(0,1fr));align-items:center;text-align:center;gap:6px}
.scores button{position:relative;padding:10px 0;font-size:16px}
.scores .active{color:var(--signal);font-weight:650}
.scores button.masked{color:var(--faint);background:var(--hatch)}
.scores button[aria-pressed=true]{box-shadow:inset 0 0 0 1px var(--signal);color:var(--ink)}
.scores .key::after{content:'';position:absolute;right:5px;top:5px;border-radius:50%;width:6px;height:6px;background:var(--signal)}
.product{display:flex;flex-wrap:wrap;gap:4px 15px;justify-content:center;align-items:center;background:var(--wash);border-radius:10px;padding:10px 6px}
.product strong{flex-basis:100%;text-align:center;color:var(--signal)}
.result{display:grid;gap:6px}
.shares{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;font-size:12px}
.shares i{display:inline-block;width:8px;height:8px;margin-right:4px;border-radius:50%}
</style>
