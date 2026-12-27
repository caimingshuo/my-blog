<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const tokens = ['8', '9', '12', '123']
const policies = [
  { label: '旧策略', weights: [44, 26, 20, 10] },
  { label: '新策略', weights: [43, 15, 22, 20] },
]
const policy = ref(0)
const replace = ref(false)
const first = ref(0)
const second = ref(3)
const pct = (p: number) => (100 * p).toFixed(2) + '%'
const sum = (xs: number[]) => xs.reduce((s, n) => s + n, 0)
const follow = [0, 0, 0.5, 0.5]

const draws = computed(() => {
  const weights = policies[policy.value].weights
  const rows = weights.map((w, i) => {
    const denominator = replace.value ? 100 : 100 - w
    const cells = weights.map((v, j) => {
      const conditional = !replace.value && i === j ? 0 : v / denominator
      return { conditional, joint: w / 100 * conditional }
    })
    return { denominator, cells }
  })
  const marginal = tokens.map((_, j) => sum(rows.map(row => row.cells[j].joint)))
  const a = sum(weights.map((w, i) => w / 100 * follow[i]))
  const b = sum(marginal.map((p, j) => p * follow[j]))
  const both = sum(rows.map((row, i) => sum(row.cells.map((cell, j) =>
    cell.joint * follow[i] * follow[j]
  ))))
  return { weights, rows, marginal, a, b, both, hit: a + b - both }
})
const cell = computed(() => draws.value.rows[first.value].cells[second.value])
const outcomes = computed(() => [
  { label: '只第一条对', p: draws.value.a - draws.value.both, color: 'var(--sky)' },
  { label: '只第二条对', p: draws.value.b - draws.value.both, color: 'var(--mint)' },
  { label: '两条都对', p: draws.value.both, color: 'var(--sand)' },
  { label: '两条都错', p: 1 - draws.value.hit, color: 'var(--hatch)' },
])
function choose(i: number, j: number) {
  first.value = i
  second.value = j
}
</script>

<template>
  <ArticleExperiment title="同一个前缀，替两条请求各抽一个开头" hint="行是第一条的开头，列是第二条的开头。每格写两者一起出现的概率，单位为 %。点格子查看第二次抽签的分母。">
    <div class="split">
      <div class="switches" role="group" aria-label="抽完是否放回">
        <button v-for="r in [true, false]" :key="Number(r)" type="button" :aria-pressed="r === replace" @click="replace = r">{{ r ? '有放回' : '无放回' }}</button>
      </div>
      <div class="switches" role="group" aria-label="第一步的权重">
        <button v-for="(p, i) in policies" :key="p.label" type="button" :aria-pressed="i === policy" @click="policy = i">{{ p.label }}</button>
      </div>
    </div>
    <div class="matrix" role="group" aria-label="第一条与第二条开头的联合概率">
      <small>次序</small>
      <strong v-for="(t, j) in tokens" :key="t" :class="{ active: j === second }">{{ t }}</strong>
      <template v-for="(row, i) in draws.rows" :key="i">
        <div class="row-head" :class="{ active: i === first }">{{ tokens[i] }}<small>{{ draws.weights[i] }}%</small></div>
        <button v-for="(c, j) in row.cells" :key="j" type="button"
          :style="{ background: c.joint ? 'color-mix(in srgb, var(--signal) ' + 210 * c.joint + '%, transparent)' : 'var(--hatch)' }"
          :aria-label="'先抽 ' + tokens[i] + '，再抽 ' + tokens[j] + '，联合概率 ' + pct(c.joint)"
          :aria-pressed="i === first && j === second" @click="choose(i, j)">
          {{ c.joint ? (100 * c.joint).toFixed(2) : '0' }}
        </button>
      </template>
      <small>列和</small>
      <b v-for="(p, j) in draws.marginal" :key="j">{{ (100 * p).toFixed(2) }}</b>
    </div>
    <div class="detail" aria-live="polite">
      <div class="split"><strong>先抽 {{ tokens[first] }}，再抽 {{ tokens[second] }}</strong><span>联合概率 {{ pct(cell.joint) }}</span></div>
      <template v-if="cell.conditional">
        第二抽的条件概率为 {{ draws.weights[second] }} / {{ draws.rows[first].denominator }} = <b>{{ pct(cell.conditional) }}</b>，取自然对数得 {{ Math.log(cell.conditional).toFixed(4) }}。
      </template>
      <template v-else>第一抽已拿走这个 ID，第二抽再选它的概率为零。</template>
      只看第二条，抽到 {{ tokens[second] }} 的边际概率为 <b>{{ pct(draws.marginal[second]) }}</b>。
    </div>
    <div class="results">
      <div class="split"><strong>继续写完站号</strong><small>12 和 123 各有一半机会接对</small></div>
      <div class="band" aria-hidden="true">
        <span v-for="item in outcomes" :key="item.label" :style="{ width: item.p * 100 + '%', background: item.color }"></span>
      </div>
      <div class="legend">
        <span v-for="item in outcomes" :key="item.label"><i :style="{ background: item.color }"></i>{{ item.label }} {{ pct(item.p) }}</span>
      </div>
    </div>
    <template #reading>
      第一条查对的概率为 {{ pct(draws.a) }}，第二条为 {{ pct(draws.b) }}。扣掉重复计算的 {{ pct(draws.both) }}，至少一条查对的概率为 <b>{{ pct(draws.hit) }}</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.matrix {display:grid;grid-template-columns:3em repeat(4,minmax(0,1fr));gap:5px;align-items:center;text-align:center;font:13px/1.35 ui-monospace,monospace}
.matrix .row-head {font-weight:650}
.row-head small {display:block;font:11px/1.3 system-ui,sans-serif}
.matrix .active {color:var(--signal)}
.matrix button {font:inherit;padding:0;min-width:0;height:43px;border-radius:7px;border-color:transparent}
.matrix button:hover,.matrix button[aria-pressed=true] {border-color:var(--signal)}
.matrix button[aria-pressed=true] {box-shadow:inset 0 0 0 1px var(--signal);font-weight:700}
.matrix b {padding-top:6px;border-top:1px solid var(--edge)}
.detail {border-left:3px solid var(--signal);padding:6px 0 6px 12px;font-size:13px}
.detail .split {margin-bottom:4px}
.results {display:grid;gap:8px}
.results .band {background:transparent}
.legend {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,135px),1fr));gap:5px 10px;font-size:12px}
.legend i {display:inline-block;width:11px;height:11px;margin-right:5px;border-radius:3px;vertical-align:middle}
@media(max-width:420px){.matrix {font-size:11px;gap:3px}.matrix button{letter-spacing:-0.4px}.matrix small{font-size:11px}}
</style>
