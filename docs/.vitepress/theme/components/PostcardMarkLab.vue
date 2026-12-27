<script setup lang="ts">
import { ref, computed } from 'vue'

const cases = ['候选齐全', '漏掉邮票', '右移 8 像素']
const mode = ref(0)
const swap = ref(false)
const answer = ref(3)
const cards = [104, 296]
type Rect = {x: number; y: number; w: number; h: number}
const goal = { x: 220, y: 86, w: 32, h: 40 }
const intersection = (m: Rect) => {
  const w = Math.min(goal.x + goal.w, m.x + m.w) - Math.max(goal.x, m.x)
  const h = Math.min(goal.y + goal.h, m.y + m.h) - Math.max(goal.y, m.y)
  return Math.max(0, w) * Math.max(0, h)
}
const marks = computed(() => {
  const items = []
  for (const i of [0, 1, 2, 3]) {
    const stamp = i >= 2
    if (stamp && mode.value === 1) continue
    const side = i % 2
    const rect = stamp
      ? {...goal, x: cards[side] + 116 + (i === 2 && mode.value === 2 ? 8 : 0)}
      : { x: cards[side], y: 74, w: 160, h: 112 }
    const area = rect.w * rect.h
    const hit = intersection(rect)
    const id = swap.value ? (i ^ 1) + 1 : i + 1
    items.push({ ...rect, id, area, hit, iou: hit / (area + goal.w * goal.h - hit),
      title: (side ? '右侧' : '左侧') + (stamp ? '邮票' : '整张明信片'),
      cx: rect.x + rect.w / 2, cy: stamp ? 36 : 222, edge: stamp ? rect.y : rect.y + rect.h })
  }
  return items
})
const picked = computed(() => marks.value.find(m => m.id === answer.value)!)
const pixels = computed(() => {
  const hit = picked.value.hit
  const total = goal.w * goal.h + picked.value.area - hit
  return [
    { label: '涂对', n: hit },
    { label: '漏涂', n: goal.w * goal.h - hit },
    { label: '多涂', n: picked.value.area - hit }
  ].map(item => ({ ...item, percent: item.n * 100 / total }))
})
const best = computed(() => Math.max(...marks.value.map(m => m.iou)))
const note = computed(() => {
  if (mode.value === 1) return '邮票还在图里，候选里却只有整张卡。只换一个编号，无法把它单独选出来。'
  if (picked.value.iou < best.value) return '还有更贴合目标的候选。沿引线找到靠仙人掌那张卡上的邮票，点它的编号。'
  if (mode.value === 2) return '已经选到最贴合的候选。左边漏了一条，右边却多涂了一条。'
  return '选中的区域与目标重合。试试交换编号，观察同一个答案会涂到哪里。'
})
function changeCase(index: number) {
  mode.value = index
  swap.value = false
  answer.value = index === 1 ? 1 : 3
}
</script>

<template>
  <section class="postal" aria-label="明信片区域选择实验">
    <div class="cases" role="group" aria-label="选择候选的质量">
      <button type="button" v-for="(name,i) in cases" :key="i"
        :aria-pressed="mode === i" @click="changeCase(i)">{{ name }}</button>
    </div>
    <div class="question">给靠近仙人掌的那张明信片上的邮票涂绿色。</div>
    <div class="scene">
      <svg viewBox="0 0 480 260" role="img" aria-label="左边有一盆仙人掌，右边平放着两张各有一枚橙色邮票的明信片。绿色叠层为选中区域。">
        <defs>
          <linearGradient id="postcard-sky" x1="0" y1="0" x2="1" y2="1">
            <stop stop-color="#363651" /><stop offset="1" stop-color="#20243e" />
          </linearGradient>
          <pattern id="postcard-lines" width="18" height="18" patternUnits="userSpaceOnUse">
            <path d="M0 18V0H18" fill="none" stroke="#dae6ff" stroke-opacity=".09" />
          </pattern>
        </defs>
        <path fill="url(#postcard-sky)" d="M0 0h480v260H0z"/>
        <path fill="url(#postcard-lines)" d="M0 0h480v260H0z"/>
        <g transform="translate(50 152)">
          <ellipse cx="5" cy="32" rx="28" ry="6" fill="#11142d" opacity=".55" />
          <g stroke-linejoin="round" stroke-linecap="round" fill="none">
            <path d="M0 2V-61M0-21H-18Q-25-21-25-31V-43M0-36H17Q24-36 24-44V-54" stroke="#579078" stroke-width="16"/>
            <path d="M-3 2V-61M-8-19H-18Q-27-19-27-31V-43M6-38H15Q21-38 21-44V-54" stroke="#98cf99" stroke-width="3"/>
          </g>
          <path d="M0-65Q-16-76-6-76Q0-89 4-75Q19-76 0-65" fill="#ffb38f"/>
          <path d="M-22 0H22L17 29H-17Z" fill="#ca7864"/>
          <path d="M-22 0H3L-1 29H-17Z" fill="#e39373"/>
          <rect x="-25" y="-4" width="50" height="9" rx="2" fill="#ffc494"/>
          <path d="M-18 16L-11 11L-4 16L3 11L10 16L17 11" stroke="#ffe0ad" fill="none" stroke-width="2"/>
        </g>
        <g v-for="(x,i) in cards" :key="i" :transform="'translate('+x+' 74)'">
          <rect x="3" y="6" width="160" height="112" fill="#10142d" opacity=".6"/>
          <rect width="160" height="112" fill="#fff1d6"/>
          <path d="M80 12V100M91 62H148M91 77H148M91 92H148" stroke="#cbbda4"/>
          <rect x="11" y="13" width="58" height="79" fill="#f7bb88"/>
          <circle cx="49" cy="32" r="11" fill="#fff0b9"/>
          <path d="M11 50L29 31L55 58L69 44V92H11Z" :fill="i ? '#9988a3':'#6686a1'"/>
          <path d="M11 67L48 47L69 59V92H11Z" fill="#384563"/>
          <path d="M11 71Q28 67 39 72T69 69V92H11Z" fill="#7eb1b3"/>
          <path d="M28 76H49M44 80H59M21 85H38" stroke="#ffefd1" stroke-width="1.5"/>
          <path d="M11 98H52M56 98H69" stroke="#947e70" stroke-width="2"/>
          <rect x="116" y="12" width="32" height="40" fill="#ec8555"/>
          <rect x="119" y="15" width="26" height="34" fill="none" stroke="#ffedc8" stroke-width="1.6" stroke-dasharray="2 2"/>
          <path d="M132 19L135 28L143 28L136 34L139 43L132 38L125 43L127 34L121 28L129 28Z" fill="#fff1cc"/>
          <circle cx="97" cy="32" r="11" stroke="#987361" stroke-width="1.3" fill="none"/>
          <path d="M83 36L111 27M85 40L110 32" stroke="#987361" stroke-width="1.4"/>
        </g>
        <g v-for="m in marks" :key="m.id">
          <rect :x="m.x" :y="m.y" :width="m.w" :height="m.h"
            :stroke="m.id === answer ? '#39ffd6':'#635594'" :stroke-dasharray="m.id === answer ? 'none':'4 2'"
            :fill="m.id === answer ? '#00bb80':'none'" fill-opacity=".55" stroke-width="2.2"/>
          <path :d="'M'+m.cx+' '+m.edge+'V'+m.cy" :stroke="m.id === answer ? '#6cffd2':'#e0dafa'" stroke-width="1.7"/>
        </g>
      </svg>
      <button v-for="m in marks" :key="m.id" type="button" class="mark"
        :style="{left: 100*m.cx/480+'%', top: 100*m.cy/260+'%'}" @click="answer = m.id"
        :aria-label="'选择编号 '+m.id+'，'+m.title" :aria-pressed="answer === m.id">{{ m.id }}</button>
    </div>
    <div class="toolbar"><span>点编号选择区域，绿色为选区。</span>
      <button type="button" :aria-pressed="swap" @click="swap = !swap">{{ swap ? '恢复编号' : '交换编号' }}</button>
    </div>
    <div aria-live="polite">
      <div class="results">
        <div>回答 {{ answer }}<b>{{ picked.title }}</b></div>
        <div>选中 IoU<b>{{ picked.iou.toFixed(3) }}</b></div>
        <div>最高 IoU<b>{{ best.toFixed(3) }}</b></div>
      </div>
      <div class="union" aria-hidden="true">
        <span v-for="p in pixels" :key="p.label" :style="{ width:p.percent+'%' }" />
      </div>
      <div class="pixel-key">
        <span v-for="p in pixels" :key="p.label">{{ p.label }} {{ p.n }}</span>
      </div>
      <div class="pixel-hint">整条表示两块区域的并集。涂对的像素占比就是选中 IoU。</div>
      <div class="note">{{ note }}</div>
    </div>
  </section>
</template>

<style scoped>
.postal {
  --accent:var(--read-accent,#cbb2ff); --line:var(--read-hairline,#ffffff28); --dim:var(--read-faint,#c6bfcc);
  background:color-mix(in srgb,var(--accent) 4%,transparent); border:1px solid var(--line); border-radius:18px;
  padding:clamp(10px,3vw,22px); margin:28px 0; color:var(--read-ink,#faf8ff);
  font:14px/1.55 system-ui,sans-serif; font-variant-numeric:tabular-nums
}
.postal button {font:inherit;color:inherit;cursor:pointer;border:1px solid var(--line);border-radius:9px;min-height:40px;padding:6px}
.postal button:focus-visible {outline:2px solid var(--accent);outline-offset:3px}
.postal .mark:focus-visible {outline-color:white}
.cases {display:grid;grid-template-columns:1fr 1fr 1.15fr;gap:5px}
.cases button[aria-pressed=true] {border-color:var(--accent);background:color-mix(in srgb,var(--accent) 18%,transparent);font-weight:650}
.question {text-align:center;margin:17px 0 12px;font-weight:600}
.scene {position:relative}
.scene svg {display:block;width:100%;height:auto;border-radius:12px}
.postal .mark {position:absolute;transform:translate(-50%,-50%);width:clamp(30px,7vw,42px);aspect-ratio:1;
  border-radius:50%;min-height:0;background:#29233f;border:1.5px solid #e0dafa;color:white;padding:0;font-size:16px;font-weight:700}
.postal .mark[aria-pressed=true] {border-color:#aaffd7;color:#113935;background:#87efc4;box-shadow:0 0 0 4px #75ffd525}
.toolbar {display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:13px;color:var(--dim);margin:8px 0 14px}
.toolbar button {flex-shrink:0;color:var(--accent);padding-inline:10px}
.results {border-top:1px solid var(--line);display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:5px;padding-top:12px;color:var(--dim);font-size:13px}
.results b {display:block;font-size:16px;color:var(--accent);margin-top:3px}
.union {display:flex;overflow:hidden;border-radius:6px;height:10px;margin-top:12px}
.pixel-key {display:flex;flex-wrap:wrap;gap:4px 8px;justify-content:space-between;margin:6px 0;font-size:12px}
.pixel-key span::before {content:'';display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}
.union span,.pixel-key span::before {background:#4fb599}
.union span:nth-child(2),.pixel-key span:nth-child(2)::before {background:#e99b5e}
.union span:nth-child(3),.pixel-key span:nth-child(3)::before {background:#9e92da}
.pixel-hint {font-size:12px;color:var(--dim)}
.note {margin-top:12px;color:var(--dim);font-size:13px}
@media(max-width:540px) {
  .postal,.toolbar,.results,.note {font-size:12px}
  .cases button {padding:5px 1px}
  .results b {font-size:13px}
  .toolbar button {padding-inline:6px}
}
</style>
