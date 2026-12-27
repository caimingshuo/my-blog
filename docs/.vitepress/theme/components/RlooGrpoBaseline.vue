<script setup lang="ts">
import { computed, ref } from 'vue'

// Binary policy. At z = 0 the log-probability derivative is y - 1/2.
// Every answer contributes one action with weight 1 / 4.
const peers = ref([false, false, false])
const correction = ref(1)
const answers = computed(() => [1, ...peers.value.map(Number)])
const count = computed(() => answers.value.reduce((sum, r) => sum + r, 0))
const mean = computed(() => count.value / 4)
const centered = computed(() => answers.value.map(r => r - mean.value))
const std = computed(() => Math.sqrt(centered.value.reduce((sum, c) => sum + c*c, 0) / (4 - correction.value)))
const methods = computed(() => [
  { name: '组均值', a: centered.value },
  { name: 'RLOO', a: answers.value.map(r => r - (count.value - r) / 3) },
  { name: 'GRPO', a: centered.value.map(c => c / (std.value + 1e-6)) }
].map(({ name, a }) => ({
  name, advantage: a[0], first: a[0] / 8,
  total: a.reduce((sum, v, i) => sum + v * (answers.value[i] - .5) / 4, 0)
})))
// The first answer is fixed, so only three independent choices remain.
const conditionalMass = [1, 3, 3, 1]
const notes = [
  '第一份是唯一的正确回答。三个错误回答也会把正确选项的概率往上推。',
  '第一份分到的优势变小了，整组的梯度反而比只有一份答对时更大。',
  '和只有一份答对时相比，第一份的梯度贡献降到了三分之一，整组梯度却相同。',
  '四份全对，所有奖励与组均值相等。加上极小量避免除零，三种方法的梯度都为零。'
]
</script>

<template>
  <section class="rl-baseline" aria-label="四份回答的优势与策略梯度实验">
    <div class="rl-top">
      <b>17 + 25 = ?</b>
      <span>答对 {{ count }} / 4</span>
    </div>
    <div class="rl-cards" role="group" aria-label="切换另外三份回答的对错">
      <div class="rl-card fixed">
        <span>第一份</span><b>42</b><span>固定答对</span>
      </div>
      <button v-for="(yes, i) in peers" :key="i" type="button"
        class="rl-card" :aria-pressed="yes"
        :aria-label="'第' + (i + 2) + '份回答，当前' + (yes ? '正确 42' : '错误 41') + '，切换对错'"
        @click="peers[i] = !yes">
        <span>第{{ ['二','三','四'][i] }}份</span>
        <b>{{ yes ? 42 : 41 }}</b>
        <span>{{ yes ? '✓ 答对' : '× 答错' }}</span>
      </button>
    </div>
    <div class="rl-stats">
      <span>均值 {{ mean.toFixed(2) }}　标准差 {{ std.toFixed(3) }}</span>
      <div class="rl-std" role="group" aria-label="计算方差时的分母">
        <button v-for="d in [3, 4]" :key="d" type="button"
          :aria-pressed="correction === 4-d" @click="correction = 4-d">方差除以 {{ d }}</button>
      </div>
    </div>
    <div aria-live="polite">
      <div class="rl-matrix" role="table" aria-label="优势与梯度的数值">
        <div class="rl-row rl-header" role="row">
          <span role="columnheader">算法</span>
          <span role="columnheader">首份优势</span>
          <span role="columnheader">首份贡献</span>
          <span role="columnheader">整组梯度</span>
        </div>
        <div v-for="row in methods" :key="row.name" class="rl-row" role="row">
          <b role="rowheader">{{ row.name }}</b>
          <span role="cell">{{ row.advantage.toFixed(3) }}</span>
          <span role="cell" class="rl-bar" :style="{ '--amount': (200 * row.first) + '%' }">
            {{ row.first.toFixed(4) }}
          </span>
          <span role="cell" class="rl-bar" :style="{ '--amount': (200 * row.total) + '%' }">
            {{ row.total.toFixed(4) }}
          </span>
        </div>
      </div>
      <div class="rl-note">
        {{ notes[count - 1] }}
        <div class="rl-conditional">首份固定答对，另外三份各有一半机会答对。</div>
        <div class="rl-freq" aria-label="固定首份正确时总答对份数的概率">
          <span v-for="(mass,i) in conditionalMass" :key="i" :class="{ chosen: i + 1 === count }">
            {{ i + 1 }} 对
            <b>{{ mass }} / 8</b>
          </span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.rl-baseline {
  --tone: var(--read-ink, var(--vp-c-text-1));
  --muted: var(--read-faint, var(--vp-c-text-2));
  --brand: var(--read-accent, var(--vp-c-brand-1));
  --edge: color-mix(in srgb, var(--tone) 16%, transparent);
  color: var(--tone); background: color-mix(in srgb,var(--brand) 4%, transparent);
  margin: 28px 0; padding: clamp(12px, 3vw, 24px);
  border: 1px solid var(--edge); border-radius: 18px;
  font: 14px/1.5 system-ui, sans-serif; font-variant-numeric: tabular-nums;
  container-type: inline-size;
}
.rl-top, .rl-stats { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap }
.rl-top b { font: 620 18px/1.35 ui-monospace, monospace }
.rl-top span, .rl-stats, .rl-note { color: var(--muted); font-size: 13px }
.rl-cards { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 8px; margin: 14px 0 }
.rl-baseline button { color: inherit; font: inherit; cursor: pointer }
.rl-baseline button:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px }
.rl-baseline .rl-card {
  text-align: center; padding: 10px 0; border-radius: 10px;
  display: grid; gap: 4px; font-size: 12px; border: 1px solid var(--edge);
}
.rl-card b { font: 650 23px/1.3 ui-monospace, monospace }
.rl-baseline .fixed { color: var(--brand); border: 1px dashed var(--brand) }
.rl-card[aria-pressed=true], .rl-std button[aria-pressed=true] {
  background: color-mix(in srgb,var(--brand) 15%, transparent);
  color: var(--tone); border-color: var(--brand);
}
.rl-std { display: flex; gap: 5px }
.rl-std button { border-radius: 24px; padding: 6px 10px; border: 1px solid var(--edge); font-size: 12px }
.rl-row { display: grid; grid-template-columns: .8fr 1fr 1fr 1fr; gap: 8px; text-align: center; padding: 10px 0; align-items: center; font-size: 14px }
.rl-row > :first-child { text-align: left }
.rl-header { margin-top: 16px; font-size: 12px; color: var(--muted); border-block: 1px solid var(--edge) }
.rl-bar { border-radius: 5px; padding: 6px 0; background: linear-gradient(to right,color-mix(in srgb,var(--brand) 24%, transparent) var(--amount),color-mix(in srgb,var(--tone) 4%, transparent) var(--amount)) }
.rl-note { border-top: 1px solid var(--edge); padding-top: 14px; margin-top: 5px }
.rl-conditional { margin: 12px 0 6px }
.rl-freq { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; text-align: center; color: var(--tone); font-size: 12px }
.rl-freq span { padding: 5px; border-radius: 7px; border: 1px solid var(--edge) }
.rl-freq b { display: block }
.rl-freq .chosen { background: color-mix(in srgb,var(--brand) 13%, transparent); border-color: var(--brand) }
@container (max-width: 390px) {
  .rl-cards,.rl-row { gap: 4px }
  .rl-baseline .rl-card { font-size: 11px }
  .rl-row { font-size: 12px }
  .rl-header { font-size: 11px }
}
</style>
