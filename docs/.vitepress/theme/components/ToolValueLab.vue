<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const weight = ref(50)
const a = computed(() => weight.value/100)
const p = computed(() => 1/(1+Math.exp(1-2*a.value)))
const grad = computed(() => a.value*(p.value-1))
</script>

<template>
  <ArticleExperiment title="工具的「7」不当目标，还能收到梯度吗？" hint="只看预测第二个 7 的损失。只保留一条注意力路径，让位置 6 读取两个标量 Value。">
    <label class="slider">工具权重 a<input v-model.number="weight" type="range" min="0" max="100" step="5"><b>{{weight}}%</b></label>
    <div class="switches">
      <button v-for="(word,i) in ['不读工具','各读一半','只读工具']" :key="word" :aria-pressed="weight===i*50" @click="weight=i*50">{{word}}</button>
    </div>
    <div>
      <div class="split"><span>工具 V₅ = 1</span><span>其余 V = −1</span></div>
      <div class="band">
        <span :style="{width:weight+'%',background:'var(--mint)'}"></span>
        <span :style="{flex:1,background:'var(--sky)'}"></span>
      </div>
      <div class="split"><small>× {{a.toFixed(2)}}</small><small>× {{(1-a).toFixed(2)}}</small></div>
    </div>
    <div class="path">
      <div>第 6 行分差 <strong>{{(2*a-1).toFixed(2)}}</strong></div>
      <span>→</span>
      <div>预测 7 <strong>{{(100*p).toFixed(1)}}%</strong></div>
      <span>→</span>
      <div>损失 <strong>{{(-Math.log(p)).toFixed(3)}}</strong></div>
    </div>
    <template #reading>
      损失对分差的导数为 {{(p-1).toFixed(4)}}，再乘 a 得到 <b>∂ℓ₇/∂V₅ = {{grad.toFixed(4)}}</b>。预测工具写下的「7」那行的直接梯度 ∂ℓ₇/∂z₄ 始终是 0。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.band{margin:6px 0}
.path{display:flex;gap:5px;align-items:center;text-align:center;font-size:clamp(11px,2.7vw,13px)}
.path div{flex:1;border:1px solid var(--edge);padding:8px 2px;border-radius:8px}
.path strong{display:block;font-size:15px}
</style>
