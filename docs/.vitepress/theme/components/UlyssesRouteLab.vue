<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const words = ['下', '雨', '了', '！']
const head = ref(1)
const reversed = ref(false)
const change = ref(false)
const query = ref(0)
const slots = computed(() => reversed.value ? [2, 3, 0, 1] : [0, 1, 2, 3])
const value = (t: number) => 4 * t + 2 * head.value + (change.value && t === 2 ? 100 : 0)
const keys = (t: number) => slots.value.slice(0, slots.value.indexOf(t) + 1)
const sources = computed(() => keys(query.value))
function average(tokens: number[]) {
  return tokens.reduce((sum, t) => sum + value(t), 0) / tokens.length
}
const fmt = (x: number) => Number(x.toFixed(2))
const out = (t: number) => fmt(average(keys(t)))
const expected = computed(() => fmt(average(words.map((_, t) => t).slice(0, query.value + 1))))
const y = (i: number) => i * 44 + 22
function path(from: number, to: number) {
  return `M 0 ${y(from)} C 46 ${y(from)} 54 ${y(to)} 100 ${y(to)}`
}
</script>

<template>
  <ArticleExperiment title="两张卡之间，谁把「了」送进了第一行？" hint="只追踪一个头的首通道。点右列的输出，亮色标出它读过的 V，橙色标出未来的词。">
    <div class="switches" role="group" aria-label="拼接两段的顺序">
      <button :aria-pressed="!reversed" @click="reversed = false">卡 0 在前</button>
      <button :aria-pressed="reversed" @click="reversed = true">卡 1 在前</button>
      <button :aria-pressed="change" @click="change = !change">给「了」加 100</button>
    </div>
    <div class="switches" role="group" aria-label="计算哪个头">
      <button v-for="h in [0, 1]" :key="h" :aria-pressed="head === h" @click="head = h">头 {{ h }}</button>
      <small>在卡 {{ head }} 上做因果注意力</small>
    </div>
    <div class="route">
      <small>原始 V</small><small>卡 {{ head }} 收到的 V</small><small>送回的输出</small>
      <div class="column">
        <span v-for="(w, t) in words" :key="w" :class="{ read: sources.includes(t), future: sources.includes(t) && t > query }">
          卡{{ t >> 1 }} · {{ w }}
        </span>
      </div>
      <svg viewBox="0 0 100 176" preserveAspectRatio="none" aria-hidden="true">
        <path v-for="(t, i) in slots" :key="t" :d="path(t, i)" :class="{ lit: sources.includes(t) }"/>
      </svg>
      <div class="column">
        <span v-for="t in slots" :key="t" :class="{ read: sources.includes(t), future: sources.includes(t) && t > query }">
          {{ words[t] }} · {{ value(t) }}
        </span>
      </div>
      <svg viewBox="0 0 100 176" preserveAspectRatio="none" aria-hidden="true">
        <path v-for="(t, i) in slots" :key="t" :d="path(i, t)" :class="{ lit: t === query }"/>
      </svg>
      <div class="column" role="group" aria-label="选择要查的输出">
        <button v-for="(w, t) in words" :key="w" :aria-pressed="t === query" @click="query = t">{{ w }} · {{ out(t) }}</button>
      </div>
    </div>
    <template #reading>
      「{{ words[query] }}」的查询排在第 {{ sources.length }} 行，结果送回卡 {{ query >> 1 }}。
      ({{ sources.map(value).join(' + ') }}) ÷ {{ sources.length }} ≈ <b>{{ out(query) }}</b>，单卡按原词序算得 <b>{{ expected }}</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.route{display:grid;grid-template-columns:26% 10% 28% 10% 26%;text-align:center;row-gap:6px;align-items:end}
.route small:nth-child(2){grid-column:3}
.route small:nth-child(3){grid-column:5}
.column{display:grid;grid-auto-rows:44px;align-items:center}
.column span,.column button{display:grid;align-items:center;height:36px;padding:0;font-size:13px;border-radius:8px;background:var(--hatch)}
.column button{background:transparent}
.column .read{background:var(--mint);color:var(--dark)}
.column .future{background:var(--sand)}
.route svg{width:100%;height:176px}
.route path{fill:none;stroke:var(--edge);vector-effect:non-scaling-stroke;stroke-width:1.5px}
.route .lit{stroke:var(--signal);stroke-width:2px}
@media(max-width:420px){.column span,.column button{font-size:12px}}
</style>
