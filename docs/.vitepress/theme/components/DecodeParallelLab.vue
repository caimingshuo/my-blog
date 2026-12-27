<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const batch = ref(256)
const link = ref(50)
const budget = ref(32)
const MiB = 2 ** 20
const GiB = 2 ** 30
const weights = 36 * 368 * MiB
const hbm = 2e12
const peak = 400e12
const rounds = 2 * 36
const startupMs = rounds * .003
const fixed = (n: number) => n.toFixed(2)
const width = (n: number, total: number) => 100 * n / total + '%'
function reset() {
  batch.value = 256
  link.value = 50
  budget.value = 32
}

const step = computed(() => {
  // A single rank owns half of the KV entries in either layout.
  const token = batch.value / 2 * 36 * 4096
  const old = token * 1024
  const pages = token * 1040
  const kvMs = (old + token) / hbm * 1000
  const flopsMs = batch.value / 2 * weights / peak * 1000
  const sent = rounds * batch.value * 4096 * 2
  const plans = ['DP', 'TP'].map((name, i) => {
    const local = i === 0 ? weights : weights / 2
    const used = (local + pages) / GiB
    const readMs = local / hbm * 1000
    const linear = Math.max(flopsMs, readMs)
    const comm = i === 0 ? 0 : startupMs + sent / (link.value * 1e9) * 1000
    const time = linear + kvMs + comm
    return {
      name, requests: i === 0 ? batch.value / 2 : batch.value, heads: i === 0 ? 8 : 4,
      weightGiB: local / GiB, used, fits: used <= budget.value,
      linear, comm, time, limit: flopsMs < readMs ? '带宽' : flopsMs > readMs ? '算力' : '拐点',
    }
  })
  const [dp, tp] = plans
  const margin = dp.linear - tp.linear - startupMs
  return {
    plans, old, token, pages, kvMs, sent, diff: dp.time - tp.time,
    breakEven: margin > 0 ? sent / (margin * 1e6) : null,
    spaceScale: Math.max(budget.value, dp.used), timeScale: Math.max(dp.time, tp.time),
  }
})
</script>

<template>
  <ArticleExperiment class="parallel" title="两张卡，各分走哪一半？"
    hint="每条历史 1,024，每页 16 个位置。两卡同时推进同一批请求。每卡 400 TFLOP/s，带宽 2 TB/s。">
    <div class="split">
      <div class="switches" role="group" aria-label="两卡合计请求数">
        总请求
        <button type="button" v-for="n in [64, 128, 256, 400]" :key="n" :aria-pressed="batch === n" @click="batch = n">{{ n }}</button>
      </div>
      <button type="button" @click="reset">恢复默认</button>
    </div>
    <div class="switches" role="group" aria-label="每方向有效互连带宽，单位 GB 每秒">
      互连 GB/s
      <button type="button" v-for="n in [25, 50, 100, 200]" :key="n" :aria-pressed="link === n" @click="link = n">{{ n }}</button>
    </div>
    <div class="switches" role="group" aria-label="每卡留给线性权重与 KV 的总容量，单位 GiB">
      净空间 GiB
      <button type="button" v-for="n in [24, 28, 32, 48]" :key="n" :aria-pressed="budget === n" @click="budget = n">{{ n }}</button>
    </div>

    <div class="layouts">
      <div v-for="p in step.plans" :key="p.name">
        <strong>{{ p.name }} · {{ p.name === 'DP' ? '分请求' : '分 KV 头' }}</strong>
        <div class="matrix" role="img" :aria-label="p.name === 'DP' ? '每张卡拿一半请求的全部八个 KV 头' : '每张卡拿全部请求的四个 KV 头'">
          <span v-for="j in 32" :key="j" :class="(p.name === 'DP' ? j <= 16 : (j - 1) % 8 < 4) ? 'card-a' : 'card-b'"></span>
        </div>
        <small>每卡 {{ p.requests }} 条 × {{ p.heads }} 头</small>
      </div>
    </div>
    <small>每行 {{ batch / 4 }} 条请求，每列一个 KV 头。浅绿和斜纹分别代表两张卡。每卡读旧 KV {{ fixed(step.old / GiB) }} GiB，写新 KV {{ step.token / MiB }} MiB。</small>

    <div class="tracks">
      <div class="split"><strong>每卡占用 · GiB</strong><small>竖线为 {{ budget }} GiB 预算</small></div>
      <div v-for="p in step.plans" :key="p.name" class="pair">
        <div class="split">
          <span>{{ p.name }}　权重 {{ fixed(p.weightGiB) }} + KV 页 {{ fixed(step.pages / GiB) }}</span>
          <strong>{{ fixed(p.used) }} · {{ p.fits ? '可放下' : '超预算' }}</strong>
        </div>
        <div class="band" aria-hidden="true">
          <span class="linear" :style="{width: width(p.weightGiB, step.spaceScale)}"></span>
          <span class="cache" :style="{width: width(step.pages / GiB, step.spaceScale)}"></span>
          <i :style="{left: width(budget, step.spaceScale)}"></i>
        </div>
      </div>
    </div>

    <div class="tracks">
      <div class="split">
        <strong>单步估算 · ms</strong>
        <small>TP 每卡发出 {{ step.sent / MiB }} MiB，接收等量</small>
      </div>
      <div v-for="p in step.plans" :key="p.name" class="pair">
        <div class="split">
          <span>{{ p.name }}　线性层{{ p.limit === '拐点' ? '到达拐点' : '受限于' + p.limit }}</span>
          <strong>{{ p.fits ? fixed(p.time) + ' ms' : '放不下这批请求' }}</strong>
        </div>
        <template v-if="p.fits">
          <div class="band" aria-hidden="true">
            <span class="linear" :style="{width: width(p.linear, step.timeScale)}"></span>
            <span class="cache" :style="{width: width(step.kvMs, step.timeScale)}"></span>
            <span class="comm" :style="{width: width(p.comm, step.timeScale)}"></span>
          </div>
          <small class="legend">
            <span class="linear">线性层 {{ fixed(p.linear) }}</span>
            <span class="cache">KV 读写 {{ fixed(step.kvMs) }}</span>
            <span class="comm">通信 {{ fixed(p.comm) }}</span>
          </small>
        </template>
      </div>
    </div>
    <template #reading>
      <template v-if="!step.plans[1].fits">两种切法都超预算。减小总请求数或增加每卡净空间。</template>
      <template v-else-if="!step.plans[0].fits">只有 TP 能整批放下。DP 每卡还差 <b>{{ fixed(step.plans[0].used - budget) }} GiB</b>，拆批后还要重算读权重的次数。</template>
      <template v-else>
        这组假设下，<b>{{ step.diff > 0 ? 'TP' : 'DP' }} 少用 {{ fixed(Math.abs(step.diff)) }} ms</b>。
        <template v-if="step.breakEven">保持批大小不变，互连超过 {{ step.breakEven.toFixed(1) }} GB/s，TP 省下的线性层时间才多于通信时间。</template>
        <template v-else>两种切法的线性层计算时间相同，都足以覆盖读权重的时间。即便提高互连带宽，TP 仍要支付启动开销。</template>
      </template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.layouts { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px }
.matrix { display:grid; grid-template-columns:repeat(8,1fr); gap:2px; margin:6px 0 }
.matrix span { height:14px; border-radius:2px }
.card-a, .linear { background:var(--mint) }
.card-b { background:repeating-linear-gradient(125deg,var(--sky) 0 4px,#7299c3 4px 6px) }
.cache { background:var(--sky) }
.comm { background:var(--sand) }
.tracks, .pair { display:grid; gap:9px }
.legend { display:flex; flex-wrap:wrap; gap:4px 8px }
.legend span { color:var(--dark); border-radius:4px; padding:0 4px }
.pair { gap:4px; font-size:13px }
.parallel .band { height:18px; position:relative }
.band i { position:absolute; top:0; bottom:0; border-left:2px solid var(--dark); box-shadow:-1px 0 white; transform:translateX(-2px) }
@media (max-width:420px) {
  .layouts { gap:8px }
  .parallel .switches { gap:4px }
  .parallel .switches button { padding:6px; min-width:32px }
}
</style>
