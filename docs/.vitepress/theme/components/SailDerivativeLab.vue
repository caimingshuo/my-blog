<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const delta = ref(1)
const loss = (x:number) => Math.log(2+Math.exp(x-1))
const px = (x:number) => 34 + (x+1)*78
const py = (y:number) => 180 - y*75
const curve = Array.from({length:101},(_,i) => {
  const x = i/25 - 1
  return px(x)+','+py(loss(x))
}).join(' ')
const ends = computed(() => [1-delta.value,1+delta.value])
const slope = computed(() => (loss(ends.value[1])-loss(ends.value[0]))/(2*delta.value))
</script>

<template>
  <ArticleExperiment title="不做反向传播，也能量出这条斜率" hint="只改「帆」的 logit，两侧各走一步。实线是损失，虚线连接两次试算的结果，圆点在左右两个取样位置。">
    <div class="switches" role="group" aria-label="差分步长">
      步长
      <button v-for="d in [2,1,0.5,0.1,0.01]" :key="d" :aria-pressed="delta===d" @click="delta=d">{{d}}</button>
    </div>
    <svg viewBox="0 0 365 218" role="img" :aria-label="'交叉熵曲线，在 1 两侧测得斜率 '+slope.toFixed(6)">
      <g v-for="v in [0,0.5,1,1.5,2]" :key="v">
        <path :d="'M34 '+py(v)+'h312'" stroke="var(--edge)" />
        <text x="26" :y="py(v)+4" text-anchor="end">{{v}}</text>
      </g>
      <text x="10" y="14">损失</text>
      <text v-for="v in [-1,0,1,2,3]" :key="v" :x="px(v)" y="196" text-anchor="middle">{{v}}</text>
      <text x="190" y="214" text-anchor="middle">「帆」的分数 z</text>
      <polyline :points="curve" stroke="var(--signal)" stroke-width="3" fill="none"/>
      <line :x1="px(ends[0])" :y1="py(loss(ends[0]))" :x2="px(ends[1])" :y2="py(loss(ends[1]))" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/>
      <g v-for="x in ends" :key="x">
        <line :x1="px(x)" :y1="py(loss(x))" :x2="px(x)" y2="180" stroke="currentColor" stroke-dasharray="2 4" opacity=".6"/>
        <circle :cx="px(x)" :cy="py(loss(x))" r="4" fill="var(--sand)" stroke="var(--dark)"/>
      </g>
    </svg>
    <div class="split"><span>左侧损失 {{loss(ends[0]).toFixed(6)}}</span><span>右侧损失 {{loss(ends[1]).toFixed(6)}}</span></div>
    <template #reading>
      两次损失之差除以 {{delta*2}}，斜率为 <b>{{slope.toFixed(6)}}</b>，与 1/3 相差 {{Math.abs(slope-1/3).toFixed(7)}}。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
svg{display:block;width:100%;max-width:470px;justify-self:center;overflow:visible}
text{font:12px system-ui,sans-serif;fill:currentColor}
.split{font-size:13px}
</style>
