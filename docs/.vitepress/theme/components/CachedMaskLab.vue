<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const past = ref(2)
const words = ['下','雨','了']
const modes = ['左上角对齐','按绝对位置','不设掩码']
const queries = computed(() => words.slice(past.value))
const lastKey = (i:number,mode:number) => [i,past.value+i,2][mode]
function classify(i:number,m:number,j:number){
  const used = j<=lastKey(i,m)
  const valid = j<=i+past.value
  return used ? (valid?'ok':'leak') : valid?'miss':'skip'
}
</script>

<template>
  <ArticleExperiment title="移走旧查询，哪一行还能看见哪些词？" hint="总共三个键。每行代表一个新查询，格子里是读到的权重。橙色表示漏读或越过了因果边界。">
    <div class="switches" role="group" aria-label="有几个位置已写入缓存">
      <button v-for="n in [2,1,0]" :key="n" :aria-pressed="past===n" @click="past=n">{{n?'缓存 '+n+' 词':'整段计算'}}</button>
    </div>
    <div v-for="(name,m) in modes" :key="name" class="matrix">
      <strong>{{name}}</strong><small v-for="w in words" :key="w">{{w}}</small><small>输出</small>
      <template v-for="(q,i) in queries" :key="q">
        <span>读完「{{q}}」</span>
        <span v-for="(w,j) in words" :key="w" :class="classify(i,m,j)" class="cell">
          {{j>lastKey(i,m)?(j>i+past?'—':'漏读'):(lastKey(i,m)?'1/'+(lastKey(i,m)+1):'1')}}
        </span>
        <b>{{lastKey(i,m)*2}}</b>
      </template>
    </div>
    <template #reading>
      {{past===2?'只有「了」发出查询。第一行实际对应位置 2，三个词都能读。':past===1?'「雨」应该只读下、雨。左上角对齐漏掉了它自己，关掉掩码又会提前读到「了」。':'没有缓存时两种对齐相同。直接关闭掩码，会让前两个词读到未来。'}}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.matrix{display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr)) 36px;align-items:center;gap:4px;text-align:center;font-size:13px}
.matrix strong,.matrix>span:not(.cell){text-align:left;padding-right:6px}
.cell{padding:5px 0;border-radius:6px}
.ok{background:var(--wash)}.skip{background:var(--hatch)}
.leak,.miss{background:var(--sand);color:var(--dark);font-weight:600}
@media(max-width:400px){.matrix{font-size:12px}}
</style>
