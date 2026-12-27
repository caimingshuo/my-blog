<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const gop = ref(16)
const parts = ref(4)
const workers = ref(2)
const N = 48
const percent = (n:number, total = N) => (100 * n / total) + '%'
const keys = computed(() => Array.from({length:N/gop.value}, (_, i) => i * gop.value))
const plan = computed(() => {
  const loads = Array<number>(workers.value).fill(0)
  const size = N / parts.value
  const chunks = Array.from({length:parts.value}, (_, i) => {
    const s = i * size
    const k = s - s % gop.value
    const cost = s - k + size
    const slot = loads.indexOf(Math.min(...loads))
    const start = loads[slot]
    loads[slot] += cost
    return { id:i + 1, s, k, slot, cost, start, extra:s - k }
  })
  const work = loads.reduce((a,b) => a+b, 0)
  const time = Math.max(...loads)
  return { chunks, size, loads, work, time, scale:Math.max(N, time) }
})
</script>

<template>
  <ArticleExperiment title="第 12 帧开工，要从哪一帧读起？"
    hint="上图按视频帧号对齐。下图把每次返回一帧的成本都设为 1，再按片段编号派给最先空闲的进程。">
    <div class="switches">
      <button v-for="g in [16,12]" :key="g" :aria-pressed="gop===g" @click="gop=g">每 {{ g }} 帧一个关键帧</button>
    </div>
    <div class="switches">
      <span>等分</span>
      <button v-for="p in [1,2,3,4,6,8,12,16]" :key="p" :aria-pressed="parts===p" @click="parts=p">{{ p }} 段</button>
    </div>
    <div class="split">
      <span><i class="warm"></i>回读丢弃 <i class="keep"></i>交付评测</span>
      <small>竖线标关键帧</small>
    </div>
    <div class="tracks">
      <div class="row axis" aria-hidden="true">
        <span>段号</span>
        <div><span v-for="k in keys" :key="k" :style="{left:percent(k)}">{{ k }}</span><span style="right:0">48</span></div>
        <span>帧数</span>
      </div>
      <div v-for="c in plan.chunks" :key="c.id" class="row"
        :aria-label="`第 ${c.id} 段从 ${c.k} 读起，丢弃 ${c.extra} 帧，交付 ${c.s} 到 ${c.s+plan.size-1} 帧`">
        <span>{{ c.id }}</span>
        <div class="track">
          <i class="warm" :style="{left:percent(c.k),width:percent(c.extra)}"></i>
          <i class="keep" :style="{left:percent(c.s),width:percent(plan.size)}"></i>
          <i v-for="k in keys" :key="k" class="key" :style="{left:percent(k)}"></i>
        </div>
        <span>{{ c.extra }}+{{ plan.size }}</span>
      </div>
    </div>
    <div class="switches">
      <span>模拟排队</span>
      <button v-for="w in [1,2,3]" :key="w" :aria-pressed="workers===w" @click="workers=w">{{ w }} 进程</button>
    </div>
    <div class="tracks">
      <div v-for="(load,slot) in plan.loads" :key="slot" class="row">
        <span>P{{ slot+1 }}</span>
        <div class="track queue">
          <span v-for="c in plan.chunks.filter(x=>x.slot===slot)" :key="c.id"
            :style="{left:percent(c.start,plan.scale),width:percent(c.cost,plan.scale)}"
            :title="'第 '+c.id+' 段，成本 '+c.cost" :aria-label="'第 '+c.id+' 段，成本 '+c.cost">
            <i class="warm" :style="{width:percent(c.extra,c.cost)}"></i>
            <i class="keep" :style="{width:percent(plan.size,c.cost)}"></i>
            <em v-if="c.cost/plan.scale>=0.11">{{ c.id }}</em>
          </span>
        </div>
        <span>{{ load }}</span>
      </div>
      <small>条内数字为段号，横轴从 0 到 {{ plan.scale }}。斜纹表示空闲或已结束。</small>
    </div>
    <template #reading>
      交付 48 帧，另有 <b>{{ plan.work - N }} 帧</b>读完就丢，合计 {{ plan.work }} 帧。模拟完工时间为
      <b>{{ plan.time }}</b>，平均负载为 {{ (plan.work/workers).toFixed(1) }}。
      {{ plan.work === N ? '每个起点都落在关键帧上。' : '把起点对齐到关键帧，可以消掉图中橙色的工作。' }}
      {{ plan.time > plan.work/workers ? '各进程收工有先后，还有负载不均的损失。' : '这次各进程同时收工。' }}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.tracks{display:grid;gap:5px}
.row{display:grid;grid-template-columns:2rem minmax(0,1fr) 3rem;gap:6px;align-items:center;font-size:12px}
.row>span:last-child{text-align:right}
.axis{color:var(--faint)}
.axis>div,.track{position:relative;height:18px}
.axis>div>span,.track>i,.queue>span{position:absolute;height:100%}
.track{background:var(--wash);border-radius:3px}
.warm{background:var(--sand)}
.keep{background:var(--mint)}
.key{border-left:1px dashed color-mix(in srgb,var(--ink) 60%,var(--dark))}
.split i{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px}
.queue{height:23px;background:var(--hatch);overflow:hidden}
.queue>span{display:flex;border-right:1px solid var(--dark);box-sizing:border-box}
.queue em{position:absolute;inset:0;font:600 11px/23px system-ui;color:var(--dark);text-align:center}
</style>
