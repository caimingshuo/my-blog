<script setup lang="ts">
import { computed, ref } from 'vue'

const modes = ['两张独立的表', '共享同一张表']
const words = ['雨', '伞', '帆']
const roles = ['输入', '目标', '未出现']
const tied = ref(0)
const score = ref(1)

const probabilities = computed(() => {
  const masses = [1, 1, Math.exp(score.value - 1)]
  return masses.map(m => m / (2 + masses[2]))
})
const rows = computed(() => {
  const p = probabilities.value
  const gradH = [(score.value - 1) * p[2], p[1] - p[2] - 1]
  return words.map((word, j) => {
    const lookup = j === 0 ? gradH : [0, 0]
    const output = [p[j] - Number(j === 1), 0]
    const inputGrad = lookup.map((g, i) => g + (tied.value ? output[i] : 0))
    return { word, lookup, output, inputGrad }
  })
})
const vector = (v: number[]) => v.map(g => g === 0 ? '0' : g.toFixed(3)).join(', ')
const sumRows = (path: 'output' | 'inputGrad') => [0, 1].map(i => {
  const total = rows.value.reduce((sum, row) => sum + row[path][i], 0)
  return Math.abs(total) < 1e-12 ? 0 : total
})
</script>

<template>
  <section class="gradient-lab" aria-label="比较输入输出权重共享前后的梯度">
    <div class="switch" role="group" aria-label="输入表与输出表的关系">
      <button v-for="(name, i) in modes" :key="i" type="button" :aria-pressed="tied === i"
        @click="tied = i">{{ name }}</button>
    </div>
    <label class="adjust">
      <span>「帆」的第一维</span>
      <input type="range" min="-4" max="5" step="0.25" v-model.number="score" />
      <b>{{ score.toFixed(2) }}</b>
    </label>
    <div class="bar" aria-hidden="true">
      <div v-for="(p, i) in probabilities" :key="i" :style="{width:(p*100)+'%'}" :class="'color-'+i" />
    </div>
    <div class="key">
      <span v-for="(p, i) in probabilities" :key="i">
        <i aria-hidden="true" :class="'color-'+i" />{{ words[i] }} {{ (p*100).toFixed(1) }}%
      </span>
    </div>
    <div class="grid">
      <span>词</span><span>查表贡献</span><span>分类贡献</span><span>输入表梯度</span>
      <template v-for="(r, i) in rows" :key="r.word">
        <span class="word">{{ r.word }}<small>{{ roles[i] }}</small></span>
        <span class="vec">{{ vector(r.lookup) }}</span>
        <span class="vec">{{ vector(r.output) }}</span>
        <span class="vec result">{{ vector(r.inputGrad) }}</span>
      </template>
    </div>
    <div class="note" aria-live="polite">
      <div class="readout">
        <span>「伞」的损失 <b>{{ (-Math.log(probabilities[1])).toFixed(3) }}</b></span>
        <span>输入表「帆」的第一维梯度 <b>{{ rows[2].inputGrad[0].toFixed(3) }}</b></span>
      </div>
      {{ tied ? '两条路径的贡献相加。「帆」的分类梯度也写进了输入表。'
        : '输入表只收到查表梯度。「帆」的分类梯度留在独立的输出表里。' }}
    </div>
    <details class="compare">
      <summary>三行梯度相加，哪一列总是零？</summary>
      <div>拖动上方滑块，再比较两列的总和。</div>
      <div class="readout">
        <span>分类贡献之和 <b>({{ vector(sumRows('output')) }})</b></span>
        <span>输入表梯度之和 <b>({{ vector(sumRows('inputGrad')) }})</b></span>
      </div>
      <div>分类的三个系数加起来是三个概率之和减 1，恰好为零。即使共享了权重，最右列加总后也只剩「雨」的查表贡献。</div>
    </details>
    <button class="reset" type="button" @click="tied = 0; score = 1">恢复初值</button>
  </section>
</template>

<style scoped>
.gradient-lab {
  --accent:var(--read-accent,#cbb2ff);
  --line:var(--read-hairline,#ffffff28);
  --dim:var(--read-faint,#c6bfcc);
  --wash:color-mix(in srgb,var(--accent) 14%,transparent);
  margin:28px 0; padding:clamp(12px,3vw,24px); color:var(--read-ink,#faf8ff);
  border-radius:18px; border:1px solid var(--line); font:14px/1.55 system-ui,sans-serif;
  font-variant-numeric:tabular-nums; background:color-mix(in srgb,var(--accent) 4%,transparent)
}
.gradient-lab button {font:inherit;color:inherit;cursor:pointer;border:1px solid var(--line);border-radius:9px;min-height:42px;padding:6px}
.gradient-lab button[aria-pressed=true] {background:var(--wash);border-color:var(--accent);font-weight:650}
.gradient-lab :is(button,input):focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.switch {display:grid;grid-template-columns:1fr 1fr;gap:6px}
.adjust,.key,.readout {display:flex;align-items:center;justify-content:space-between;gap:5px 10px}
.adjust {margin:16px 0 10px}
.adjust input {min-width:40px;width:0;flex:1;accent-color:var(--accent);height:36px;cursor:pointer}
.adjust b {color:var(--accent);min-width:3.1em;text-align:right}
.bar {display:flex;height:14px;border-radius:6px;overflow:hidden}
.color-0 {background:#a5b4df}
.color-1 {background:#89dfc5}
.color-2 {background:#f6b183}
.key,.readout {flex-wrap:wrap}
.key {margin-top:6px;font-size:13px}
.key i {display:inline-block;width:8px;height:8px;margin-right:5px;border-radius:50%}
.grid {margin:18px 0;display:grid;grid-template-columns:3em repeat(3,minmax(0,1fr));gap:0 4px;text-align:center}
.grid>span {padding:10px 0;align-content:center;border-bottom:1px solid var(--line)}
.grid>span:nth-child(-n+4) {font-size:13px;color:var(--dim)}
.grid .word {line-height:1.35}
.word small {display:block;font-size:10px;color:var(--dim)}
.grid .vec {font:13px/1.4 ui-monospace,monospace;overflow-wrap:normal}
.grid .result {background:var(--wash);color:var(--accent);font-weight:650}
.note {font-size:13px;color:var(--dim)}
.compare {padding:10px 12px;border-radius:9px;background:var(--wash);margin-top:14px;font-size:13px}
.compare summary {cursor:pointer;font-weight:650}
.compare summary:focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.compare>div {margin-top:8px}
.compare .readout b,.compare b {font-size:13px;color:var(--accent)}
.readout {margin-bottom:8px;color:var(--read-ink)}
.readout b {margin-left:3px;color:var(--accent);font-size:16px}
.gradient-lab .reset {display:block;margin:10px 0 0 auto;padding:5px 12px;color:var(--accent);font-size:12px}
@media(max-width:540px) {
  .gradient-lab,.key,.note,.grid>span:nth-child(-n+4) {font-size:12px}
  .grid {gap:0 2px;grid-template-columns:2.6em repeat(3,minmax(0,1fr))}
  .grid .vec {font-size:11px}
  .readout b {font-size:14px}
}
</style>
