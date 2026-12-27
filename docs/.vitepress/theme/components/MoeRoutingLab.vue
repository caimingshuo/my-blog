<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const users = ref(16)
const pool = ref(128)
const interleave = ref(false)
const draw = ref(1)
const topK = 8
const sizeMiB = 9
const total = computed(() => topK * users.value)
const expected = computed(() => pool.value * (1 - (1 - topK / pool.value) ** users.value))

// Replaying a draw preserves the prefix of users when the batch size changes.
// A partial Fisher–Yates shuffle keeps all eight picks per row distinct.
const loads = computed(() => {
  let state = Math.imul(draw.value, 0x9e3779b1)
  function next() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  const counts = Array<number>(128).fill(0)
  const ids = Array.from({ length: pool.value }, (_, i) => i)
  for (let m = 0; m < users.value; m++) {
    for (let j = 0; j < topK; j++) {
      const index = j + Math.floor(next() * (ids.length - j))
      const pick = ids[index]
      counts[pick]++
      ids[index] = ids[j]
      ids[j] = pick
    }
  }
  return counts
})
const used = computed(() => loads.value.filter(n => n > 0).length)
const peak = computed(() => Math.max(...loads.value))
const cards = computed(() => [0, 1].map(card => {
  const cells = Array.from({ length: 64 }, (_, i) => {
    const id = interleave.value ? 2 * i + card : 64 * card + i
    return { id, count: loads.value[id] }
  })
  return {
    cells,
    rows: cells.reduce((sum, item) => sum + item.count, 0),
    active: cells.filter(item => item.count > 0).length,
    range: interleave.value ? (card ? '奇数编号' : '偶数编号') : (card ? '编号 64–127' : '编号 0–63')
  }
}))

function reset() {
  users.value = 16
  pool.value = 128
  interleave.value = false
  draw.value = 1
}
</script>

<template>
  <ArticleExperiment class="routing" title="这一步，哪张卡接到的行最多？"
    hint="每人抽 8 个专家。加人会保留前面各人的抽签结果，换分卡方式只会移动专家。">
    <div class="split">
      <div class="switches" role="group" aria-label="快速切换用户数">
        <button type="button" v-for="m in [1, 16, 64, 256]" :key="m"
          :aria-pressed="users === m" @click="users = m">{{ m }} 人</button>
      </div>
      <button type="button" @click="reset">恢复默认</button>
    </div>
    <label class="slider">用户数
      <input type="range" min="1" max="256" step="1" v-model.number="users">
      <b>{{ users }} 人</b>
    </label>
    <div class="split">
      <div class="switches" role="group" aria-label="候选专家数">
        候选专家
        <button type="button" v-for="r in [128, 64, 32, 8]" :key="r"
          :aria-pressed="pool === r" @click="pool = r">{{ r }}</button>
      </div>
      <button type="button" @click="draw++">再抽一次</button>
    </div>
    <div class="switches" role="group" aria-label="两卡放置专家的方式">
      <button type="button" :aria-pressed="!interleave" @click="interleave = false">前后分卡</button>
      <button type="button" :aria-pressed="interleave" @click="interleave = true">奇偶分卡</button>
    </div>
    <div class="summary">
      <div><small>期望用到</small><strong>{{ expected.toFixed(2) }} 个</strong></div>
      <div><small>本次去重</small><strong>{{ used }} 个</strong></div>
      <div><small>合计读取</small><strong>{{ used * sizeMiB }} MiB</strong></div>
    </div>
    <div class="cards">
      <div v-for="(card, index) in cards" :key="index">
        <div class="split"><strong>卡 {{ index + 1 }} · {{ card.range }}</strong><b>{{ card.rows }} 行</b></div>
        <div class="share" aria-hidden="true"><span :style="{ width: (100 * card.rows / total) + '%' }"></span></div>
        <div class="matrix" role="img"
          :aria-label="'卡 ' + (index + 1) + '，' + card.active + ' 个专家接到 ' + card.rows + ' 行，单个最多 ' + Math.max(...card.cells.map(item => item.count)) + ' 行'">
          <span v-for="cell in card.cells" :key="cell.id" class="cell"
            :class="{ excluded: cell.id >= pool, active: cell.count, peak: cell.count === peak }"
            :style="cell.count ? { '--tint': 20 + 80 * cell.count / peak + '%' } : {}"
            :title="'专家 ' + cell.id + (cell.id >= pool ? ' 不参与抽签' : ' 接到 ' + cell.count + ' 行')">
            {{ cell.count || (cell.id < pool ? '·' : '') }}
          </span>
        </div>
        <div class="split">
          <small>接到全批 {{ (100 * card.rows / total).toFixed(1) }}%</small>
          <small>读 {{ card.active }} × {{ sizeMiB }} = {{ card.active * sizeMiB }} MiB</small>
        </div>
      </div>
    </div>
    <small class="key">
      <span><i class="cell active">n</i>格内为行数</span>
      <span><i class="cell active peak">{{ peak }}</i>本次最多</span>
      <span><i class="cell">·</i>没抽中</span>
      <span><i class="cell excluded"></i>不参与</span>
    </small>
    <template #reading>
      第 {{ draw }} 次抽签，{{ users }} 人共派出 {{ total }} 行。只计本层专家权重，每份读一次，算术强度为
      <b>{{ total }} ÷ {{ used }} ≈ {{ (total / used).toFixed(2) }} FLOP/byte</b>。
      两卡行数相差 <b>{{ Math.abs(cards[0].rows - cards[1].rows) }}</b> 行。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.slider b { min-width:3.6em; text-align:right }
.summary { display:grid; grid-template-columns:1fr 1fr 1.2fr; gap:6px; padding:10px 0; border-block:1px solid var(--edge); text-align:center }
.summary strong { display:block; font-size:clamp(13px,2.6vw,18px) }
.cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,232px),1fr)); gap:18px }
.cards strong { font-size:13px }
.share { height:5px; margin:7px 0 10px; background:var(--edge); border-radius:4px; overflow:hidden }
.share span { display:block; height:100%; background:var(--signal) }
.matrix { display:grid; grid-template-columns:repeat(8,minmax(0,1fr)); gap:3px; margin-bottom:6px }
.cell { display:grid; place-items:center; height:25px; border-radius:4px; border:1px solid var(--edge); font:600 12px/1 system-ui,sans-serif; font-variant-numeric:tabular-nums }
.excluded { background:var(--hatch); opacity:.65 }
.active { color:var(--dark); background:color-mix(in srgb,var(--mint) var(--tint,58%),#f8fffd) }
.peak { background:var(--sand) }
.key { display:flex; flex-wrap:wrap; gap:7px 14px }
.key span { display:flex; align-items:center; gap:6px }
.key .cell { width:26px; height:20px; font-size:11px }
@media (max-width:420px) {
  .routing .switches { gap:4px }
  .routing button { padding:6px; min-width:30px }
  .matrix { gap:2px }
  .cell { height:23px; font-size:11px }
}
</style>
