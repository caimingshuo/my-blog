<script setup lang="ts">
import { ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'
const mass = ref(80)
const percent = (n:number) => Number(n.toFixed(2))+'%'
</script>

<template>
  <ArticleExperiment title="同一个 95%，保留了多少概率？" hint="固定 A 与 B 的概率比为 19∶1，拖动它们在全词表中合计占的份额。两条横带各代表 100%。">
    <label class="slider">A + B<input type="range" min="1" max="100" v-model.number="mass"><b>{{mass}}%</b></label>
    <div class="switches">
      <button v-for="n in [80,20,1]" :key="n" :aria-pressed="mass===n" @click="mass=n">保留 {{n}}%</button>
    </div>
    <div v-for="(n,i) in [mass,100]" :key="i">
      <strong>{{i?'只在 A、B 中选':'原始下一个 token'}}</strong>
      <div class="band">
        <span :style="{width:n*.95+'%',background:'var(--mint)'}"></span>
        <span :style="{width:n*.05+'%',background:'var(--sand)'}"></span>
      </div>
      <div class="split"><span>A　{{percent(n*.95)}}</span><span>B　{{percent(n*.05)}}</span><span v-if="!i">其他　{{100-n}}%</span></div>
    </div>
    <template #reading>
      A 在全词表中的概率是 <b>{{percent(mass*.95)}}</b>。除以保留下来的 {{mass}}%，又得到 <b>95%</b>。两项之外的开头在第二条横带里全部消失了。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.band{margin:8px 0}
.split{font-size:12px}
.split>span::before{content:'';display:inline-block;width:10px;height:10px;margin-right:5px;background:var(--hatch);border:1px solid var(--edge);border-radius:2px}
.split>span:first-child::before{background:var(--mint)}
.split>span:nth-child(2)::before{background:var(--sand)}
</style>
