<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const step = ref(1)
const tokens = [[0xe4,0xbc],[0x9e]]
const results = computed(() => {
  const decoder = new TextDecoder('utf-8')
  let raw = '', streamed = ''
  for(const chunk of tokens.slice(0,step.value)){
    const bytes = Uint8Array.from(chunk)
    raw += new TextDecoder().decode(bytes)
    streamed += decoder.decode(bytes, { stream:true })
  }
  return { raw, streamed, final:streamed+decoder.decode() }
})
</script>

<template>
  <ArticleExperiment title="「伞」的三个字节分两次到达" hint="用浏览器的 UTF-8 解码器逐块运行。切换到第二步，观察之前暂存的两个字节。">
    <div class="switches" role="group" aria-label="收到的字节">
      <button v-for="(s,i) in ['只到第一块','两块都到了']" :key="s" :aria-pressed="step===i+1" @click="step=i+1">{{s}}</button>
    </div>
    <div class="bytes">
      <div v-for="(group,i) in tokens" :key="i" :class="{pending:i>=step}">
        <small>token {{i?252:17885}}</small>
        <div><span v-for="v in group" :key="v">{{v.toString(16).toUpperCase()}}</span></div>
      </div>
    </div>
    <div class="rows">
      <span>逐块解码</span><span>各自结束</span><strong>{{results.raw}}</strong>
      <span>流式解码</span><span>{{ step===1?'暂存 E4 BC':'缓冲清空' }}</span><strong>{{results.streamed||'无输出'}}</strong>
    </div>
    <template #reading>
      此刻若宣告流结束，流式结果为 <b>「{{results.final}}」</b>。{{step===1?'提前结束会让未凑齐的字符变成替代符。':'两块合并后得到完整的 U+4F1E。'}}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.bytes{display:grid;grid-template-columns:2fr 1fr;gap:12px;text-align:center}
.bytes>div>div{display:flex;gap:3px;margin-top:6px}
.bytes span{padding:10px 0;background:var(--sky);color:var(--dark);font:600 18px/1.2 monospace;border-radius:6px;flex:1}
.bytes>div:first-child span{background:var(--mint)}
.bytes .pending span{background:var(--hatch);color:var(--faint)}
.rows{display:grid;grid-template-columns:auto 1fr auto;text-align:center;gap:8px 4px;align-items:center}
.rows strong{min-width:55px;padding:5px;background:var(--wash);border-radius:5px}
</style>
