<script setup lang="ts">
import { computed, ref } from 'vue'

// Hand-written answers for eight paired trials. Each also has the right stamp as a distractor.
const cases = [
  { base: 1, extra: 2, choice: 'right' },
  { base: 2, extra: 1, choice: 'extra' },
  { base: 3, extra: 6, choice: 'extra' },
  { base: 4, extra: 12, choice: 'base' },
  { base: 5, extra: 1, choice: 'extra' },
  { base: 8, extra: 2, choice: 'base' },
  { base: 12, extra: 3, choice: 'right' },
  { base: 16, extra: 8, choice: 'extra' }
] as const
const modes = ['原有两个候选', '再加一个候选']
const extended = ref(1)
const threshold = ref(75)
const selected = ref(2)
const iou = (d: number) => (32 - d) / (32 + d)
const percent = (a: number, n: number) => n ? +(100*a/n).toFixed(1) + '%' : '无样本'
const rows = computed(() => cases.map((item, i) => {
  const { base, extra } = item
  const choice = extended.value ? item.choice : 'base'
  const pick = choice === 'right' ? 0 : iou(item[choice])
  const best = iou(extended.value ? Math.min(base, extra) : base)
  const state = best < threshold.value / 100 ? '无解' : pick < threshold.value / 100 ? '选错' : '通过'
  return { i, base, extra, choice, best, pick, state }
}))
const hit = computed(() => rows.value.filter(r => r.state !== '无解').length)
const good = computed(() => rows.value.filter(r => r.state === '通过').length)
const row = computed(() => rows.value[selected.value])
const x = (fraction: number) => 5 + fraction * 90
</script>

<template>
  <section class="stamp-coverage" aria-label="候选覆盖和模型选择的八组成对实验">
    <div class="switch" role="group" aria-label="候选数量">
      <button v-for="(label, i) in modes" :key="label" type="button"
        :aria-pressed="extended === i" @click="extended = i">{{ label }}</button>
    </div>
    <label class="threshold">IoU 门槛
      <input type="range" min="30" max="100" step="5" v-model.number="threshold">
      <b>{{ (threshold / 100).toFixed(2) }}</b>
    </label>
    <div class="stats" aria-live="polite">
      <div>有解占比 <strong>{{ percent(hit, 8) }}</strong><span>{{ hit }} / 8</span></div>
      <div>有解时选对 <strong>{{ percent(good, hit) }}</strong><span>{{ hit ? good + ' / ' + hit : '—' }}</span></div>
      <div>最终通过 <strong>{{ percent(good, 8) }}</strong><span>{{ good }} / 8</span></div>
    </div>
    <div class="legend">
      <span>● 选中</span><span>◇ 最高</span><span>┆ 门槛</span>
      <span>同分时重合</span>
    </div>
    <div class="tr labels">
      <span>组</span><span class="scale"><span>0</span><span>IoU</span><span>1</span></span>
      <span>选中</span><span>判定</span>
    </div>
    <button v-for="r in rows" :key="r.i" type="button" class="tr"
      :class="{'no-proposal': r.state === '无解', 'miss': r.state === '选错'}"
      :aria-pressed="selected === r.i" :aria-label="'第'+(r.i+1)+'组，最高 '+r.best.toFixed(3)+'，选中 '+r.pick.toFixed(3)+'，'+r.state"
      @click="selected = r.i">
      <span>{{ r.i+1 }}</span>
      <svg width="100%" height="34" aria-hidden="true">
        <line x1="5%" x2="95%" y1="17" y2="17" class="track"/>
        <line :x1="x(threshold/100)+'%'" :x2="x(threshold/100)+'%'" y1="0" y2="34" class="boundary"/>
        <line :x1="x(r.pick)+'%'" :x2="x(r.best)+'%'" y1="17" y2="17"
          stroke="currentColor" opacity=".65" stroke-width="2.5"/>
        <svg :x="x(r.best)+'%'" y="17" overflow="visible">
          <path d="M0 -7 L7 0 L0 7 L-7 0Z" fill="none" stroke="currentColor" stroke-width="1.6"/>
        </svg>
        <circle :cx="x(r.pick)+'%'" cy="17" r="3.4" fill="currentColor"/>
      </svg>
      <span>{{ r.pick.toFixed(3) }}</span><b>{{ r.state }}</b>
    </button>
    <div class="details" aria-live="polite">
      <b>第 {{ selected+1 }} 组 · 最高 {{ row.best.toFixed(3) }}</b>
      <div>原候选右移 {{ row.base }} px<span v-if="extended">，新增候选右移 {{ row.extra }} px</span>。选了{{ row.choice === 'right' ? '右边那枚邮票' : row.choice === 'base' ? '原候选' : '新增候选' }}。</div>
    </div>
    <div class="foot">
      <span>点任一行查看该组的候选与选择。</span>
      <button type="button" @click="extended=1; threshold=75; selected=2">复位</button>
    </div>
  </section>
</template>

<style scoped>
.stamp-coverage {
  --a:var(--read-accent,var(--vp-c-brand-1)); --muted:var(--read-faint,var(--vp-c-text-2));
  --line:var(--read-hairline,var(--vp-c-divider)); --ink:var(--read-ink,var(--vp-c-text-1));
  --wash:color-mix(in srgb,var(--a) 10%,transparent);
  color:var(--ink); border:1px solid var(--line); border-radius:18px; margin:26px 0;
  padding:clamp(12px,3vw,22px); font:14px/1.5 system-ui,sans-serif; font-variant-numeric:tabular-nums;
}
.stamp-coverage button {color:inherit; cursor:pointer; font:inherit; border-radius:8px; border:1px solid var(--line); min-height:40px; padding:4px}
.stamp-coverage button[aria-pressed=true] {border-color:var(--a); background:var(--wash)}
.stamp-coverage :is(button,input):focus-visible {outline:2px solid var(--a); outline-offset:2px}
.switch {display:grid; grid-template-columns:1fr 1fr; gap:6px}
.threshold,.legend,.scale,.foot {display:flex; align-items:center; justify-content:space-between; gap:6px}
.threshold {margin:10px 0}
.threshold input {min-width:45px; width:0; flex:1; accent-color:var(--a); height:36px}
.threshold b {min-width:3em; text-align:right; color:var(--a)}
.stats {display:grid; grid-template-columns:repeat(3,1fr); gap:4px; text-align:center; font-size:13px}
.stats>div {display:grid; gap:3px; padding:8px 0; border-radius:8px; background:var(--wash)}
.stats strong {font-size:19px; color:var(--a)}
.legend,.labels,.foot,.stats span {color:var(--muted); font-size:13px}
.legend {justify-content:center; gap:8px 16px; margin:18px 0 6px; flex-wrap:wrap}
.tr {display:grid; grid-template-columns:2em minmax(0,1fr) 3.7em 2.8em; gap:5px; text-align:center; align-items:center; width:100%}
.stamp-coverage button.tr {border-color:transparent; padding:2px 1px; color:color-mix(in srgb,#119978 70%,var(--ink))}
.stamp-coverage button.tr[aria-pressed=true] {border-color:var(--a)}
.stamp-coverage button.no-proposal {color:var(--muted)}
.stamp-coverage button.miss {color:color-mix(in srgb,#d16723 70%,var(--ink))}
.tr span {color:var(--ink)}
.scale {padding:0 4%}
.tr svg {display:block; overflow:visible}
.track {stroke:var(--muted); stroke-width:1.2; opacity:.33}
.boundary {stroke:var(--ink); stroke-dasharray:3 3; opacity:.6}
.details {background:var(--wash); margin:12px 0 8px; border-radius:9px; padding:10px 12px}
.foot button {padding:5px 12px; flex-shrink:0}
@media(max-width:540px){
  .stamp-coverage,.stats,.legend,.labels,.foot,.stats span {font-size:12px}
  .tr {grid-template-columns:1.3em minmax(0,1fr) 3.3em 2.4em; gap:3px}
  .legend {gap:6px 10px}
  .stats strong {font-size:16px}
}
</style>
