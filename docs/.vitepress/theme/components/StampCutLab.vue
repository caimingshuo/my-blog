<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const weight = ref(1)
const cropped = ref(false)
const brush = ref(1)
const pins = ref<number[]>(Array(25).fill(0))
const star = 12
const cells = Array.from({ length: 25 }, (_, i) => ({
  i, x: i % 5, y: Math.floor(i / 5), orange: i % 5 < 4 && i !== star
}))
const locked = (i: number) => cropped.value && i % 5 === 0
function paint(i: number) {
  if (!locked(i)) pins.value[i] = brush.value
}
function draw(e: PointerEvent) {
  if (e.buttons !== 1 || !e.isPrimary) return
  const board = e.currentTarget as HTMLElement
  if (e.type === 'pointerdown') board.setPointerCapture(e.pointerId)
  const r = board.getBoundingClientRect()
  const x = Math.floor(5 * (e.clientX - r.left) / r.width)
  const y = Math.floor(5 * (e.clientY - r.top) / r.height)
  if (x >= 0 && x < 5 && y >= 0 && y < 5) paint(x + 5 * y)
}
function reset() {
  weight.value = 1
  cropped.value = false
  pins.value.fill(0)
  brush.value = 1
}

// Count each shared side once. Node 26 also represents the fixed paper outside the board.
const source = 25, sink = 26
const edges = cells.flatMap(({ i, x, y, orange }) => {
  const side = (j: number, path: string) => ({ i, j, path, cost: orange === (cells[j]?.orange ?? false) ? 3 : 1 })
  const sides = [
    side(x < 4 ? i + 1 : sink, 'M' + (x + 1) + ' ' + y + 'v1'),
    side(y < 4 ? i + 5 : sink, 'M' + x + ' ' + (y + 1) + 'h1')
  ]
  if (!x) sides.push(side(sink, 'M0 ' + y + 'v1'))
  if (!y) sides.push(side(sink, 'M' + x + ' 0h1'))
  return sides
})

// Edmonds–Karp, capacities in twentieths so equal costs stay equal.
const mask = computed(() => {
  const cap = Array.from({ length: 27 }, () => Array(27).fill(0))
  const scale = 20
  const hard = 2000 * scale // Greater than any feasible sum of finite costs.
  for (const { i, orange } of cells) {
    const pin = locked(i) ? -1 : pins.value[i]
    cap[source][i] = (orange ? 5 : 0) * scale + (pin === 1 ? hard : 0)
    cap[i][sink] = (orange ? 0 : 3) * scale + (pin === -1 ? hard : 0)
  }
  for (const { i, j, cost } of edges) {
    const w = Math.round(weight.value * scale) * cost
    cap[i][j] += w
    cap[j][i] += w
  }
  while (true) {
    const prev = Array(27).fill(-1)
    const queue = [source]
    prev[source] = source
    for (const i of queue) {
      if (prev[sink] !== -1) break
      for (let j = 0; j < 27; j++) {
        if (prev[j] === -1 && cap[i][j] > 0) {
          prev[j] = i
          queue.push(j)
        }
      }
    }
    if (prev[sink] === -1) return cells.map(({ i }) => prev[i] !== -1)
    let delta = Infinity
    for (let j = sink; j !== source; j = prev[j]) delta = Math.min(delta, cap[prev[j]][j])
    for (let j = sink; j !== source; j = prev[j]) {
      cap[prev[j]][j] -= delta
      cap[j][prev[j]] += delta
    }
  }
})
function energy(fg: boolean[]) {
  const cut = edges.filter(e => fg[e.i] !== (fg[e.j] ?? false))
  const color = cells.reduce((s, c) => s + (fg[c.i] === c.orange ? 0 : c.orange ? 5 : 3), 0)
  const length = cut.reduce((s, e) => s + e.cost, 0)
  const hit = cells.filter(c => c.x < 4 && fg[c.i]).length
  const union = 20 + cells.filter(c => c.x === 4 && fg[c.i]).length
  return { color, length, cut, total: color + weight.value * length, hit, union }
}
const best = computed(() => energy(mask.value))
const flipped = computed(() => energy(mask.value.map((v, i) => i === star ? !v : v)))
</script>

<template>
  <ArticleExperiment title="从检测框里剪出一枚邮票" hint="前四列是邮票，第五列是卡纸。选画笔后在原图上点按或拖动，深色线标出分割边界。图外一圈始终是卡纸。">
    <div class="switches" role="group" aria-label="选择初始框">
      <button :aria-pressed="!cropped" @click="cropped = false">放宽到五列</button>
      <button :aria-pressed="cropped" @click="cropped = true">右移框 C</button>
      <button @click="reset">重置</button>
    </div>
    <label class="slider">边界权重 λ<input v-model.number="weight" type="range" min="0" max="6" step="0.05"><b>{{ weight.toFixed(2) }}</b></label>
    <div class="switches" role="group" aria-label="选择种子类型">
      <button v-for="(label, i) in ['＋ 前景', '擦除', '− 背景']" :key="label" :aria-pressed="brush === 1 - i" @click="brush = 1 - i">{{ label }}</button>
      <button @click="pins.fill(0)">清空笔迹</button>
    </div>
    <div class="pair">
      <div>
        <small>原图 · {{ cropped ? '斜线区锁为背景' : '点格子下笔' }}</small>
        <div class="board" @pointerdown="draw" @pointermove="draw">
          <button v-for="c in cells" :key="c.i" class="cell" :class="{ orange: c.orange, locked: locked(c.i) }"
            :aria-label="(c.y + 1) + ' 行 ' + (c.x + 1) + ' 列，' + (c.i === star ? '星星' : c.orange ? '橙色' : '卡纸') + (locked(c.i) ? '，已锁定' : ['，背景种子', '，无种子', '，前景种子'][pins[c.i] + 1])"
            :aria-disabled="locked(c.i)" @click="paint(c.i)">
            {{ c.i === star ? '★' : '' }}
            <span v-if="!locked(c.i) && pins[c.i]">{{ pins[c.i] > 0 ? '+' : '−' }}</span>
          </button>
        </div>
      </div>
      <div>
        <small>最小割 · 绿色会被涂上</small>
        <svg viewBox="0 0 5 5" role="img" :aria-label="'选中邮票内 ' + best.hit + ' 格，卡纸上 ' + (best.union - 20) + ' 格'">
          <rect v-for="c in cells" :key="c.i" :x="c.x" :y="c.y" width="1" height="1"
            :fill="mask[c.i] ? '#77d8b7' : c.orange ? '#ef9967' : '#fff0cf'" stroke="#14253744" stroke-width=".02"/>
          <path d="M2.5 2.16L2.59 2.39L2.85 2.4L2.65 2.57L2.71 2.82L2.5 2.68L2.29 2.82L2.35 2.57L2.15 2.4L2.41 2.39Z" fill="#574127"/>
          <path v-for="e in best.cut" :key="e.path" :d="e.path" stroke="#10374a" stroke-linecap="round" stroke-width=".087"/>
        </svg>
      </div>
    </div>
    <div class="costs">
      <small>分法</small><small>颜色</small><small>边界</small><small>总能量</small>
      <template v-for="(row, i) in (pins[star] ? [best] : [best, flipped])" :key="i">
        <span>{{ i ? '只翻转 ★' : '最小割' }}</span><span>{{ row.color }}</span><span>{{ row.length }} × {{ weight.toFixed(2) }}</span><b>{{ row.total.toFixed(2) }}</b>
      </template>
    </div>
    <template #reading>
      星星{{ mask[star] ? '涂绿' : '留白' }}，邮票 IoU 为 <b>{{ best.hit }}/{{ best.union }} = {{ (best.hit / best.union).toFixed(3) }}</b>。
      {{ pins[star] ? '星星已被指定，擦掉它的笔迹才能比较两种分法。' : Math.abs(best.total - flipped.total) < 1e-9 ? '只翻转星星也能得到相同的最小能量。' : '单独翻转星星，能量会增加 ' + (flipped.total - best.total).toFixed(2) + '。' }}
      <template v-if="cropped">第一列在框外，最多命中 15 格。放宽框可恢复该列原有笔迹。</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;text-align:center}
.pair small{display:block;min-height:3.2em}
.board,.pair svg{width:100%;max-width:215px;margin:auto;display:grid;aspect-ratio:1;box-shadow:0 0 0 1px var(--edge)}
.board{grid-template-columns:repeat(5,minmax(0,1fr));grid-template-rows:repeat(5,minmax(0,1fr));touch-action:none;user-select:none}
.board button.cell{display:grid;place-items:center;min-width:0;min-height:0;border:1px solid #14253724;position:relative;border-radius:0;padding:0;background:#fff0cf;color:#574127;font-size:clamp(16px,4vw,26px);cursor:crosshair}
.board button.orange{background:#ef9967}
.board button.locked{background-image:repeating-linear-gradient(135deg,#14253755 0 2px,transparent 2px 5px);cursor:default}
.board button:not(.locked):hover,.board button:focus-visible{outline:2px solid #10374a;outline-offset:-2px}
.cell span{position:absolute;inset:12%;display:grid;place-items:center;background:#163b52;color:white;border-radius:50%;font:700 16px/1 system-ui}
.pair svg{overflow:visible;display:block}
.costs{display:grid;grid-template-columns:auto auto auto auto;align-items:baseline;gap:6px 3px;text-align:right;font-size:13px}
.costs>:nth-child(4n+1){text-align:left}
@media(max-width:480px){.pair{gap:10px}.costs{font-size:12px}}
@media(min-width:500px){.pair small{min-height:2.2em}}
</style>
