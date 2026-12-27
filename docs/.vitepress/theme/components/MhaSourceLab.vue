<script setup lang="ts">
import { computed, ref } from 'vue'

const tokens = ['下', '雨', '了']
const modes = ['换轴 · 因果', '直排 · 因果', '换轴 · 无掩码']
const mode = ref(1)
const head = ref(1)
const source = ref(1)
const delta = ref(100)

// A slot holds D contiguous channels. Track the original (token, head) of each slot.
const slots = computed(() => tokens.map((_, s) => {
  const block = mode.value === 1 ? head.value * 3 + s : 2 * s + head.value
  return { token: Math.floor(block / 2), head: block % 2 }
}))
const matrix = computed(() => tokens.map((_, t) => {
  const size = mode.value === 2 ? 3 : t + 1
  return tokens.map((_, j) => {
    const hits = slots.value.slice(0, size).filter(item => item.token === j).length
    return { value: hits / size, label: hits === 0 ? '0' : hits === size ? '1' : hits + '/' + size }
  })
}))
const leaks = computed(() => matrix.value.reduce((sum, row, t) =>
  sum + row.filter((cell, j) => t < j && cell.value > 0).length, 0))
const change = (v: number) => v > 0 ? '+' + Number((delta.value * v).toFixed(2)) : '0'
function reset() {
  mode.value = 1
  head.value = 1
  source.value = 1
  delta.value = 100
}
</script>

<template>
  <section class="mha-source" aria-label="输入位置对注意力输出的影响矩阵">
    <div class="choices" role="group" aria-label="切头方式和注意力掩码">
      <button v-for="(name, i) in modes" :key="name" type="button" :aria-pressed="mode === i"
        @click="mode = i">{{ name }}</button>
    </div>
    <div class="tools">
      <div class="heads" role="group" aria-label="查看哪个头">
        <button v-for="h in [0,1]" :key="h" type="button" :aria-pressed="head === h"
          @click="head = h">头 {{ h }}</button>
      </div>
      <label>扰动 <input type="range" min="10" max="120" step="10" v-model.number="delta">
        <b>+{{ delta }}</b></label>
    </div>
    <div class="route">
      <div v-for="(s, i) in slots" :key="i" :class="{ active: s.token === source }">
        <span>V 槽 {{ i }}</span>
        <strong>{{ tokens[s.token] }} · 头 {{ s.head }}</strong>
      </div>
    </div>
    <div class="legend">点列头改变输入位置，同一行的四个通道一起加。</div>
    <div class="grid">
      <span>输入 →</span>
      <button v-for="(token, j) in tokens" :key="token" type="button"
        :aria-pressed="source === j" @click="source = j">{{ token }}</button>
      <span>变化量</span>
      <template v-for="(row, t) in matrix" :key="t">
        <span>{{ tokens[t] }} · 出</span>
        <div v-for="(cell, j) in row" :key="j"
          :class="{ active: j === source, future: j > t && cell.value > 0 }" class="cell"
          :style="{ '--weight': cell.value * 48 + '%' }">
          <span v-if="j > t && cell.value > 0" class="flag" aria-label="未来输入">!</span>{{ cell.label }}
        </div>
        <b :class="{ future: source > t && row[source].value > 0 }">{{ change(row[source].value) }}</b>
      </template>
    </div>
    <div class="status" aria-live="polite">
      <span v-if="leaks" class="future">! 有 {{ leaks }} 格读到了未来。</span>
      <span v-else-if="mode === 1">右上角全零，但槽 1 拿错了词。</span>
      <span v-else>右上角全零，三个槽都对齐。</span>
      <button type="button" @click="reset">复位</button>
    </div>
  </section>
</template>

<style scoped>
.mha-source {
  --a:var(--read-accent,var(--vp-c-brand-1));
  --muted:var(--read-faint,var(--vp-c-text-2));
  --line:var(--read-hairline,var(--vp-c-divider));
  --wash:color-mix(in srgb,var(--a) 10%,transparent);
  --warn:color-mix(in srgb,#ee6733 66%,var(--read-ink,var(--vp-c-text-1)));
  margin:26px 0; padding:clamp(12px,3vw,22px); border:1px solid var(--line);
  border-radius:18px; color:var(--read-ink,var(--vp-c-text-1));
  font:14px/1.5 system-ui,sans-serif; font-variant-numeric:tabular-nums;
}
.mha-source button {
  font:inherit; color:inherit; border:1px solid var(--line); cursor:pointer;
  min-height:40px; padding:5px; border-radius:9px;
}
.mha-source button[aria-pressed=true] {font-weight:650; background:var(--wash); border-color:var(--a)}
.mha-source :is(button,input):focus-visible {outline:2px solid var(--a); outline-offset:2px}
.choices,.route {display:grid; grid-template-columns:repeat(3,1fr); gap:5px}
.tools,.heads,.tools label,.status {display:flex; align-items:center; gap:6px}
.tools,.status {flex-wrap:wrap; justify-content:space-between}
.tools {margin:12px 0 16px; column-gap:16px}
.heads button {min-width:48px}
.tools label {flex:1; min-width:155px; max-width:325px}
.tools input {min-width:50px; width:0; flex:1; accent-color:var(--a); height:32px}
.tools b {color:var(--a); min-width:3em; text-align:right}
.route>div {display:grid; text-align:center; padding:7px 0; border-radius:9px; background:var(--wash)}
.route span,.legend,.grid>span,.status {color:var(--muted); font-size:13px}
.active {box-shadow:inset 0 0 0 1.4px var(--a)}
.legend {margin:16px 0 7px}
.grid {display:grid; align-items:center; grid-template-columns:3.3em repeat(3,1fr) 4.3em; gap:5px; text-align:center}
.cell {
  position:relative; font-size:16px; font-weight:600; line-height:48px;
  background:color-mix(in srgb,var(--tone,var(--a)) var(--weight),transparent);
  border:1px solid var(--line); border-radius:8px;
}
.future {--tone:var(--warn); color:var(--warn); font-weight:650}
.cell.future {color:inherit}
.flag {position:absolute; inset:3px 5px auto auto; line-height:1; font-size:12px}
.status {margin-top:12px}
.status button {padding:4px 12px}
@media(max-width:540px){
  .mha-source,.route span,.legend,.grid>span,.status {font-size:12px}
  .grid {gap:3px; grid-template-columns:3em repeat(3,1fr) 4em}
  .cell {font-size:14px}
  .choices button {padding:4px 1px}
}
</style>
