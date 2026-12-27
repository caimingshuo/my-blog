<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const power = ref(3)
const calls = computed(() => 2 ** power.value)
const bytesMiB = computed(() => 32*calls.value + 4)
</script>

<template>
  <ArticleExperiment title="固定 256 行，只改变分几次算" hint="每个小格是一轮从显存读取 32 MiB 的权重。假设调用间没有缓存命中，行数始终均分。">
    <label class="slider">调用次数<input type="range" min="0" max="8" v-model.number="power"><b>{{calls}} 次</b></label>
    <div class="split"><strong>每次投影 {{256/calls}} 行</strong>
      <div class="switches">
        <button :aria-pressed="power===0" @click="power=0">一次算完</button>
        <button :aria-pressed="power===8" @click="power=8">逐行算</button>
      </div>
    </div>
    <div class="tiles" aria-hidden="true"><span v-for="i in 256" :key="i" :class="{filled:i<=calls}"></span></div>
    <div>
      <div class="split"><span>权重 {{32*calls}} MiB</span><span>输入 + 输出 4 MiB</span></div>
      <div class="band">
        <span :style="{width:3200*calls/bytesMiB+'%',background:'var(--mint)'}"></span>
        <span :style="{flex:1,background:'var(--sand)'}"></span>
      </div>
      <small>横条按本次总读写量 {{bytesMiB}} MiB 显示占比。</small>
    </div>
    <template #reading>
      计算量始终是 8,589,934,592 FLOP。强度 <b>{{(8192/bytesMiB).toFixed(2)}} FLOP/B</b>，本次读写量是一次算完的 <b>{{(bytesMiB/36).toFixed(2)}} 倍</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.tiles{display:grid;grid-template-columns:repeat(32,minmax(0,1fr));gap:2px}
.tiles span{height:10px;border-radius:2px;background:var(--edge)}
.tiles .filled{background:var(--mint);box-shadow:inset 0 0 0 1px #15384825}
.band{margin:7px 0}
@media(max-width:420px){.tiles{grid-template-columns:repeat(16,minmax(0,1fr))}.tiles span{height:7px}}
</style>
