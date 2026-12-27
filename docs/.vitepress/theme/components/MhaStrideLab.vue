<script setup lang="ts">
import { computed, ref } from 'vue'

const names = ['下', '雨', '了']
const layouts = ['先拆再换轴', '直接改形状', '换轴后连续化']
const mode = ref(0)
const cell = ref(3) // Logical pair, head-major
const h = computed(() => Math.floor(cell.value / 3))
const t = computed(() => cell.value % 3)
const headStep = computed(() => mode.value === 0 ? 2 : 6)
const tokenStep = computed(() => mode.value === 0 ? 4 : 2)
const step = (i: number) => Math.floor(i / 3) * headStep.value + (i % 3) * tokenStep.value
const storage = computed(() => mode.value === 2
  ? [0, 1, 4, 5, 8, 9, 2, 3, 6, 7, 10, 11]
  : Array.from({ length: 12 }, (_, i) => i))
const expected = (i: number) => 4 * (i % 3) + 2 * Math.floor(i / 3)
const first = (i: number) => storage.value[step(i)]
const wanted = computed(() => storage.value.indexOf(expected(cell.value)))
const misaligned = computed(() => [0, 1, 2, 3, 4, 5].filter(i => expected(i) !== first(i)).length)
const source = computed(() => Math.floor(first(cell.value) / 4))
const sourceHead = computed(() => (first(cell.value) / 2) % 2)
const details = computed(() => {
  if (source.value > t.value) return '读到了后面的词，即使只看当前位置也会泄露后文。'
  if (source.value < t.value) return '拿到了前面的词，当前位置丢了自己的信息。'
  if (mode.value === 1) return '这一格碰巧相同。再点「下」的头 1 试试看。'
  return mode.value === 0 ? '读对了。底下的数没动，换了沿两个轴行走的步长。'
    : '读对了。数据按头排进新存储，步长和直接改形状时一样。'
})
</script>

<template>
  <section class="stride-lab" aria-label="切头与内存布局实验">
    <div class="methods" role="group" aria-label="切头方式">
      <button v-for="(name, i) in layouts" :key="name" type="button"
        :aria-pressed="mode === i" @click="mode = i">{{ name }}</button>
    </div>
    <div class="legend">
      <span>点选要读的位置 · {{ misaligned }} / 6 格错位</span>
      <span class="stride">stride · {{ [12, headStep, tokenStep, 1].join(' / ') }}</span>
    </div>
    <div class="matrix" role="group" aria-label="按头和词选择数据">
      <span />
      <span v-for="(name, j) in names" :key="name">{{ j }} · {{ name }}</span>
      <template v-for="i in [0, 1]" :key="i">
        <span>头 {{ i }}</span>
        <button v-for="j in [0, 1, 2]" :key="j" type="button"
          :aria-label="'头 ' + i + '，位置 ' + j + '，读到 ' + first(3*i+j) + ' 和 ' + (first(3*i+j)+1)"
          :aria-pressed="cell === 3*i+j" :class="{wrong: expected(3*i+j) !== first(3*i+j)}"
          @click="cell = 3*i+j">
          {{ first(3*i+j) }}，{{ first(3*i+j) + 1 }}
        </button>
      </template>
    </div>
    <div class="legend"><span>{{ mode === 2 ? '新存储' : '原存储' }}</span><span>上排是偏移，下排是值</span></div>
    <div class="memory">
      <div v-for="(v, j) in storage" :key="j"
        :class="{selected: j === step(cell) || j === step(cell)+1, wanted: j === wanted || j === wanted+1}">
        <span>{{ j }}</span><b>{{ v }}</b>
      </div>
    </div>
    <div v-if="step(cell) !== wanted" class="seek">
      <span>实读 {{ step(cell) }}、{{ step(cell)+1 }}</span>
      <span>应读 {{ wanted }}、{{ wanted+1 }}</span>
    </div>
    <div class="result" aria-live="polite">
      <div class="calculation">
        <span>起始偏移</span>
        <b>{{ h }} × {{ headStep }} + {{ t }} × {{ tokenStep }} = {{ step(cell) }}</b>
      </div>
      <div class="trace" :class="{wrong: first(cell) !== expected(cell)}">
        想读「{{ names[t] }}」头 {{ h }} <span>→</span> 读到「{{ names[source] }}」头 {{ sourceHead }}
      </div>
      <div class="note">{{ details }}</div>
    </div>
  </section>
</template>

<style scoped>
.stride-lab {
  --alert:color-mix(in srgb,#ed7341 62%,var(--read-ink,var(--vp-c-text-1)));
  --accent:var(--read-accent, #cbb2ff);
  --line:var(--read-hairline, #ffffff28);
  --dim:var(--read-faint, #c6bfcc);
  --wash:color-mix(in srgb, var(--accent) 14%, transparent);
  margin:28px 0; padding:clamp(12px,3vw,24px); font:14px/1.55 system-ui,sans-serif;
  color:var(--read-ink, #faf8ff); border-radius:18px; border:1px solid var(--line);
  font-variant-numeric:tabular-nums; background:color-mix(in srgb,var(--accent) 4%,transparent)
}
.stride-lab button {border:1px solid var(--line);border-radius:8px;cursor:pointer;color:inherit;min-height:42px;font:inherit}
.stride-lab button[aria-pressed=true] {border-color:var(--accent);background:var(--wash);font-weight:650}
.stride-lab button:focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.methods {display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.legend, .calculation {display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:3px 10px}
.legend {margin:20px 0 8px;color:var(--dim);font-size:13px}
.stride, .calculation b {color:var(--accent);font:600 13px/1.45 ui-monospace,monospace}
.matrix {display:grid;grid-template-columns:auto repeat(3,1fr);align-items:center;gap:6px;text-align:center}
.matrix span {color:var(--dim);font-size:13px}
.matrix span:nth-child(4n + 1) {padding-right:6px}
.matrix button.wrong, .trace.wrong {color:var(--alert)}
.matrix button.wrong[aria-pressed=true] {border-color:var(--alert);background:#ff92521c}
.memory {display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:2px;text-align:center}
.memory span,.memory b {display:block;white-space:nowrap}
.memory span {color:var(--dim);font-size:11px}
.memory b {padding:7px 0;background:var(--wash);border-radius:4px}
.memory .wanted:not(.selected) b {box-shadow:inset 0 0 0 1.5px var(--alert);color:var(--alert)}
.memory .selected b {color:var(--read-ink,var(--vp-c-text-1));background:color-mix(in srgb,var(--accent) 34%,transparent);box-shadow:inset 0 0 0 1.5px var(--accent)}
.memory .selected span {color:var(--accent);font-weight:700}
.seek {display:flex;flex-wrap:wrap;justify-content:space-between;gap:5px;color:var(--accent);font-size:12px;margin-top:7px}
.seek span+span {color:var(--alert)}
.result {padding-top:14px;border-top:1px solid var(--line);margin-top:18px}
.trace {margin:10px 0 4px;font-weight:650}
.trace span {padding-inline:5px;color:var(--dim)}
.note {color:var(--dim);font-size:13px}
@media(max-width:520px){
  .stride-lab,.legend,.note,.matrix span,.stride,.calculation b {font-size:12px}
  .methods button,.matrix button {padding:5px 2px}
  .matrix {gap:4px}
  .memory {gap:1px}
  .trace span {padding-inline:1px}
}
</style>
