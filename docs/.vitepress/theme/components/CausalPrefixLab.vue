<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const index = ref(1)
const words = ['A 工具','B 规则','C 历史','D 追问']
const rows = ['词向量','第一层 KV','注意力后','第二层 KV']
const saved = computed(() => [0,5120,5120,9216][index.value])
function changed(layer: number, pos: number) {
  return layer < 2 ? pos === index.value : pos >= index.value
}
</script>

<template>
  <ArticleExperiment title="只替换一个位置，影响最远能到哪里？" hint="将每段压成一个代表位置，在完整输入中做等长替换。假设普通全因果注意力，位置编号不变。">
    <div class="switches" role="group" aria-label="改动的位置">
      <button v-for="(word,i) in words" :key="word" :aria-pressed="index===i" @click="index=i">改 {{word[0]}}</button>
    </div>
    <div class="matrix">
      <span></span><strong v-for="word in words" :key="word">{{word}}</strong>
      <template v-for="(row,r) in rows" :key="row">
        <span>{{row}}</span>
        <span v-for="(word,c) in words" :key="word" class="cell" :class="{warn:changed(r,c)}">
          {{changed(r,c)?(r===0?'替换':'可变'):'相同'}}
        </span>
      </template>
    </div>
    <template #reading>
      {{ words[index] }} 改动后，第二层有 <b>{{4-index}} 个位置</b> 可能受影响。若只在 A、C 末尾存过前缀，仍匹配的最长记录为 <b>{{saved.toLocaleString('en-US')}} token</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.matrix{display:grid;grid-template-columns:auto repeat(4,minmax(0,1fr));gap:4px;text-align:center;align-items:center;font-size:clamp(11px,2.8vw,13px)}
.matrix>span:not(.cell){text-align:left;padding-right:3px}
.cell{border-radius:6px;padding:9px 0;background:var(--wash)}
.warn{background:var(--sand);color:var(--dark);font-weight:600}
</style>
