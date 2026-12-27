<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const modes = ['按分数 · IoU', '按分数 · 覆盖比例', '按底边 · 覆盖比例']
const mode = ref(0)
const threshold = ref(0.65)
const scoreFilter = ref(false)
const swap = ref(false)
const stamp = { x: 220, y: 86, w: 32, h: 40 }
type Rect = typeof stamp
type Box = Rect & { id: string, label: string, score: number, color: string }

const candidates = computed<Box[]>(() => [
  { id: 'A', label: '整张卡', x: 104, y: 74, w: 160, h: 112, score: 0.82, color: '#92335a' },
  { id: 'B', label: '正好', ...stamp, score: swap.value ? 0.93 : 0.88, color: '#00715e' },
  { id: 'C', label: '偏 8 px', ...stamp, x: 228, score: swap.value ? 0.88 : 0.93, color: '#4931b7' }
])
function overlap(a: Rect, b: Rect, coverage = false) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  const union = a.w * a.h + b.w * b.h - w * h
  return w * h / (coverage ? b.w * b.h : union)
}
const result = computed(() => {
  const priority = (b: Box) => mode.value === 2 ? b.y + b.h : b.score
  const boxes = [...candidates.value].sort((a, b) => priority(b) - priority(a))
  const kept: Box[] = []
  const log = boxes.map(box => {
    if (scoreFilter.value && box.score < 0.90)
      return { box, note: '未过分数线' }
    const earlier = kept.map(b => ({ id: b.id, ratio: overlap(b, box, mode.value !== 0) }))
    const hit = earlier.find(b => b.ratio > threshold.value)
    if (hit) return { box, note: hit.id + ' 删去它 · ' + hit.ratio.toFixed(3) }
    kept.push(box)
    const largest = Math.max(...earlier.map(b => b.ratio))
    return { box, note: earlier.length ? '保留 · ' + largest.toFixed(3) : '最先保留' }
  })
  const best = Math.max(...kept.map(b => overlap(b, stamp)))
  return { log, kept, best }
})
</script>

<template>
  <ArticleExperiment title="同一枚邮票，换个分母还能留下吗？" hint="只看左侧卡片。B 的绿框正好覆盖邮票，C 的紫色虚框向右偏 8 像素。三种规则都在同一组里去重。">
    <div class="switches" role="group" aria-label="选择非极大值抑制的排序和重叠度">
      <button v-for="(name, i) in modes" :key="name" :aria-pressed="mode === i" @click="mode = i">{{ name }}</button>
    </div>
    <label class="slider">去重阈值<input v-model.number="threshold" type="range" min="0.05" max="0.95" step="0.01"><b>{{ threshold.toFixed(2) }}</b></label>
    <div class="switches">
      <button :aria-pressed="swap" @click="swap = !swap">交换 B 和 C 的分数</button>
      <button :aria-pressed="scoreFilter" @click="scoreFilter = !scoreFilter">先筛掉低于 0.90 的框</button>
    </div>
    <div class="scenes">
      <div v-for="(boxes, i) in [candidates, result.kept]" :key="i">
        <small>{{ i ? '可以编号' : '原始候选' }} · {{ boxes.map(b => b.id).join(' ') }}</small>
        <svg viewBox="94 64 180 132" role="img" :aria-label="(i ? '保留' : '输入') + boxes.map(b => b.label).join('、')">
          <rect x="104" y="74" width="160" height="112" fill="#fff1d6"/>
          <path d="M184 86V174 M195 136H252 M195 151H252 M195 166H252" stroke="#cbbda4"/>
          <rect x="115" y="87" width="58" height="79" fill="#f7bb88"/>
          <circle cx="153" cy="106" r="11" fill="#fff0b9"/>
          <path d="M115 124L133 105L159 132L173 118V166H115Z" fill="#6686a1"/>
          <path d="M115 141L152 121L173 133V166H115Z" fill="#384563"/>
          <path d="M115 145Q132 141 143 146T173 143V166H115Z" fill="#7eb1b3"/>
          <rect x="220" y="86" width="32" height="40" fill="#ec8555"/>
          <path d="M236 93L239 102H247L240 108L243 117L236 112L229 117L231 108L225 102H233Z" fill="#fff1cc"/>
          <rect v-for="b in boxes" :key="b.id" :x="b.x" :y="b.y" :width="b.w" :height="b.h" :stroke="b.color" stroke-width="3" :stroke-dasharray="b.id === 'C' ? '5 3' : 'none'" fill="none"/>
        </svg>
      </div>
    </div>
    <div class="log">
      <small>候选框</small><small>分数</small><small>判定 · {{ mode ? '覆盖比例' : 'IoU' }}</small>
      <template v-for="{ box, note } in result.log" :key="box.id">
        <span>{{ box.id }} · {{ box.label }}</span>
        <span>{{ box.score.toFixed(2) }}</span>
        <span>{{ note }}</span>
      </template>
    </div>
    <template #reading>
      去重后有 <b>{{ result.kept.length }}</b> 个候选可以编号，和目标邮票的最高 IoU 为 <b>{{ result.best.toFixed(3) }}</b>。
      {{ result.best === 1 ? '准确的框还在，选对编号就能涂准。' : result.best === 0.6 ? '最好的选择也要多涂右边一条。' : '只剩整张卡可选。' }}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.scenes{display:grid;grid-template-columns:1fr 1fr;gap:10px;text-align:center}
.scenes svg{display:block;width:100%;max-height:185px;margin-top:5px;background:#302f49;border-radius:10px}
.log{display:grid;grid-template-columns:1fr .65fr 1.6fr;align-items:center;gap:5px 4px;font-size:13px}
@media(max-width:420px){.log{font-size:12px}.scenes{gap:6px}}
</style>
