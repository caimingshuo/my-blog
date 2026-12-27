<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const upload = ref(4)
const infer = ref(7)
const mode = ref(2)
const modes = ['同一条流','双流 · 单缓冲','双流 · 双缓冲']
const group = ['①','②','③','④']
type Block = { id: number, start: number, duration: number }

function schedule(policy: number, copy: number, compute: number) {
  const writes: Block[] = []
  const reads: Block[] = []
  const reusable = [0,0]
  let endCopy = 0
  let endCompute = 0
  for (let i=0; i<4; i++) {
    const slot = policy===2 ? i%2 : 0
    const start = Math.max(endCopy, policy===0 ? endCompute : reusable[slot])
    writes.push({ id:i, start, duration:copy })
    endCopy = start + copy
    const next = Math.max(endCompute,endCopy)
    reads.push({ id:i, start:next, duration:compute })
    endCompute = next+compute
    reusable[slot] = endCompute
  }
  return { rows:[writes,reads], end:endCompute }
}
const serial = computed(() => 4*(upload.value+infer.value))
const plan = computed(() => schedule(mode.value,upload.value,infer.value))
const scale = (ms:number) => (100*ms/serial.value)+'%'
</script>

<template>
  <ArticleExperiment title="留在同一台机器上，还要等几次拷贝？" hint="一份 128 MiB 视频帧分成四块。每个编号对应 32 MiB，假定四块都已在锁页内存中。时间为假设值。">
    <div class="switches" role="group" aria-label="传输与推理的安排">
      <button v-for="(m,i) in modes" :key="m" :aria-pressed="mode===i" @click="mode=i">{{m}}</button>
    </div>
    <label class="slider">每块上传<input v-model.number="upload" type="range" min="3" max="9"><b>{{upload}} ms</b></label>
    <label class="slider">每块推理<input v-model.number="infer" type="range" min="3" max="9"><b>{{infer}} ms</b></label>
    <div>
      <div class="split"><strong>从首块上传到末块算完</strong><small>串行 {{serial}} ms</small></div>
      <div class="gantt">
        <template v-for="(row,j) in plan.rows" :key="j">
          <span>{{j?'推理':'上传'}}</span>
          <div class="lane">
            <span v-for="x in row" :key="x.id" :class="{compute:j===1}" class="chunk"
              :style="{left:scale(x.start),width:scale(x.duration)}"
              :title="group[x.id]+' '+x.start+'–'+(x.start+x.duration)+' ms'">
              <span>{{group[x.id]}}</span>
            </span>
            <i :style="{left:scale(plan.end)}"></i>
          </div>
        </template>
        <span></span>
        <div class="ruler">
          <span v-for="i in [0,1,2,3,4]" :key="i">{{serial*i/4}}</span>
        </div>
      </div>
      <small>刻度单位为 ms。竖线标出完工时间，斜纹部分空闲。</small>
    </div>
    <div class="buffers">
      <div v-for="i in (mode===2?2:1)" :key="i">
        <small>显存槽 {{i}} · 32 MiB</small>
        <strong>{{mode===2 ? (i===1?'① → ③':'② → ④') : '① → ② → ③ → ④'}}</strong>
      </div>
    </div>
    <div class="split">
      <span>用时 <b>{{plan.end}} ms</b>，节省 <b>{{serial-plan.end}} ms</b></span>
      <button @click="mode=2;upload=4;infer=7">恢复示例</button>
    </div>
    <template #reading>
      {{mode===0?'同一条流依次执行。即使 CPU 提前返回，上传和推理也没有交叠。':mode===1?'换了流，仍然只有一份显存槽。上传②得等推理①读完，否则会覆盖它的输入。':'上传②从第 '+plan.rows[0][1].start+' ms 开始，推理①同时开始。上传③要复用第一格，最早在第 '+plan.rows[0][2].start+' ms 开始。'}}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.gantt{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 9px;margin:12px 0 2px;align-items:center;font-size:12px}
.lane{position:relative;background:var(--hatch);height:34px;border-radius:5px}
.lane i{position:absolute;width:1px;top:-3px;bottom:-3px;background:currentColor}
.chunk{position:absolute;display:grid;place-items:center;inset-block:0;background:var(--sky);color:var(--dark);border-radius:4px;border-right:1px solid #19293959;overflow:hidden}
.chunk.compute{background:var(--mint)}
.chunk span{font:600 clamp(12px,2vw,16px)/1 system-ui}
.ruler{display:flex;justify-content:space-between;font-size:11px;color:var(--faint)}
.buffers{display:flex;gap:8px}
.buffers div{flex:1;background:var(--wash);padding:7px;border-radius:8px;display:grid;gap:4px;text-align:center}
@media(max-width:480px){.chunk span{font-size:11px}.gantt{font-size:11px;column-gap:5px}}
</style>
