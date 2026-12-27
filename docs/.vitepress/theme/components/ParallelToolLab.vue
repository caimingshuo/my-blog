<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const keys = ['A','B','C'] as const
type Key = typeof keys[number]
const orders = ['ABC','ACB','BAC','BCA','CAB','CBA'] as const
const run = { A:17, B:71, C:23 }
const idle = { A:14, B:62, C:35 }
const colors = { A:'var(--mint)', B:'var(--sky)', C:'var(--sand)' }
const modes = ['保留到达顺序','按位置填 ID','按 ID 归位']
const order = ref(3)
const mode = ref(0)
const echo = ref(false)
// Exact longest common prefixes from parallel_tool_probe.py (0324).
const records = [
  { length:119, prefix:[119,104,93,93,93,93] },
  { length:134, prefix:[134,107,91,91,91,91] }
]
const returned = computed(() => Array.from(orders[order.value]) as Key[])
const items = computed(() => {
  const serialized = mode.value===2 ? keys : returned.value
  return serialized.map((actual,i) => {
    const id = mode.value===1 ? keys[i] : actual
    return { actual, id, source:keys.indexOf(id), wrong:actual!==id }
  })
})
const bad = computed(() => items.value.filter(r=>r.wrong).length)
const sample = computed(() => records[Number(echo.value)])
const prefix = computed(() => sample.value.prefix[mode.value===2 ? 0 : order.value])
const same = computed(() => prefix.value===sample.value.length)
const visible = (key:Key) => (echo.value ? run[key] + '号 ' : '') + idle[key] + '%'
</script>

<template>
  <ArticleExperiment title="同一个工具连查三次，先回来的该填到哪里？"
    hint="左列按发起顺序排列。右列是客户端准备写入的结果，连线按它声明的调用 ID 绘制。虚线表示对照原始记录后发现配错。">
    <div class="switches permutations">
      <span>返回顺序</span>
      <button v-for="(value,i) in orders" :key="value" :aria-pressed="order===i" @click="order=i">{{ value }}</button>
    </div>
    <div class="switches">
      <button v-for="(label,i) in modes" :key="label" :aria-pressed="mode===i" @click="mode=i">{{ label }}</button>
    </div>
    <div class="flow">
      <div class="call-items">
        <div v-for="key in keys" :key="key">
          <span :style="{background:colors[key]}">{{ key }}</span>
          <strong>{{ run[key] }} 号</strong>
        </div>
      </div>
      <svg viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true">
        <path v-for="(item,i) in items" :key="item.id"
          :d="'M0 '+(item.source*50+25)+' C50 '+(item.source*50+25)+' 50 '+(i*50+25)+' 100 '+(i*50+25)"
          fill="none" :stroke="item.wrong?'var(--signal)':colors[item.id]" :stroke-dasharray="item.wrong?'4 3':'none'" stroke-width="2" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="call-items">
        <div v-for="item in items" :key="item.id" :class="{bad:item.wrong}">
          <span :style="{background:colors[item.id]}">{{ item.id }}</span>
          <strong>{{ idle[item.actual] }}%</strong>
          <small>{{ item.wrong ? '错配' : '来自' }} {{ item.actual }}</small>
        </div>
      </div>
    </div>
    <div class="split"><small>上图标注实际来源，方便对照</small><strong>配错 {{ bad }} / 3</strong></div>
    <div class="switches">
      <span>结果正文</span>
      <button :aria-pressed="!echo" @click="echo=false">只写空闲率</button>
      <button :aria-pressed="echo" @click="echo=true">同时写实验号</button>
    </div>
    <div class="records">
      <small>0324 模板中的结果顺序，仅摘出正文数值</small>
      <div v-for="(line,i) in [keys,items.map(r=>r.actual)]" :key="i" class="line">
        <span>{{ i===0?'基准':'当前' }}</span>
        <span class="result" v-for="(key,j) in line" :key="j" :class="{changed:key!==keys[j]}">{{ visible(key) }}</span>
      </div>
      <div class="band" aria-hidden="true">
        <span :style="{width:prefix/sample.length*100+'%',background:'var(--mint)'}">{{ prefix }}</span>
        <span v-if="!same" class="delta">{{ sample.length-prefix }}</span>
      </div>
      <small>绿色为从开头连续相同的 token，橙色为首次分叉后剩下的部分。两行均为 {{ sample.length }} 个 token。</small>
    </div>
    <template #reading>
      <b>{{ bad ? '应用记录里有 '+bad+' 条结果挂错了调用。' : '应用记录里三条调用都配对正确。' }}</b>
      共同前缀 {{ prefix }} / {{ sample.length }}。
      <template v-if="same">当前顺序与基准相同。{{ order===0 ? '试试 BCA，让第二条先返回。' : '结果按发起顺序写回，完成先后不影响这次回放。' }}</template>
      <template v-else>切换前两种写法，模型输入保持不变。{{ echo ? '正文里的实验号仍能表明空闲率来自谁。' : '只看空闲率，模型缺少给每份结果定位的编号。' }}</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.permutations{justify-content:flex-start}
.flow{display:grid;grid-template-columns:minmax(70px,.8fr) minmax(28px,1fr) minmax(105px,1.1fr);align-items:center}
.flow svg{display:block;width:100%;height:150px}
.call-items{display:grid;grid-template-rows:repeat(3,50px);align-items:center}
.call-items div{height:40px;border-radius:8px;background:var(--wash);display:flex;align-items:center;justify-content:center;gap:clamp(3px,1vw,9px);font-size:13px}
.call-items div.bad{outline:1px dashed var(--signal)}
.call-items span{color:var(--dark);border-radius:50%;text-align:center;font:600 12px/20px system-ui;width:20px}
.call-items small{font-size:11px}
.records{display:grid;gap:8px}
.line{display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr));align-items:center;gap:4px;text-align:center;font-size:12px}
.line .result{font-weight:600;background:var(--wash);border-radius:5px;padding:5px 2px;word-break:keep-all;line-height:1.5}
.line .changed{background:var(--sand);color:var(--dark)}
.delta{background:var(--sand);flex:1}
@media(max-width:420px){.article-experiment .permutations{display:grid;grid-template-columns:auto repeat(3,minmax(0,1fr))}.permutations>span{grid-row:span 2}.permutations button{padding:6px 1px}.call-items div{font-size:12px}.call-items span{width:17px;line-height:17px}.line{font-size:11px}}
</style>
