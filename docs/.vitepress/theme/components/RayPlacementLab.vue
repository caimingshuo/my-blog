<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const split = ref(true)
const mode = ref(0)
const modes = ['单 Actor', 'PACK', 'STRICT_PACK', 'STRICT_SPREAD']
const free = computed(() => split.value ? [1,1] : [2,0])
const possible = computed(() => [!split.value, true, !split.value, split.value][mode.value])
const note = computed(() => [
  '一个 Actor 要在同一节点拿齐两张卡。',
  '两份各一张，优先放在同一节点，放不下可以拆开。',
  '两份各一张，强制放在同一节点。',
  '两份各一张，强制放在不同节点。'
][mode.value])
</script>

<template>
  <ArticleExperiment title="两张空卡，放得下几份申请？" hint="两个节点各有两张卡。只改变空卡的位置和新请求的约束，忽略 CPU 等其他资源。">
    <div class="switches" role="group" aria-label="空卡的分布">
      <button v-for="(s,i) in ['各空一张','都在甲']" :key="s" :aria-pressed="split===(i===0)" @click="split=i===0">{{s}}</button>
    </div>
    <div class="hosts">
      <div v-for="(n,i) in free" :key="i" class="host">
        <div class="split">节点 {{i?'乙':'甲'}} <small>原有 {{n}} 张空卡</small></div>
        <div class="cards">
          <span v-for="j in 2" :key="j" :class="j>n?'taken':possible?'hit':'miss'">
            {{ j>n ? '已占' : !possible ? '空闲' : !mode ? 'A' : 'AB'[i+j-1] }}
          </span>
        </div>
      </div>
    </div>
    <div class="switches" role="group" aria-label="新请求类型">
      <button v-for="(s,i) in modes" :key="s" :aria-pressed="mode===i" @click="mode=i">{{s}}</button>
    </div>
    <template #reading>
      <b>{{ possible?'能放下':'需等待' }}。</b>{{ note }}
      {{ possible ? (mode===0 ? '两格 A 属于同一进程。' : 'A、B 标出两个预留的 bundle。') : '两张空卡仍然空着。' }}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.hosts,.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.host{border:1px solid var(--edge);padding:10px;border-radius:10px}
.cards{margin-top:10px;gap:4px}
.cards span{display:grid;place-items:center;height:48px;border-radius:6px;font-size:13px;font-weight:650;color:var(--dark)}
.cards .taken{background:var(--hatch);color:var(--faint);font-weight:400}
.miss{background:var(--sand)}.hit{background:var(--mint)}
@media(max-width:450px){.host .split{display:grid;gap:0}}
</style>
