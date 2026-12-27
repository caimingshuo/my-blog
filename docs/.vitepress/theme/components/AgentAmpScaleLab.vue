<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const exponent = ref(12)
const cap = ref(0.125)
const scale = computed(() => 2 ** exponent.value)
const pos = (e: number) => (e + 30) / 50 * 100 + '%'
const display = (g: number) => g === 0 ? '0' : Math.abs(g) < 0.001 ? g.toExponential(3) : String(+g.toPrecision(5))
const power = (e: number) => String(e).replace('-', '−')

// Only signed, exact powers of two cross this one binary16 boundary.
// At 2^-25 a round-to-nearest, ties-to-even conversion gives zero.
const lanes = computed(() => [
  { label: '第一轮 · 查站', e: exponent.value - 2, sign: 1, color: 'var(--sky)' },
  { label: '第二轮 · 7', e: exponent.value - 26, sign: -1, color: 'var(--mint)' },
].map(lane => ({
  ...lane,
  saved: lane.e > 15 ? null : lane.e <= -25 ? 0 : lane.sign * 2 ** lane.e,
  status: lane.e > 15 ? '溢出' : lane.e <= -25 ? '舍入为零' : lane.e < -14 ? '次正规数' : '正规数'
})))

const comparison = computed(() => {
  const [a, b] = lanes.value.map(l => l.saved)
  if (a === null || b === null) return null
  const norm = Math.hypot(a, b)
  const make = (label: string, factor: number) => ({
    label, a: a * factor / scale.value, b: b * factor / scale.value, norm: norm * factor / scale.value
  })
  const correct = make('先除再裁', Math.min(1, cap.value / (norm / scale.value)))
  const early = make('先裁再除', Math.min(1, cap.value / norm))
  return { rows: [correct, early], ratio: early.norm / correct.norm }
})
</script>

<template>
  <ArticleExperiment title="同一个缩放倍数，能同时保住两轮梯度吗？" hint="手算一次 FP16 写入。横轴是缩放后绝对值的二进制指数，每向右一格就翻倍。两轮分别作用在两个参数上。">
    <label class="slider">缩放 S
      <input v-model.number="exponent" type="range" min="0" max="18" step="1" :aria-valuetext="scale + ' 倍'"/>
      <b>× {{ scale }}</b>
    </label>
    <div class="switches" role="group" aria-label="常用缩放倍数">
      <button v-for="e in [0, 1, 2, 12, 18]" :key="e" type="button" :aria-pressed="exponent === e" @click="exponent = e">× {{ 2 ** e }}</button>
    </div>
    <div class="spectrum">
      <div v-for="l in lanes" :key="l.label" class="lane">
        <div class="split"><strong>{{ l.label }}</strong><span>{{ l.sign < 0 ? '−' : '+' }}2<sup>{{ power(l.e) }}</sup> → <b>{{ l.status }}</b></span></div>
        <div class="axis" aria-hidden="true">
          <i class="tiny"></i><i class="normal"></i>
          <i v-for="x in [-25,-14,0,16]" :key="x" class="tick" :style="{left:pos(x)}"></i>
          <i class="pointer" :style="{left:pos(l.e), background:l.color}"></i>
        </div>
      </div>
      <div class="scale" aria-hidden="true">
        <span v-for="x in [-25,-14,0,16]" :key="x" :style="{left:pos(x)}">{{ power(x) }}</span>
      </div>
      <small>本例只取整数指数。−25 及以下写成零，−24 至 −15 是次正规数，−14 至 15 是正规数，16 起溢出。</small>
    </div>
    <div class="switches" role="group" aria-label="二范数裁剪上限">
      <strong>范数上限</strong>
      <button v-for="c in [0.125, 0.5]" :key="c" type="button" :aria-pressed="cap === c" @click="cap = c">{{ c }}</button>
    </div>
    <div v-if="comparison" class="results">
      <small>两种次序交给优化器的梯度，横条满格表示二范数为 0.25。</small>
      <div v-for="(row, i) in comparison.rows" :key="row.label" class="result">
        <div class="split"><strong>{{ row.label }}</strong><span>范数 {{ display(row.norm) }}</span></div>
        <div class="rail" aria-hidden="true"><i :style="{width:row.norm * 400 + '%', background:i ? 'var(--sand)' : 'var(--mint)'}"></i></div>
        <div class="split"><span>第一轮 {{ display(row.a) }}</span><span>第二轮 {{ display(row.b) }}</span></div>
      </div>
    </div>
    <template #reading>
      <template v-if="!comparison">第一轮到了 65536，超出 FP16 的有限范围。按 GradScaler 检出非有限梯度的情形，跳过本次更新。</template>
      <template v-else>
        {{ lanes[1].saved === 0 ? '第二轮写入时已变成零，反缩放无法恢复。' : '两轮都通过了这次 FP16 写入。' }}
        <template v-if="comparison.ratio === 1">两种次序这次给出相同的范数。</template>
        <template v-else>先裁再除相当于把上限降到 <b>{{ display(cap / scale) }}</b>，最终范数只剩正确次序的 <b>1/{{ Math.round(1 / comparison.ratio) }}</b>。</template>
      </template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.spectrum,.results {display:grid;gap:12px}
.lane {display:grid;gap:8px}
.axis {position:relative;background:var(--hatch);border-radius:5px;height:24px}
.axis::before {content:'';position:absolute;inset:0;background:repeating-linear-gradient(to right,var(--edge) 0 1px,transparent 1px 2%);z-index:1}
.axis i {display:block;position:absolute;top:0;bottom:0}
.tiny {left:10%;width:22%;background:color-mix(in srgb,var(--sand) 62%,var(--dark))}
.normal {left:32%;width:60%;background:color-mix(in srgb,var(--sky) 50%,var(--dark))}
.axis .tick {width:1px;background:var(--ink);opacity:0.55;bottom:-4px}
.axis .pointer {width:12px;transform:translateX(-50%);top:-3px;bottom:-3px;border:2px solid var(--ink);border-radius:6px;z-index:2}
.scale {position:relative;height:14px;font:12px/1 ui-monospace,monospace}
.scale span {position:absolute;transform:translateX(-50%)}
.results {border-top:1px solid var(--edge);padding-top:12px}
.result {display:grid;gap:5px;font-size:13px}
.rail {background:var(--edge);height:12px;border-radius:4px;overflow:hidden}
.rail i {display:block;height:100%}
</style>
