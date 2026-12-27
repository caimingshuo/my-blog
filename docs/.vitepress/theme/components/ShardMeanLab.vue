<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const partitions = [['AA','BB'],['AB','AB'],['AAB','B'],['AABB','']]
const titles = ['长短分开','各一长一短','三条与一条','一张全空']
const choice = ref(0)
const cards = computed(() => partitions[choice.value].map(str => {
  const a = str.split('A').length-1
  const b = str.length-a
  const n = a+5*b
  const g = a-2*b
  return { str, n, g, local:n?g/n:null, scaled:2*g/12 }
}))
const naive = computed(() => {
  const [a,b]=cards.value
  return a.local===null || b.local===null ? null : (a.local+b.local)/2
})
function fmt(g:number|null) {
  return g===null?'未定义':(g>0?'+':'')+g.toFixed(4)
}
</script>

<template>
  <ArticleExperiment title="同一批数据，换一种分卡方式" hint="把 A、B 各复制一份。每个 A 有 1 格，梯度和为 +1。每个 B 有 5 格，梯度和为 −2。固定 θ = 0。">
    <div class="switches" role="group" aria-label="分卡方式">
      <button v-for="(s,i) in titles" :key="s" :aria-pressed="choice===i" @click="choice=i">{{s}}</button>
    </div>
    <div v-for="(card,i) in cards" :key="i">
      <div class="split"><strong>卡 {{i}} · {{card.n}} 格</strong><span>梯度和 {{card.g}}</span></div>
      <div class="band">
        <span v-for="(id,j) in card.str" :key="j" :style="{width:100*(id==='A'?1:5)/12+'%',background:id==='A'?'var(--mint)':'var(--sky)'}">{{id}}</span>
      </div>
    </div>
    <div class="math">
      <span>每卡提交</span><strong>卡 0</strong><strong>卡 1</strong><strong>取平均</strong>
      <span>除本地格数</span><span v-for="(card,i) in cards" :key="'l'+i">{{fmt(card.local)}}</span><b>{{fmt(naive)}}</b>
      <span>乘 2/12</span><span v-for="(card,i) in cards" :key="'s'+i">{{fmt(card.scaled)}}</span><b>{{fmt((cards[0].scaled+cards[1].scaled)/2)}}</b>
    </div>
    <template #reading>
      {{naive===null?'空卡不能除以 0。保留计算图并提交零和，两边仍须同时参加归约。':choice===1?'这一次两张卡都分到 6 格，本地平均碰巧等于全局平均。':'每卡先平均时，分到更少有效位置的那张卡会放大单个位置的影响。'}}
      全局 12 个有效位置的平均梯度始终为 <b>−1/6</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.band{margin-top:6px}
.band span+span{border-left:1px solid var(--dark)}
.math{display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr));gap:6px 2px;text-align:right;font-size:13px}
.math span:nth-child(4n+1){text-align:left}
@media(max-width:430px){.math{font-size:11px}}
</style>
