<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const mode = ref(1)
const keepCard = computed(() => mode.value!==1)
const keepStamp = computed(() => mode.value!==2)
const modes = ['两张独立掩码','邮票后写','卡片后写']
</script>

<template>
  <ArticleExperiment title="同一块纸，能同时属于两个编号吗？" hint="只画左边这张卡。实色是当前能按编号取回的像素，虚框是邮票所在的位置。">
    <div class="switches" role="group" aria-label="保存掩码的方法">
      <button v-for="(s,i) in modes" :key="s" :aria-pressed="mode===i" @click="mode=i">{{s}}</button>
    </div>
    <div class="layers">
      <div v-for="i in [1,3]" :key="i">
        <strong>{{i===1?'1 · 整张卡':'3 · 小邮票'}}</strong>
        <svg viewBox="-2 -2 164 116" role="img" :aria-label="i===1?(keepCard?'完整卡片':'缺了一枚邮票的卡片'):(keepStamp?'单独的邮票':'空掩码')">
          <rect width="160" height="112" fill="none" stroke="currentColor" opacity=".4"/>
          <path v-if="i===1" fill="var(--mint)" fill-rule="evenodd" :d="'M0 0H160V112H0Z'+(keepCard?'':' M116 12H148V52H116Z')"/>
          <rect x="116" y="12" width="32" height="40" :fill="i===3&&keepStamp?'var(--sand)':'none'"
            :stroke="(i===1?keepCard:keepStamp)?'var(--dark)':'currentColor'" stroke-dasharray="3 2"/>
        </svg>
        <b>{{i===1?(keepCard?'17,920':'16,640'):(keepStamp?'1,280':'0')}} px</b>
      </div>
    </div>
    <template #reading>
      {{mode===0?'两张掩码同时保留了交集。相加时，1,280 个像素会被数两次。':mode===1?'编号 3 覆盖编号 1。按编号取卡片，原地会留下一个 32 × 40 的洞。':'编号 1 覆盖编号 3。现在取卡片很完整，但再也找不到单独的邮票。'}}
      并集面积始终是 <b>17,920 px</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.layers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;text-align:center}
.layers svg{width:100%;display:block;margin:8px 0;background:var(--hatch)}
</style>
