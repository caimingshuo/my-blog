<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const mode = ref<'p' | 'k'>('p')
const cutoff = ref(90)
const count = ref(3)
const tokens = ['8', '9', '12', '123']
const colors = ['#d4d9e0', '#c3bce7', 'var(--mint)', 'var(--sand)']

function sample(name: string, masses: number[]) {
  // Integer percentages make "reaches the threshold exactly" unambiguous.
  let cumulative = 0
  const ranked = masses.map((mass, i) => ({ mass, i })).sort((a,b) => b.mass - a.mass)
  const rows = ranked.map(({ mass, i }, rank) => {
    const keep = mode.value === 'k' ? rank < count.value : cumulative < cutoff.value
    cumulative += mass
    return { mass, i, keep, cumulative }
  })
  const z = rows.reduce((s, row) => s + (row.keep ? row.mass : 0), 0)
  const probs = masses.map((mass, i) => rows.some(row => row.i === i && row.keep) ? mass / z : 0)
  return { name, rows, z, probs, success: (probs[2] + probs[3]) / 2 }
}
const pair = computed(() => [
  sample('旧策略', [44, 26, 20, 10]),
  sample('新策略', [43, 15, 22, 20]),
])
const weighted = computed(() => {
  const [old, next] = pair.value
  if (!old.success) return '无定义'
  return [2, 3].reduce((sum, i) => {
    if (!old.probs[i]) return sum
    const share = old.probs[i] / 2 / old.success
    return sum + share * (next.probs[i] / old.probs[i])
  }, 0).toFixed(4)
})
const missed = computed(() => {
  const [old, next] = pair.value
  return [2, 3].reduce((s, i) => s + (old.probs[i] ? 0 : next.probs[i] / 2), 0)
})
const pct = (v: number) => (100 * v).toFixed(2) + '%'
const ratio = (v: number, d: number) => d ? (v / d).toFixed(4) : '无定义'
</script>

<template>
  <ArticleExperiment title="站号第一步，还能抽到哪些 ID？" hint="每次只开一种截断。上条按原概率从高到低排列，斜纹标出淘汰的候选。下条把留下的概率重新分配到 100%。">
    <div class="switches" role="group" aria-label="采样方法">
      <button type="button" :aria-pressed="mode === 'p'" @click="mode = 'p'">top-p</button>
      <button type="button" :aria-pressed="mode === 'k'" @click="mode = 'k'">top-k</button>
    </div>
    <label v-if="mode === 'p'" class="slider">累计阈值
      <input type="range" min="1" max="100" step="1" v-model.number="cutoff" :aria-valuetext="cutoff + '%'"/>
      <b>{{ cutoff }}%</b>
    </label>
    <label v-else class="slider">保留个数
      <input type="range" min="1" max="4" step="1" v-model.number="count"/>
      <b>{{ count }} 个</b>
    </label>
    <div v-if="mode === 'p'" class="switches" role="group" aria-label="对比相邻的累计阈值">
      <button v-for="v in [85,86,90,91]" :key="v" type="button" :aria-pressed="cutoff === v" @click="cutoff = v">{{ v }}%</button>
    </div>
    <div class="panels">
      <div v-for="s in pair" :key="s.name" class="panel">
        <div class="split"><strong>{{ s.name }}</strong><small>保留 Z = {{ s.z }}%</small></div>
        <div class="band raw" aria-hidden="true">
          <span v-for="r in s.rows" :key="r.i" :style="{ width: r.mass + '%', background: r.keep ? colors[r.i] : 'var(--hatch)', color: r.keep ? 'var(--dark)' : 'var(--ink)' }">{{ tokens[r.i] }}</span>
          <i v-if="mode === 'p'" :style="{ left: cutoff + '%' }"></i>
        </div>
        <div class="band" aria-hidden="true">
          <template v-for="r in s.rows" :key="r.i">
            <span v-if="r.keep" :style="{ width: 100 * s.probs[r.i] + '%', background: colors[r.i] }">{{ tokens[r.i] }}</span>
          </template>
        </div>
        <div class="values">
          <small>片段</small><small>原概率</small><small>累计</small><small>实际抽样</small>
          <template v-for="r in s.rows" :key="r.i">
            <span>{{ tokens[r.i] }}</span><span>{{ r.mass }}%</span><span>{{ r.cumulative }}%</span>
            <b v-if="r.keep">{{ pct(s.probs[r.i]) }}</b><small v-else>淘汰</small>
          </template>
        </div>
        <div class="split"><span>查对 1234</span><b>{{ pct(s.success) }}</b></div>
      </div>
    </div>
    <template #reading>
      <div class="split"><span>按旧成功路径加权 <b>{{ weighted }}</b></span>
        <span>真实文本比值 <b>{{ ratio(pair[1].success, pair[0].success) }}</b></span>
      </div>
      <template v-if="!pair[0].success">旧策略查对的概率为零，无法定义倍数。</template>
      <template v-else-if="missed">旧样本里没有 B 路，因此漏掉了新策略下 <b>{{ pct(missed) }}</b> 的调用。</template>
      <template v-else>新策略能走通的成功路径都在旧策略的支持集内。</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.panels {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:16px}
.panel {display:grid;gap:9px;align-content:start}
.raw {position:relative}
.raw i {position:absolute;top:0;bottom:0;border-left:2px solid var(--dark);box-shadow:0 0 0 1px white;transform:translateX(-1px)}
.band > span {font:600 11px/1 ui-monospace,monospace}
.band > span+span {border-left:1px solid var(--edge)}
.values {display:grid;grid-template-columns:auto repeat(3,1fr);gap:3px;text-align:right;font-size:13px;border-bottom:1px solid var(--edge);padding-bottom:8px}
.values > :nth-child(4n+1) {text-align:left}
</style>
