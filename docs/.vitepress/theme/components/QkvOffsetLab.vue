<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const interleaved = ref(false)
const head = ref(1)
const token = ref(0)
const pairs = computed(() => interleaved.value
  ? ['Q0','K0','V0','Q1','K1','V1']
  : ['Q0','Q1','K0','K1','V0','V1'])
const stride = computed(() => interleaved.value ? 6 : 2)
const base = computed(() => interleaved.value ? 4 : 8)
const offset = computed(() => base.value + token.value*12 + head.value*stride.value)
const chunk = computed(() => token.value*12 + 8 + head.value*2)
</script>

<template>
  <ArticleExperiment title="从 36 个元素里找一对 V" hint="每格有两个相邻元素。实色为真正的目标，虚框为按原来的 chunk 写法会取出的那一对。">
    <div class="switches" role="group" aria-label="投影布局">
      <button :aria-pressed="!interleaved" @click="interleaved=false">Q、K、V 各一段</button>
      <button :aria-pressed="interleaved" @click="interleaved=true">按头交错</button>
    </div>
    <div class="split">
      <div class="switches" role="group" aria-label="头号">
        <button v-for="i in [0,1]" :key="i" :aria-pressed="head===i" @click="head=i">头 {{i}}</button>
      </div>
      <div class="switches" role="group" aria-label="词的位置">
        <button v-for="(word,i) in ['下','雨','了']" :key="word" :aria-pressed="token===i" @click="token=i">{{word}}</button>
      </div>
    </div>
    <div class="matrix">
      <span></span><strong v-for="pair in pairs" :key="pair">{{pair}}</strong>
      <template v-for="(word,r) in ['下','雨','了']" :key="word">
        <strong>{{word}}</strong>
        <span v-for="(name,c) in pairs" :key="name" class="pair"
          :class="{target:r*12+c*2===offset,chunk:r*12+c*2===chunk}">
          <span>{{r*12+c*2}}</span><span>{{r*12+c*2+1}}</span>
        </span>
      </template>
    </div>
    <template #reading>
      V{{head}} 起点为 {{base}} + 12 × {{token}} + {{stride}} × {{head}} = <b>{{offset}}</b>。按原写法读到 [{{chunk}}, {{chunk+1}}]，对应 {{pairs[4+head]}}。{{!interleaved?'这时两种读法一致。':chunk===offset?'这一对碰巧对齐，试试头 0。':'地址错了，形状却没变。'}}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.matrix{display:grid;grid-template-columns:18px repeat(6,minmax(0,1fr));gap:4px;align-items:center;text-align:center;font-size:13px}
.pair{background:var(--wash);display:grid;grid-template-columns:1fr 1fr;padding:9px 0;border-radius:6px}
.pair span+span{border-left:1px solid var(--edge)}
.target{background:var(--mint);color:var(--dark);font-weight:700}
.chunk{outline:2px dashed var(--ink);outline-offset:-2px}
.target.chunk{outline-color:var(--dark)}
@media(max-width:540px){.pair{grid-template-columns:1fr;padding:5px 0}.pair span+span{border:0;border-top:1px solid var(--edge)}}
</style>
