<script setup lang="ts">
import { computed, ref } from 'vue'

const prob = ref(5)
const scenarios = [
  { label: '文本变少', value: 5 },
  { label: '文本持平', value: 8 },
  { label: '触发裁剪', value: 20 },
]
const routes = computed(() => [
  { name: 'A', first: '12', last: '34', old: 20, next: 22 },
  { name: 'B', first: '123', last: '4', old: 10, next: prob.value },
])
const totals = computed(() => [
  { name: '旧策略', a: 10, b: 5 },
  { name: '新策略', a: 11, b: prob.value / 2 },
])
const ratio = computed(() => (22 + prob.value) / 30)
const clipped = computed(() => (2 * 1.1 + Math.min(prob.value / 10, 1.2)) / 3)
const result = computed(() => {
  if (prob.value < 8) return 'A 增加了 1 个百分点，仍补不回 B 减少的部分。'
  if (prob.value === 8) return 'A 多了 1 个百分点，B 少了 1 个百分点。总量不变，两条路的概率都变了。'
  if (prob.value > 12) return 'B 的比值超过了 1.2。先合并再裁剪，会让 A 未用到的额度抵消 B 的部分超额。'
  return '两条路径合计的概率增加了，两个比值都没有触及 1.2 以上的区域。'
})
</script>

<template>
  <section class="path-odds" aria-label="两条采样路径怎样合成同一文本的概率">
    <div class="presets" role="group" aria-label="切换示例">
      <button v-for="s in scenarios" :key="s.value" type="button" :aria-pressed="prob === s.value"
        @click="prob = s.value">{{ s.label }}</button>
    </div>
    <label>
      <span>新策略第一步选中 123 的概率 <b>{{ prob }}%</b></span>
      <input v-model.number="prob" type="range" min="0" max="40" step="1" :aria-valuetext="prob + '%'" />
    </label>
    <div class="guide">沿线从上往下读，每格概率依次为旧 → 新</div>
    <div class="fork" aria-hidden="true">
      <svg viewBox="0 0 100 24" preserveAspectRatio="none">
        <path d="M50 0 C50 18 25 5 25 24" class="tone-a"/>
        <path d="M50 0 C50 18 75 5 75 24" class="tone-b"/>
      </svg>
      <span>{"id":</span>
    </div>
    <div class="paths">
      <div v-for="r in routes" :key="r.name" class="path" :class="r.name === 'A' ? 'tone-a' : 'tone-b'">
        <div class="node"><b>{{ r.first }}</b><span>{{ r.old }}% → {{ r.next }}%</span></div>
        <div class="node"><b>{{ r.last }}</b><span>50% → 50%</span></div>
        <div class="route">{{ r.name }} · {{ r.old / 2 }}% → {{ r.next / 2 }}%<strong>× {{ (r.next / r.old).toFixed(2) }}</strong></div>
      </div>
    </div>
    <div class="scale">合计得到 1234 的概率 · 横轴 0 到 32%</div>
    <div v-for="r in totals" :key="r.name" class="sum-row">
      <span>{{ r.name }}</span>
      <div class="rail" aria-hidden="true">
        <div class="tone-a" :style="{ width: 100 * r.a / 32 + '%' }">A</div>
        <div v-if="r.b" class="tone-b" :style="{ width: 100 * r.b / 32 + '%' }">{{ r.b >= 5 ? 'B' : '' }}</div>
      </div>
      <b>{{ (r.a + r.b).toFixed(1) }}%</b>
    </div>
    <div class="stats" aria-live="polite">
      <div>合计比值 <b>{{ ratio.toFixed(3) }}</b></div>
      <div>先合再裁 <b>{{ Math.min(ratio, 1.2).toFixed(3) }}</b></div>
      <div>先裁再合 <b>{{ clipped.toFixed(3) }}</b></div>
    </div>
    <div class="note">正优势设为 1，裁剪上界为 1.2。{{ result }}</div>
  </section>
</template>

<style scoped>
.path-odds {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --line: color-mix(in srgb, var(--ink) 18%, transparent);
  --muted: color-mix(in srgb, var(--ink) 75%, transparent);
  color: var(--ink); font: 14px/1.6 system-ui, sans-serif; font-variant-numeric: tabular-nums;
  border: 1px solid var(--line); border-radius: 18px; padding: clamp(12px, 3vw, 24px); margin: 26px 0;
  container-type: inline-size; background: color-mix(in srgb, var(--accent) 3%, transparent);
}
.tone-a { --tone: var(--accent) }
.tone-b { --tone: var(--ink) }
.presets { display: flex; gap: 6px; flex-wrap: wrap }
.presets button {
  cursor: pointer; color: inherit; font-size: 13px; padding: 8px 4px; flex: 1 0 auto;
  border-radius: 22px; border: 1px solid var(--line);
}
.presets button[aria-pressed=true] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent) }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
label { display: grid; margin: 18px 0 10px }
label span, .sum-row { display: flex; align-items: center; justify-content: space-between }
input { display: block; width: 100%; margin: 0; accent-color: var(--accent); height: 30px; cursor: pointer }
.guide, .scale, .note { color: var(--muted); font-size: 13px }
.guide, .fork, .paths, .stats { text-align: center }
.fork { display: grid; position: relative; justify-items: center; margin-top: 10px; padding-bottom: 24px }
.fork span { font: 600 15px/1.9 ui-monospace, monospace; border-radius: 7px; padding: 0 16px; border: 1px solid var(--line) }
svg { position: absolute; bottom: 0; width: 100%; height: 24px }
svg path { fill: none; stroke: var(--tone); stroke-width: 1.5; vector-effect: non-scaling-stroke }
.paths { display: grid; grid-template-columns: 1fr 1fr }
.path { padding: 0 4px }
.node, .route {
  background: color-mix(in srgb, var(--tone) 9%, transparent); border-radius: 10px;
  position: relative; padding: 8px 3px; font-size: 13px;
}
.node { margin-bottom: 13px; display: flex; align-items: center; justify-content: center; gap: 10px }
.node::after { content: ''; position: absolute; top: 100%; left: 50%; width: 1.5px; height: 13px; background: var(--tone) }
.node b, .route strong { font: 650 17px/1.4 ui-monospace, monospace; color: var(--tone); display: block }
.route { border: 1px solid var(--tone) }
.scale { margin: 18px 0 6px }
.sum-row { gap: 10px; font-size: 13px; margin-top: 5px }
.sum-row b { min-width: 4em; text-align: right }
.rail { display: flex; flex: 1; background: color-mix(in srgb, var(--ink) 5%, transparent); border-radius: 6px; overflow: hidden; height: 24px }
.rail div { line-height: 24px; font-weight: 600; text-align: center; border-bottom: 3px solid var(--tone); background: color-mix(in srgb, var(--tone) 20%, transparent) }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line); margin: 18px 0 10px; padding-top: 12px; font-size: 13px }
.stats b { display: block; font: 600 18px/1.5 ui-monospace, monospace }
@container (max-width: 390px) {
  .node { display: block }
  .node, .route, .presets button, .guide, .stats, .scale, label { font-size: 12px }
  .path { padding: 0 3px }
  .stats b { font-size: 16px }
}
</style>
