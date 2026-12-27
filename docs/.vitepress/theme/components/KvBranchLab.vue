<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

// CPU / float64, kv_branch_probe.py. Values rounded to seven significant digits.
const samples = {
  shared: {
    start: 46, end: 67, maxAbs: [0.1506775, 0.154143, 0.1606115, 0.1293825, 0.1238351, 0.1093411, 0.1144385, 0.09355103, 0.09521912, 0.08612926, 0.09970935, 0.09331696, 0.1003191, 0.07060524, 0.08301874, 0.06500265, 0.06704753, 0.06203997, 0.07382304, 0.07639388, 0.06014851],
    top: [78354, 25994, 88848, 55767, 111113, 118204, 10488, 15397, 19097, 19745, 96582, 126773, 61222, 90265, 109219, 3561, 10852, 81813, 5388, 64110, 51008]
  },
  fork: {
    start: 25, end: 46, maxAbs: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    top: [78354, 25994, 88848, 55767, 3351, 118204, 10488, 59658, 19097, 19745, 96582, 126773, 61222, 125187, 109219, 5051, 115719, 81813, 1896, 64110, 51008]
  },
  crop: {
    start: 25, end: 46, maxAbs: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    top: [78354, 25994, 88848, 55767, 3351, 118204, 10488, 59658, 19097, 19745, 96582, 126773, 61222, 125187, 109219, 5051, 115719, 81813, 1896, 64110, 51008]
  },
  duplicate: {
    start: 25, end: 71, maxAbs: [0.03854894, 0.04096695, 0.04804557, 0.04112729, 0.03759954, 0.03971129, 0.04726137, 0.04104828, 0.04736666, 0.04162936, 0.05058688, 0.05172512, 0.06139946, 0.04388842, 0.05011581, 0.04079179, 0.04693947, 0.04598133, 0.05940754, 0.05664997, 0.04997858],
    top: [78354, 25994, 88848, 55767, 3351, 118204, 10488, 59658, 19097, 19745, 96582, 126773, 61222, 125187, 39949, 5051, 115719, 81813, 1896, 64110, 51008]
  }
}
type Strategy = keyof typeof samples
const choices: {id:Strategy, label:string, blocks:string[], action:string}[] = [
  { id:'shared', label:'沿用原对象', blocks:['P','17','71'], action:'17 已经写进缓存。71 接在它后面，意外延续了同一次对话。' },
  { id:'fork', label:'各复制一份', blocks:['P','71'], action:'17 写入自己的副本，原始前缀保持不变。71 从另一份副本开始。' },
  { id:'crop', label:'串行回退', blocks:['P','71'], action:'等 17 完成，再裁掉最后 21 个位置。71 从第 26 个位置开始写。' },
  { id:'duplicate', label:'重复送入前缀', blocks:['P','P','71'], action:'分支拿到了干净的 25 个位置，却又送入完整的 46 个 ID。前缀出现两遍。' }
]
const choice = ref(0)
const index = ref(4)
const variant = computed(() => choices[choice.value])
const run = computed(() => samples[variant.value.id])
const baseline = samples.fork
const deltas = computed(() => run.value.top.map((id,i) => id !== baseline.top[i]))
const changes = computed(() => deltas.value.filter(Boolean).length)
const peak = Math.max(...Object.values(samples).flatMap(s => s.maxAbs))
</script>

<template>
  <ArticleExperiment title="查完 17 再查 71，缓存里还剩谁？"
    hint="P 是公共的 25 个位置。17 和 71 分别代表两段长度为 21 的后缀。图中显示本地随机小模型的实测记录。">
    <div class="switches">
      <button v-for="(item,i) in choices" :key="item.id" :aria-pressed="choice===i" @click="choice=i">{{ item.label }}</button>
    </div>
    <div class="history">
      <div class="split"><span>单独查 71</span><small>从头算 46 个位置</small></div>
      <div class="band"><span class="prefix">P</span><span class="second">71</span></div>
      <div class="split"><span>复用后查 71</span><small>已有 {{ run.start }} + 送入 {{ run.end-run.start }} = {{ run.end }}</small></div>
      <div class="band">
        <span v-for="(block,i) in variant.blocks" :key="i" :class="i===0 ? 'prefix' : block==='71' ? 'second' : 'extra'">{{ block }}</span>
      </div>
      <small>{{ variant.action }}</small>
    </div>
    <div class="chart">
      <div class="split"><span>每个位置的最大 logit 绝对差</span><small>统一上限 {{ peak.toFixed(3) }}</small></div>
      <div class="columns" aria-hidden="true">
        <div v-for="(err,i) in run.maxAbs" :key="i" :class="{focus:i===index}">
          <i :class="{change:deltas[i]}" :style="{height:100*err/peak+'%'}"></i>
        </div>
      </div>
      <div class="split"><small>1</small><small>橙柱表示第一名改变</small><small>21</small></div>
    </div>
    <label class="slider">后缀位置
      <input type="range" min="1" max="21" step="1" :value="index+1" @input="index=Number(($event.target as HTMLInputElement).value)-1">
      <b>{{ index+1 }} / 21</b>
    </label>
    <template #reading>
      在第 {{ index+1 }} 个后缀 token 后，最大绝对差为 <b>{{ run.maxAbs[index].toFixed(5) }}</b>。
      预测下一步的第一名 ID 从头算是 {{ baseline.top[index] }}，复用后是 {{ run.top[index] }}。
      这 21 次预测里有 <b>{{ changes }} 次</b>第一名改变。
      {{ changes && !deltas[index] ? '只看当前位置的第一名，发现不了别处的偏差。' : '' }}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.history,.chart{display:grid;gap:6px}
.band>span{flex:0 0 29.5775%;font-weight:600}
.band .prefix{background:var(--sky);flex-basis:35.2113%}
.band .second{background:var(--mint)}
.band .extra{background:var(--sand)}
.columns{display:grid;grid-template-columns:repeat(21,minmax(0,1fr));gap:clamp(2px,.5vw,5px);height:105px;border-bottom:1px solid var(--edge);margin-top:5px}
.columns div{display:flex;align-items:flex-end;background:var(--wash);border-radius:4px 4px 0 0}
.columns i{width:100%;border-radius:3px 3px 0 0;background:var(--sky)}
.columns .change{background:var(--sand)}
.columns .focus{outline:1.5px solid var(--signal);outline-offset:1px}
</style>
