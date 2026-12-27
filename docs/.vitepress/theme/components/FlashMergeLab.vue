<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const cut = ref(2)
const delta = ref(0)
const digits = (x: number) => x.toFixed(4)
const percent = (x: number) => (x * 100).toFixed(2) + '%'
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0)

function summarize(row: { score: number, v: number }[]) {
  const m = Math.max(...row.map(r => r.score))
  const weights = row.map(r => Math.exp(r.score - m))
  const l = sum(weights)
  const u = sum(weights.map((w, i) => w * row[i].v))
  return { m, l, u, local: u / l }
}
const row = computed(() => [1, 3, 5, 7].map((s, i) => ({
  score: (s + (i < 2 ? 0 : delta.value)) / 10,
  v: i + 7,
  group: i < cut.value ? 'A' : 'B',
})))
const result = computed(() => {
  const a = summarize(row.value.slice(0, cut.value))
  const b = summarize(row.value.slice(cut.value))
  const m = Math.max(a.m, b.m)
  const scales = [Math.exp(a.m - m), Math.exp(b.m - m)]
  const l = scales[0] * a.l + scales[1] * b.l
  const u = scales[0] * a.u + scales[1] * b.u

  // Compute the full row separately as a reference.
  const whole = summarize(row.value).local
  return {
    blocks: [a, b].map((block, i) => ({
      ...block, group: i === 0 ? 'A' : 'B', scale: scales[i],
      share: scales[i] * block.l / l,
    })),
    equal: (a.local + b.local) / 2,
    merged: u / l,
    whole,
  }
})
</script>

<template>
  <ArticleExperiment class="merge" title="把四个位置切成两块，输出会变吗？"
    hint="每格标出分数 s 和 V 的一个分量 v。先换切法，再给后两个位置的分数同时加上一个数。">
    <div class="split">
      <div class="switches" role="group" aria-label="左右块的长度">
        切成
        <button type="button" v-for="n in [1, 2, 3]" :key="n" :aria-pressed="cut === n"
          @click="cut = n">{{ n }} + {{ 4 - n }}</button>
      </div>
      <button type="button" @click="cut = 2; delta = 0">恢复默认</button>
    </div>
    <label class="slider">
      后两项同加
      <input v-model.number="delta" type="range" min="-20" max="20" step="1" :aria-valuetext="(delta / 10).toFixed(1)" />
      <b>{{ (delta / 10).toFixed(1) }}</b>
    </label>
    <div class="scores">
      <div v-for="cell in row" :key="cell.v" :class="cell.group">
        <span class="block-id">{{ cell.group }}</span>
        <span>s = {{ cell.score.toFixed(1) }}</span>
        <span>v = {{ cell.v }}</span>
      </div>
    </div>
    <div class="blocks">
      <div v-for="block in result.blocks" :key="block.group" :class="block.group">
        <strong>{{ block.group }} 块</strong>
        <span>m = {{ block.m.toFixed(1) }}</span>
        <span>ℓ = {{ digits(block.l) }}</span>
        <span>块内输出 {{ digits(block.local) }}</span>
        <span>缩放系数 {{ digits(block.scale) }}</span>
      </div>
    </div>
    <div class="compare">
      <div class="split"><span>两块各占一半</span><span>输出 {{ digits(result.equal) }}</span></div>
      <div class="band" aria-hidden="true">
        <span class="A" style="width:50%">A</span><span class="B" style="width:50%">B</span>
      </div>
      <div class="split">
        <span v-for="block in result.blocks" :key="block.group">{{ block.group }} 占 {{ percent(block.share) }}</span>
      </div>
      <div class="band" aria-hidden="true">
        <span v-for="block in result.blocks" :key="block.group" :class="block.group"
          :style="{ width: block.share * 100 + '%' }">{{ block.share > .1 ? block.group : '' }}</span>
      </div>
    </div>
    <template #reading>
      <div class="split">
        <span>按权重合并 <b>{{ digits(result.merged) }}</b></span>
        <span>整行直接算 <b>{{ digits(result.whole) }}</b></span>
      </div>
      两块各占一半，绝对误差为 {{ digits(Math.abs(result.equal - result.whole)) }}。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.merge .slider b { text-align:right; min-width:3em }
.A { --group:var(--mint) }
.B { --group:var(--sand) }
.scores, .blocks { display:grid; gap:6px; grid-template-columns:repeat(4,minmax(0,1fr)) }
.scores > div, .blocks > div { display:grid; padding:6px 0; border-radius:7px }
.scores .block-id { color:var(--dark); font-weight:700 }
.scores > div, .band span { background:var(--group); color:var(--dark); text-align:center; font-size:13px }
.blocks { grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px }
.blocks > div { border-left:4px solid var(--group); padding-left:10px }
.compare { display:grid; gap:6px }
.compare .band + .split { margin-top:6px }
@media (max-width:460px) {
  .blocks { gap:6px; font-size:12px }
  .blocks > div { padding-left:5px }
  .scores > div { font-size:12px }
}
</style>
