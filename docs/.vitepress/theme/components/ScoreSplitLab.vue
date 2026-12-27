<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'
const odds = ref(50)
const q = computed(() => odds.value / 100)
const terms = computed(() => [3*(1-q.value)/16,q.value/16,q.value/16,q.value/16])
</script>

<template>
  <ArticleExperiment title="四份答案固定，只改打分时的 q" hint="奖励固定为 1、0、0、0，减组均值。横条长度对应各项对梯度的贡献，每行满格是 0.1875。">
    <label class="slider">选 42 的概率<input type="range" v-model.number="odds" min="5" max="95" step="5"><b>{{q.toFixed(2)}}</b></label>
    <div class="switches">
      <button v-for="n in [10,50,90]" :key="n" :aria-pressed="odds===n" @click="odds=n">q = {{n/100}}</button>
    </div>
    <div class="rows">
      <template v-for="(g,i) in terms" :key="i">
        <span>{{i+1}} · {{i?'41':'42'}}</span>
        <div class="band"><span :style="{width:g/0.1875*100+'%',background:i?'var(--sky)':'var(--mint)'}"></span></div>
        <span>{{g.toFixed(5)}}</span>
      </template>
      <strong>合计</strong>
      <div class="band"><span v-for="(g,i) in terms" :key="i" :style="{width:g/0.1875*100+'%',background:i?'var(--sky)':'var(--mint)'}"></span></div>
      <strong>0.18750</strong>
    </div>
    <template #reading>
      第一份占 <b>{{100-odds}}%</b>，另外三份合计占 <b>{{odds}}%</b>。如果直接用原始奖励，只有第一份贡献，整组梯度会变成 {{((1-q)/4).toFixed(5)}}。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.rows{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:center;font-size:13px}
.band span+span{border-left:1px solid #16263450}
</style>
