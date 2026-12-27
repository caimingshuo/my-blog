<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const count = ref(4)
const local = ref(true)
const mb = computed(() => count.value * 128)
const paths = computed(() => [
  { name:'取回再发布', via:['解码 · 甲','主程序 · 乙',local.value?'评测 · 甲':'评测 · 丙'], hops:2 },
  { name:'直接传引用', via:['解码 · 甲',local.value?'评测 · 甲':'评测 · 丙'], hops:local.value?0:1 }
])
</script>

<template>
  <ArticleExperiment title="解码后的帧要经过主程序吗？" hint="每份帧数据 128 MiB。沿箭头看大对象的去向，条长按同一批数据最多跨机两次归一化。">
    <div class="switches" role="group" aria-label="评测进程位置">
      <button v-for="(s,i) in ['评测也在甲','评测在丙']" :key="s" :aria-pressed="local===(i===0)" @click="local=i===0">{{s}}</button>
    </div>
    <label class="slider">份数<input type="range" min="1" max="16" v-model.number="count"><b>{{count}} 份</b></label>
    <div v-for="path in paths" :key="path.name">
      <div class="split"><strong>{{path.name}}</strong><b>{{path.hops*mb}} MiB</b></div>
      <div class="flow">
        <template v-for="(step,i) in path.via" :key="step">
          <span v-if="i" aria-hidden="true">→</span><span class="step">{{step}}</span>
        </template>
      </div>
      <div class="band"><span v-for="h in path.hops" :key="h">{{mb}} MiB</span></div>
    </div>
    <template #reading>
      跨机载荷少了 <b>{{ (local?2:1)*mb }} MiB</b>。{{local?'解码和评测都在甲，仍有本机取数和上传显卡的成本。':'甲到丙还得走一趟。传引用只省去了绕行乙的那一跳。'}}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.flow{display:flex;align-items:center;gap:5px;margin:8px 0;font-size:clamp(11px,2.8vw,13px)}
.step{flex:1;text-align:center;padding:8px 2px;border:1px solid var(--edge);border-radius:8px}
.band>span{width:50%;background:var(--mint)}
.band>span+span{background:var(--sky)}
</style>
