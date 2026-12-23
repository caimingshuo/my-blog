<script setup lang="ts">
import { computed, ref } from 'vue'

const modes = ['联合注意力', '屏蔽文字', '文字停梯度']
const mode = ref(0)
const red = ref(2)
const tokens = ['画', '红色', '图块 A', '图块 B']
const values = computed(() => [0, red.value, 0, 1])
// exp of the four logits [0, log(2), 0, 0] for the first image query.
const weights = computed(() => {
  const w = mode.value === 1 ? [0, 0, 1, 1] : [1, 2, 1, 1]
  const sum = w.reduce((a, b) => a + b, 0)
  return w.map(v => v / sum)
})
const y = computed(() => weights.value.reduce((s, w, i) => s + w * values.value[i], 0))
const grad = computed(() => mode.value === 2 ? 0 : y.value * weights.value[1])
const explanations = [
  '图块 A 可以读取文字。改变「红色」的值，前向输出和回传梯度都会变。',
  '两个文字位置都被遮住了。余下两个图块平分注意力，改变文字不影响输出。',
  '前向仍会读取文字。反向在文字的 K、V 处停止，文字侧收不到这条路径的梯度。'
]
</script>

<template>
  <section class="mot-lab" aria-label="单个图像查询的注意力实验">
    <div class="lab-modes" role="group" aria-label="注意力与梯度设置">
      <button v-for="(name, i) in modes" :key="name" type="button"
        :aria-pressed="mode === i" @click="mode = i">{{ name }}</button>
    </div>
    <div class="lab-grid">
      <div class="lab-key">查询 A</div>
      <strong v-for="t in tokens" :key="t">{{ t }}</strong>
      <div class="lab-key">权重 α</div>
      <div v-for="(w, i) in weights" :key="'a'+i" class="lab-w"
        :style="{ '--amount': (100 * w) + '%' }">{{ w ? (100 * w) + '%' : '遮挡' }}</div>
      <div class="lab-key">值 V</div>
      <div v-for="(v, i) in values" :key="'v'+i" :class="{ hot: i === 1 }">{{ v.toFixed(1) }}</div>
      <div class="lab-key">α × V</div>
      <div v-for="(v, i) in values" :key="'x'+i">{{ (v * weights[i]).toFixed(2) }}</div>
    </div>
    <label class="lab-slider">「红色」的 V
      <input v-model.number="red" type="range" min="0" max="4" step="0.1" />
      <span>{{ red.toFixed(1) }}</span>
    </label>
    <div class="lab-bottom" aria-live="polite">
      <div>图块 A 的输出 <strong>{{ y.toFixed(2) }}</strong></div>
      <div>「红色」的梯度 <strong>{{ grad.toFixed(3) }}</strong></div>
    </div>
    <div class="lab-note">{{ explanations[mode] }}</div>
  </section>
</template>

<style scoped>
.mot-lab {
  --ink-local:var(--read-ink,var(--vp-c-text-1));
  --brand-local:var(--read-accent,var(--vp-c-brand-1));
  --line-local:color-mix(in srgb,var(--ink-local) 16%,transparent);
  margin: 28px 0; padding: clamp(12px,3vw,24px); border: 1px solid var(--line-local);
  background:color-mix(in srgb,var(--brand-local) 5%,transparent); border-radius:18px;
  font: 14px/1.55 system-ui,sans-serif; color:var(--ink-local);font-variant-numeric:tabular-nums;
}
.lab-modes,.lab-bottom,.lab-slider {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lab-modes button {cursor:pointer;border:1px solid var(--line-local);padding:8px 12px;border-radius:24px;font:inherit;color:inherit}
.lab-modes button[aria-pressed=true] {color:var(--ink-local);background:color-mix(in srgb,var(--brand-local) 19%,transparent);border-color:var(--brand-local);font-weight:650}
.lab-modes button:focus-visible,.lab-slider input:focus-visible {outline:2px solid var(--brand-local);outline-offset:3px}
.lab-grid {display:grid;grid-template-columns:1.2fr repeat(4,1fr);text-align:center;align-items:center;gap:8px 4px;margin:22px 0}
.lab-key {text-align:left;color:var(--read-faint)}
.lab-w {padding:9px 0;border-radius:6px;background:color-mix(in srgb,var(--brand-local) calc(var(--amount) * .65),transparent)}
.hot,.lab-bottom strong {color:var(--brand-local)}
.lab-slider {padding:10px 0;border-block:1px solid var(--line-local)}
.lab-slider input {flex:1;min-width:55px;accent-color:var(--brand-local);height:26px;cursor:pointer}
.lab-slider span {min-width:2.3em;text-align:right}
.lab-bottom {margin:16px 0 8px;justify-content:space-between}
.lab-bottom strong {font-size:1.35em;margin-left:3px}
.lab-note {color:var(--read-faint);font-size:13px}
@media(max-width:560px){.mot-lab{font-size:12px}.lab-modes{gap:4px}.lab-modes button{padding:8px 6px}.lab-bottom strong{font-size:1.15em}}
</style>
