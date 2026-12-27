<script setup lang="ts">
import { computed, ref } from 'vue'

const cards = ref(2)
const slow = ref(6)
const times = computed(() => [slow.value, 1, 1, 5, 2, 3])
const names = ['A', 'B', 'C', 'D', 'E', 'F']
const busy = computed(() => times.value.reduce((s, t) => s + t, 0))
type Run = { name: string, start: number, end: number, i: number }

// Both policies receive the same queue, in the same order. Break ties by slot.
function schedule(barrier: boolean) {
  const n = cards.value
  const free = Array(n).fill(0) as number[]
  const lanes: Run[][] = Array.from({length: n}, () => [])
  times.value.forEach((cost, i) => {
    if (barrier && i % n === 0) free.fill(Math.max(...free))
    const w = free.indexOf(Math.min(...free))
    const start = free[w]
    free[w] += cost
    lanes[w].push({ name: names[i], start, end: free[w], i })
  })
  const end = Math.max(...free)
  return { label: barrier ? '整批等齐' : '空一张补一份', lanes, end, idle: end * n - busy.value }
}
// Fixed assignment, no release times or precedence. There are at most 4^6 leaves.
function optimal() {
  const n = cards.value
  const free: number[] = Array(n).fill(0)
  const trial: Run[][] = Array.from({ length:n }, () => [])
  let end = Infinity
  let lanes: Run[][] = []
  function visit(i: number) {
    if (i === times.value.length) {
      end = Math.max(...free)
      lanes = trial.map(row => row.slice())
      return
    }
    const seen = new Set<number>()
    for (let w = 0; w < n; w++) {
      const start = free[w]
      const finish = start + times.value[i]
      if (seen.has(start) || finish >= end) continue
      seen.add(start)
      trial[w].push({ name:names[i], start, end:finish, i })
      free[w] = finish
      visit(i+1)
      free[w] = start
      trial[w].pop()
    }
  }
  visit(0)
  return { label:'已知耗时的最优解', lanes, end, idle:end*n-busy.value }
}
const plans = computed(() => [schedule(true), schedule(false), optimal()])
const floor = computed(() => Math.max(...times.value,busy.value/cards.value))
const gap = computed(() => plans.value[1].end - plans.value[2].end)
const scale = computed(() => Math.max(...plans.value.map(p => p.end)))
const ticks = computed(() => {
  const labels = [0]
  for (let t = 3; t < scale.value - 1; t += 3) labels.push(t)
  return [...labels, scale.value]
})
const saved = computed(() => plans.value[0].end - plans.value[1].end)
</script>

<template>
  <section class="dispatch" aria-label="三种评测排队方式的时间线">
    <div class="controls">
      <div class="slots" role="group" aria-label="可用 GPU 数">
        <span>GPU 数</span>
        <button v-for="n in [1,2,3,4]" :key="n" type="button"
          :aria-pressed="cards===n" @click="cards=n">{{ n }}</button>
      </div>
      <label>A 的耗时
        <input v-model.number="slow" type="range" min="1" max="8" step="1" />
        <b>{{ slow }} 分</b>
      </label>
    </div>
    <div class="key">前两排按 A 到 F 派发，第三排搜索最优分配。斜纹表示空闲。</div>
    <div v-for="p in plans" :key="p.label" class="plan">
      <div class="metrics"><strong>{{ p.label }}</strong><span>空闲 {{ p.idle }} 卡分</span><b>{{ p.end }} 分钟</b></div>
      <div v-for="(lane,k) in p.lanes" :key="k" class="track">
        <span>卡 {{ k+1 }}</span>
        <div class="rail">
          <div class="idle" :style="{width: p.end/scale*100 + '%'}"></div>
          <div v-for="r in lane" :key="r.name" class="job" :class="'job'+r.i"
            :style="{left: r.start/scale*100+'%', width:(r.end-r.start)/scale*100+'%'}"
            :title="r.name+' · '+r.start+'–'+r.end+' 分钟'">
            <span>{{ r.name }}</span><span class="sr">，第 {{ r.start }} 到 {{ r.end }} 分钟</span>
          </div>
        </div>
      </div>
      <div class="axis" aria-hidden="true">
        <span v-for="t in ticks" :key="t" :style="{left:t/scale*100+'%'}">{{ t }}</span>
      </div>
    </div>
    <div class="verdict" aria-live="polite">
      <span>总工作量 {{ busy }} 卡分，<b>{{ saved ? '补位早收工 ' + saved + ' 分钟' : '两种在线排法同时收工' }}</b>。<br>
        下界 {{ Number.isInteger(floor * 2) ? floor : busy + '/' + cards }} 分，补位与最优解{{ gap?'相差 '+gap+' 分钟':'一样快' }}。</span>
      <button type="button" @click="cards=2; slow=6">恢复示例</button>
    </div>
  </section>
</template>

<style scoped>
.dispatch {
  --fg:var(--read-ink,var(--vp-c-text-1));--accent:var(--read-accent,var(--vp-c-brand-1));
  --hair:color-mix(in srgb,var(--fg) 14%,transparent);
  --dim:var(--read-faint,var(--vp-c-text-2));
  margin:28px 0; padding:clamp(14px,3vw,24px); color:var(--fg); border:1px solid var(--hair);
  background:color-mix(in srgb,var(--accent) 4%,transparent); border-radius:18px;
  font:14px/1.55 system-ui,sans-serif; font-variant-numeric:tabular-nums;
}
.controls,.slots,.metrics,.controls label,.verdict { display:flex;align-items:center;gap:8px }
.controls,.verdict { flex-wrap:wrap;justify-content:space-between;gap:12px }
.controls label{ flex:1 1 200px;max-width:320px;white-space:nowrap }
.controls input{ flex:1;min-width:60px;accent-color:var(--accent);cursor:pointer }
.dispatch button{ font:inherit;color:inherit;border:1px solid var(--hair);background:transparent;border-radius:10px;cursor:pointer;min-width:32px;padding:5px 7px }
.dispatch button[aria-pressed=true]{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 16%,transparent);font-weight:650}
.dispatch :focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.key{margin-top:12px;font-size:12px;color:var(--dim)}
.plan {margin:18px 0 14px}
.metrics {margin-bottom:8px;flex-wrap:wrap}
.metrics span{font-size:12px;margin-left:auto;color:var(--dim)}
.metrics b,.verdict b{color:var(--accent)}
.track{display:grid;grid-template-columns:36px minmax(0,1fr);align-items:center;margin:4px 0;font-size:12px;color:var(--dim)}
.rail{position:relative;height:30px}
.idle,.job {position:absolute;inset-block:0;border-radius:5px}
.idle {background:repeating-linear-gradient(120deg,transparent 0 4px,var(--hair) 4px 5px)}
.job{box-sizing:border-box;display:grid;place-items:center;color:#162632;font:650 12px/1 system-ui,sans-serif;background:#94dcce;border-inline:1px solid #15253075}
.job0{background:#ffc893}.job1,.job4{background:#a9cafa}.job3{background:#c5b8ee}
.axis {position:relative;margin:6px 0 0 36px;height:17px;font-size:11px;color:var(--dim)}
.axis span{position:absolute;white-space:nowrap;width:max-content;transform:translateX(-50%)}
.verdict {border-top:1px solid var(--hair);padding-top:15px;font-size:13px}
.sr {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media(max-width:480px){.dispatch{font-size:13px}.slots{width:100%;justify-content:space-between}.controls label{max-width:none}.track{grid-template-columns:30px minmax(0,1fr)}.axis{margin-left:30px}.job{font-size:10px}.metrics{gap:5px}.metrics span{font-size:11px}}
</style>
