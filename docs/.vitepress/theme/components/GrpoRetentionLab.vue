<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const chance = ref(10)
const group = ref(4)
const pct = (v: number) => (100 * v).toFixed(2) + '%'
function stats(q: number, g: number) {
  const keep = 1 - q ** g - (1 - q) ** g
  let mu = 0
  let choose = 1
  for (let k = 1; k < g; k++) {
    choose *= (g + 1 - k) / k
    const c = k * (g - k) / g ** 2
    mu += choose * q ** k * (1 - q) ** (g - k) * c / (Math.sqrt(c * g / (g - 1)) + 1e-6)
  }
  return { keep, mu }
}

const data = computed(() => {
  const a = stats(chance.value / 100, group.value)
  const b = stats(0.5, group.value)
  const rate = (a.keep + b.keep) / 2
  const cost = 64 / rate
  const quota = a.keep ? 32 / a.keep + 32 / b.keep : null
  const plans = [
    { title: '只生成 64 份', cost: 64, left: 32 * a.keep, right: 32 * b.keep, mean: (a.mu + b.mu) / 2 },
    { title: '合计留 64 份', cost, left: 32 * a.keep / rate, right: 32 * b.keep / rate, mean: (a.mu + b.mu) / (2 * rate) },
    { title: '各留 32 份', cost: quota, left: 32, right: 32, mean: quota ? (a.mu / a.keep + b.mu / b.keep) / 2 : null }
  ]
  const quotaShare = quota ? (a.mu / a.keep) / (a.mu / a.keep + b.mu / b.keep) : null
  return { a, b, rate, plans, share: a.keep / (a.keep + b.keep), weight: a.mu / (a.mu + b.mu), quotaShare }
})
</script>

<template>
  <ArticleExperiment title="也叫 64 份，一共要生成多少？" hint="甲乙两题各有一半机会被抽到。第三种单独给每题凑配额。数值是固定策略下的期望，色条满格为 64 份。">
    <label class="slider">甲题正确率
      <input type="range" min="0" max="100" step="1" v-model.number="chance" :aria-valuetext="chance + '%'"/>
      <b>{{ chance }}%</b>
    </label>
    <div class="switches" role="group" aria-label="每组回答数">
      <button v-for="g in [4,8,16]" :key="g" type="button" :aria-pressed="group === g" @click="group = g">每组 {{ g }} 份</button>
    </div>
    <div class="legend">
      <span>甲题 {{ chance }}% · 留下 {{ pct(data.a.keep) }}</span>
      <span>乙题 50% · 留下 {{ pct(data.b.keep) }}</span>
    </div>
    <div v-for="plan in data.plans" :key="plan.title" class="plan">
      <div class="split">
        <strong>{{ plan.title }}</strong>
        <span v-if="plan.cost">平均生成 <b>{{ plan.cost.toFixed(2) }}</b> 份</span>
        <b v-else>无法凑齐</b>
      </div>
      <template v-if="plan.cost">
        <div class="band" aria-hidden="true">
          <span :style="{ width: 100 * plan.left / 64 + '%', background: 'var(--mint)' }"></span>
          <span :style="{ width: 100 * plan.right / 64 + '%', background: 'var(--sky)' }"></span>
        </div>
        <div class="split">
          <span>甲 {{ plan.left.toFixed(2) }} 份 · 乙 {{ plan.right.toFixed(2) }} 份</span>
          <span>平均梯度 <b>{{ plan.mean?.toFixed(5) }}</b></span>
        </div>
      </template>
      <small v-else>甲题每组必定同分，单独重抽也留不下任何一组。</small>
    </div>
    <small>色条只画有对有错的组。第一行计算梯度时仍把斜纹代表的同分组算进分母。下面两行都只对留下的组求平均。</small>
    <template #reading>
      合计留 64 份时，甲题平均占 <b>{{ pct(data.share) }}</b>，贡献了期望梯度的 <b>{{ pct(data.weight) }}</b>。
      <template v-if="data.quotaShare !== null">各留 32 份时，甲题贡献了期望梯度的 <b>{{ pct(data.quotaShare) }}</b>。</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.legend {display:flex;gap:6px 15px;flex-wrap:wrap}
.legend span::before {content:'';display:inline-block;height:10px;width:10px;border-radius:3px;background:var(--mint);margin-right:6px}
.legend span+span::before {background:var(--sky)}
.plan {display:grid;gap:6px;border-top:1px solid var(--edge);padding-top:10px}
.plan .split:last-child {font-size:13px}
</style>
