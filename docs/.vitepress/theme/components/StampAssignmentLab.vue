<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const rules = ['各自挑', '一对一', '允许漏配']
const names = ['左', '右']
const rule = ref(0)
const columns = ref(3)
const penalty = ref(69)
const masks = computed(() => [[4, columns.value], [2, 0]])
const table = computed(() => names.map((_, i) => masks.value.map(mask => {
  const hit = 5 * mask[i]
  const union = 20 + 5 * mask[1 - i]
  return { hit, union, iou: hit / union }
})))
const cost = (i: number, j: number) => j === 2 ? penalty.value / 100 : 1 - table.value[i][j].iou
// The two real answers each have capacity one. The empty answer is reusable.
const choices = computed(() => {
  const options = rule.value === 2 ? [0, 1, 2] : [0, 1]
  const pairs = options.flatMap(l => options.filter(r => !rule.value || l !== r || l === 2)
    .map(r => ({ picks: [l, r], total: cost(0, l) + cost(1, r) })))
  return pairs.sort((a, b) => a.total - b.total)
})
const best = computed(() => choices.value[0])
const tied = computed(() => Math.abs(best.value.total - choices.value[1].total) < 1e-10)
const mark = (j: number) => j === 2 ? '漏配' : (j + 3) + ' 号'
const fmt = (n: number) => n.toFixed(4)
function reset() {
  rule.value = 0
  columns.value = 3
  penalty.value = 69
}
</script>

<template>
  <ArticleExperiment title="两枚邮票能共用一个编号吗？" hint="矩阵每格都画出左右两枚邮票。绿色是交集，橙色是多选，蓝色是漏选，虚线圈住本行真值。">
    <div class="split">
      <div class="switches" role="group" aria-label="指派规则">
        <button v-for="(label, i) in rules" :key="label" :aria-pressed="rule === i" @click="rule = i">{{ label }}</button>
      </div>
      <button @click="reset">复位</button>
    </div>
    <label class="slider">3 号占右票<input v-model.number="columns" type="range" min="0" max="4"><b>{{ columns }} 列</b></label>
    <label v-if="rule === 2" class="slider">漏配代价<input v-model.number="penalty" type="range" min="0" max="100"><b>{{ (penalty / 100).toFixed(2) }}</b></label>
    <div class="matrix">
      <small>IoU</small><strong>3 号</strong><strong>4 号</strong>
      <template v-for="(row, i) in table" :key="i">
        <strong>{{ names[i] }}票</strong>
        <div v-for="(cell, j) in row" :key="j" class="pair" :class="{ winner: best.picks[i] === j }">
          <svg viewBox="0 0 104 59" role="img"
            :aria-label="names[i] + '票与' + mark(j) + '，交集 ' + cell.hit + ' 格，并集 ' + cell.union + ' 格'">
            <g v-for="(n, side) in masks[j]" :key="side" :transform="'translate(' + (6 + 52 * side) + ' 5)'">
              <rect v-if="i === side" x="-3" y="-3" width="45" height="55" rx="4" fill="none" stroke="currentColor" stroke-dasharray="3 2"/>
              <rect v-for="k in 20" :key="k" :x="(k-1)%4 * 10" :y="Math.floor((k-1)/4) * 10" width="9" height="9" rx="1.5"
                :fill="(k-1)%4 < n ? (side === i ? 'var(--mint)' : 'var(--sand)') : (side === i ? 'var(--sky)' : 'var(--edge)')"/>
            </g>
          </svg>
          <small>{{ cell.hit }} / {{ cell.union }}</small>
          <strong>{{ best.picks[i] === j ? '✓ ' : '' }}{{ fmt(cell.iou) }}</strong>
        </div>
      </template>
    </div>
    <div class="routes" aria-hidden="true">
      <div><span>左票</span><span>右票</span></div>
      <svg viewBox="0 0 160 102" preserveAspectRatio="none">
        <path v-for="(j, i) in best.picks" :key="i" :class="{ miss: j === 2 }"
          :d="'M 0 ' + (25.5 + i * 51) + ' C 75 ' + (25.5 + i * 51) + ' 85 ' + (17 + j * 34) + ' 160 ' + (17 + j * 34)"/>
      </svg>
      <div><span v-for="j in [0,1,2]" :key="j" :class="{ idle: !best.picks.includes(j) }">{{ mark(j) }}</span></div>
    </div>
    <template #reading>
      左票 → {{ mark(best.picks[0]) }}，右票 → {{ mark(best.picks[1]) }}。
      总代价约为 {{ fmt(cost(0, best.picks[0])) }} + {{ fmt(cost(1, best.picks[1])) }} = <b>{{ fmt(best.total) }}</b>。
      <span v-if="rule === 0 && best.picks[0] === best.picks[1]">同一个编号用了两次。</span>
      <span v-if="tied">有多种分法并列最优，图中只画一种。</span>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.matrix{display:grid;grid-template-columns:2.4em repeat(2,minmax(0,1fr));gap:6px;text-align:center;align-items:center}
.pair{display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;gap:2px;padding:8px 4px 4px;border:1px solid var(--edge);border-radius:10px}
.pair svg{width:min(100%,130px);margin-bottom:4px}
.winner{border-color:var(--signal);background:var(--wash);color:var(--signal)}
.routes{display:grid;grid-template-columns:4.6em minmax(0,1fr) 4.6em;align-items:stretch}
.routes>div{display:grid;align-items:center;text-align:center}
.routes span{border-radius:7px;background:var(--wash);line-height:28px}
.routes .idle{color:var(--faint);background:var(--hatch)}
.routes svg{width:100%;height:102px}
.routes path{stroke:var(--signal);fill:none;stroke-width:2.5;vector-effect:non-scaling-stroke}
.routes .miss{stroke:var(--faint);stroke-dasharray:4 3}
</style>
