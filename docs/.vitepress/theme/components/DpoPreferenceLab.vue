<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const votes = ref([42, 42, 42, 41])
const reference = ref(10)
const beta = ref(1)
const share = computed(() => votes.value.filter(v => v === 42).length / votes.value.length)
const prior = computed(() => reference.value / 100)
const logit = (v: number) => Math.log(v / (1 - v))
const sigmoid = (v: number) => 1 / (1 + Math.exp(-v))
function optimum(rate: number) {
  if (rate === 0 || rate === 1) return rate
  return sigmoid(logit(prior.value) + logit(rate) / beta.value)
}
const answer = computed(() => optimum(share.value))
const boundary = computed(() => share.value === 0 || share.value === 1)
const implied = computed(() => [
  beta.value * Math.log(answer.value / prior.value),
  beta.value * Math.log((1 - answer.value) / (1 - prior.value))
])
const percent = (n: number) => (n * 100).toFixed(2) + '%'
function signed(n: number) {
  if (!Number.isFinite(n)) return n > 0 ? '+∞' : '−∞'
  return Math.abs(n) < 1e-10 ? '0' : (n > 0 ? '+' : '') + n.toFixed(4)
}
const ticks = [0, 25, 50, 75, 100]
const x = (p: number) => 41 + 246 * p
const y = (p: number) => 180 - 162 * p
const curve = computed(() => Array.from({length: 241}, (_, i) => {
  // Smaller horizontal increments near unanimous labels keep the tails smooth.
  const rate = (1 - Math.cos(i * Math.PI / 240)) / 2
  return x(rate).toFixed(3) + ',' + y(optimum(rate)).toFixed(3)
}).join(' '))
function flip(i: number) {
  votes.value[i] = votes.value[i] === 42 ? 41 : 42
}
</script>

<template>
  <ArticleExperiment title="四张票，能把 42 的概率推到哪里？" hint="四次都比较同一对回答。点一张票翻转偏好，蓝票选 42，橙票选 41。全票时，图上标出极限。">
    <div class="votes" role="group" aria-label="四次偏好标注">
      <button v-for="(v,i) in votes" :key="i" type="button" :aria-label="'第 ' + (i + 1) + ' 票选 ' + v + '，点击改选 ' + (v === 42 ? 41 : 42)" :class="{correct: v === 42}" @click="flip(i)">
        <span>第 {{ i + 1 }} 票</span><span class="vote-value">{{ v }}</span>
      </button>
    </div>
    <div class="split">
      <span>42 得票 <b>{{ share * 100 }}%</b></span>
      <span>错标比例 <b>{{ (1 - share) * 100 }}%</b></span>
    </div>
    <div class="switches" role="group" aria-label="参考策略生成 42 的概率">
      <span>参考答对率</span>
      <button v-for="v in [10,50,90]" :key="v" type="button" :aria-pressed="reference === v" @click="reference = v">{{ v }}%</button>
    </div>
    <div class="switches" role="group" aria-label="KL 正则系数">
      <span>系数 β</span>
      <button v-for="v in [0.5,1,2]" :key="v" type="button" :aria-pressed="beta === v" @click="beta = v">{{ v }}</button>
    </div>
    <div class="plot">
      <div class="split"><strong>纵轴 · 最优答对率</strong><b>{{ percent(answer) }}</b></div>
      <svg viewBox="0 0 310 211" role="img" :aria-label="'42 得票 ' + share * 100 + '%，对应最优答对率' + (boundary ? '极限' : '') + percent(answer)">
        <g v-for="v in ticks" :key="v">
          <line :x1="x(v/100)" :x2="x(v/100)" :y1="y(0)" :y2="y(1)"/>
          <line :x1="x(0)" :x2="x(1)" :y1="y(v/100)" :y2="y(v/100)"/>
          <text :x="x(0)-7" :y="y(v/100)+4" text-anchor="end">{{ v }}%</text>
          <text :x="x(v/100)" :y="y(0)+21" text-anchor="middle">{{ v }}%</text>
        </g>
        <line class="prior" :x1="x(0)" :x2="x(1)" :y1="y(prior)" :y2="y(prior)"/>
        <polyline :points="curve"/>
        <path :d="'M' + x(0) + ' ' + y(answer) + 'H' + x(share) + 'V' + y(0)"/>
        <circle :cx="x(share)" :cy="y(answer)" r="5.5"/>
      </svg>
      <div class="split"><small>横虚线 · 参考策略 {{ reference }}%</small><strong>横轴 · 42 得票率</strong></div>
    </div>
    <div class="scores">
      <div v-for="(r,i) in implied" :key="i">
        <small>{{ i ? 41 : 42 }} 的隐式奖励</small><b>{{ signed(r) }}</b>
      </div>
      <div><small>42 减 41</small><b>{{ signed(implied[0] - implied[1]) }}</b></div>
    </div>
    <template #reading>
      <template v-if="boundary">四票一致，有限的分差无法把偏好损失降到零。{{ share ? '42' : '41' }} 的概率趋近 100%，另一项的隐式奖励趋向负无穷。</template>
      <template v-else-if="share === 0.5">两边票数相同，最优分差为零。模型回到参考策略，答对率为 <b>{{ reference }}%</b>。</template>
      <template v-else>
        最优时，42 相对 41 的对数几率为 {{ signed(logit(prior)) }} + ({{ signed(logit(share)) }}) / {{ beta }} = <b>{{ signed(logit(answer)) }}</b>。
        <template v-if="(share - 0.5) * (answer - 0.5) < -1e-10">得票多的是 {{ share > 0.5 ? 42 : 41 }}，模型更常答的却是 {{ answer > 0.5 ? 42 : 41 }}。</template>
        <template v-else-if="Math.abs(answer - 0.5) < 1e-10">参考策略的偏向正好被抵消，两种答案一样常见。</template>
      </template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.votes {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
.votes button {display:grid;gap:3px;justify-items:center;min-width:0;padding:7px 1px;color:var(--dark);background:var(--sand);border:1px solid transparent}
.votes button:hover {border-color:var(--ink)}
.votes button.correct {background:var(--sky)}
.votes span {font-size:11px}
.votes .vote-value {color:var(--dark);font:700 21px/1.25 ui-monospace,monospace}
.switches > span {min-width:5.3em}
.plot {display:grid;gap:2px;max-width:490px;width:100%;margin:auto}
.plot strong {font-size:13px}
svg {display:block;width:100%}
svg text {font-size:13px;fill:var(--ink)}
svg line {stroke:var(--edge)}
svg .prior {stroke:var(--faint);stroke-dasharray:5 4;stroke-width:1.4}
svg polyline {fill:none;stroke:var(--signal);stroke-linejoin:round;stroke-width:3}
svg path {fill:none;stroke:var(--ink);stroke-dasharray:2 3}
svg circle {fill:var(--sand);stroke:var(--dark);stroke-width:1.5}
.scores {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
.scores > div {display:grid;grid-template-rows:1fr auto;padding:6px 3px;text-align:center;border-radius:7px;background:var(--wash)}
.scores b {font:600 14px/1.6 ui-monospace,monospace}
@media(max-width:420px){.scores b {font-size:12px}.scores small {font-size:11px}.votes {gap:4px}.scores {gap:3px}}
</style>
