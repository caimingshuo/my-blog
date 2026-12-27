<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const n = ref(50)
const perThousand = ref(10)
const hits = ref(0)
const pct = (v: number) => v > 0 && v < 0.00005 ? '<0.01%' : (100 * v).toFixed(2) + '%'
const q = computed(() => perThousand.value / 1000)
const a = computed(() => 11 / (15 * (1 - q.value)))
const b = computed(() => 10 / (15 * q.value))
const sd = computed(() => (b.value - a.value) * Math.sqrt(q.value * (1 - q.value) / n.value))
const estimate = (k: number) => a.value + (b.value - a.value) * k / n.value
const formatRatio = (r: number) => {
  const gap = Math.abs(r - 1)
  return r.toFixed(gap > 1e-12 && gap < 0.00005 ? 8 : 4)
}
const lower = (k: number) => estimate(k) < 1 - 1e-12
const batch = computed(() => {
  // Use a binomial recurrence. Even the smallest P(K=0) in this range exceeds 1e-12.
  const p = [(1 - q.value) ** n.value]
  for (let k = 1; k <= n.value; k++) {
    p.push(p[k - 1] * (n.value + 1 - k) / k * q.value / (1 - q.value))
  }
  const last = p.findIndex((_, k) => !lower(k)) - 1
  const wrong = p.slice(0, last + 1).reduce((sum, x) => sum + x, 0)
  const end = Math.min(n.value, Math.max(4, Math.ceil(n.value * q.value + 4 * Math.sqrt(n.value * q.value * (1 - q.value)))))
  return { p, last, wrong, end, max: Math.max(...p) }
})
const k = computed(() => Math.min(n.value, hits.value))
const end = computed(() => Math.max(k.value, batch.value.end))
function preset(size: number) {
  n.value = size
  perThousand.value = 10
  hits.value = size === 50 ? 0 : 1
}
function draw() {
  let count = 0
  for (let i = 0; i < n.value; i++) if (Math.random() < q.value) count++
  hits.value = count
}
</script>

<template>
  <ArticleExperiment title="会不会把查对率上升看成下降？" hint="只数旧策略查对的记录。两条路的旧概率加起来始终是 15%，新概率合计 21%。">
    <div class="switches" role="group" aria-label="把 B 占比设回 1% 并切换样本量">
      <button v-for="size in [50,254,255,299]" :key="size" type="button"
        :aria-pressed="n === size && perThousand === 10" @click="preset(size)">{{ size }} 条</button>
    </div>
    <label class="slider">旧成功数
      <input type="range" min="10" max="500" v-model.number="n" @input="hits = 0">
      <b>{{ n }}</b>
    </label>
    <label class="slider">其中 B 占比
      <input type="range" min="1" max="50" v-model.number="perThousand" :aria-valuetext="pct(q)" @input="hits = 0">
      <b>{{ (perThousand / 10).toFixed(1) }}%</b>
    </label>
    <div class="split"><span>A 权重 {{ a.toFixed(4) }}</span><span>B 权重 {{ b.toFixed(4) }}</span></div>
    <div class="distribution">
      <div class="split"><strong>这一批抽到几次 B？</strong><small>最高柱 {{ pct(batch.max) }}</small></div>
      <div class="plot" aria-hidden="true">
        <span v-for="(prob,i) in batch.p.slice(0,end + 1)" :key="i" :class="{ active:i === k }">
          <i :class="{ wrong:lower(i) }" :style="{ height: 100 * prob / batch.max + '%' }"></i>
          <small v-if="end <= 8 || i === 0 || i === end || (i === k && i > 2 && i < end - 2)">{{ i }}</small>
        </span>
      </div>
      <small>柱高表示概率。橙色表示看反涨跌的批次，B 只出现 0{{ batch.last ? ' 至 ' + batch.last : '' }} 次。图外的右尾仍计入统计。</small>
      <div class="split">
        <span>一次也没抽到 <b>{{ pct(batch.p[0]) }}</b></span>
        <span>看反涨跌 <b>{{ pct(batch.wrong) }}</b></span>
      </div>
    </div>
    <div class="switches" role="group" aria-label="指定 B 次数或模拟采样">
      <button v-for="j in [0,1,2]" :key="j" type="button" :aria-pressed="k === j" @click="hits = j">{{ j }} 次</button>
      <button type="button" @click="draw">随机抽一批</button>
    </div>
    <label class="slider">图中选定 B
      <input type="range" min="0" :max="end" v-model.number="hits">
      <b>{{ k }} 次</b>
    </label>
    <template #reading>
      恰好抽到 {{ n - k }} 条 A 和 {{ k }} 条 B 的概率是 {{ pct(batch.p[k]) }}。这批估计为
      <b>{{ formatRatio(estimate(k)) }}</b>，{{ lower(k) ? '低于 1，误判成下降' : Math.abs(estimate(k)-1) < 1e-12 ? '恰好持平' : '高于 1，判断为上升' }}。
      反复抽样的期望为 1.4000，标准差为 <b>{{ sd.toFixed(4) }}</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.distribution {display:grid;gap:8px;border-block:1px solid var(--edge);padding-block:12px}
.plot {display:flex;gap:clamp(1px,.3vw,4px);margin:4px 6px 24px;height:108px;border-bottom:1px solid var(--edge);background:linear-gradient(transparent 49.5%,var(--edge) 50%, transparent 50.5%)}
.plot span {position:relative;display:flex;flex:1;align-items:end;justify-content:center}
.plot span.active {outline:2px solid var(--signal);border-radius:4px;background:var(--wash)}
.plot i {display:block;width:86%;background:var(--mint);border-radius:3px 3px 0 0}
.plot i.wrong {background:var(--hatch),var(--sand)}
.plot small {position:absolute;top:calc(100% + 4px)}
</style>
