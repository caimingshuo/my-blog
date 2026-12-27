<script setup lang="ts">
import { computed, ref } from 'vue'

const modes = ['两轮模型输出', '连工具也算', '只算最后一轮']
const tokens = ['问', '车', '查', '站', '余', '7', '剩', '7', '辆', '∅']
const owners = ['用户', '用户', '第一轮', '第一轮', '工具', '工具', '第二轮', '第二轮', '第二轮', '填充']
const nll = [1, 3, 4, 5, 2, 1, 3, 0]
const mode = ref(0)
// Absolute position in the padded sequence. Only real response tokens are selectable.
const target = ref(5)
const mask = computed(() => [
  Number(mode.value !== 2), Number(mode.value !== 2),
  Number(mode.value === 1), Number(mode.value === 1), 1, 1, 1, 0
])
const total = computed(() => mask.value.reduce((sum, m, i) => sum + m * nll[i], 0))
const count = computed(() => mask.value.reduce((sum, m) => sum + m, 0))
const shares = computed(() => [
  { who: '第一轮', n: mask.value[0] + mask.value[1] },
  { who: '工具', n: mask.value[2] + mask.value[3] },
  { who: '第二轮', n: mask.value[4] + mask.value[5] + mask.value[6] },
])
const notes = [
  '工具提供上下文。两轮生成都参与平均。',
  '分母多了两格。模型还得学着猜出工具的返回值。',
  '平均值恰好没变，但查询动作已经没有直接监督。'
]
const hint = computed(() => {
  const i = target.value
  if (i === 5) return '这是工具返回的数量。它所在的第 5 行还要预测下一格「剩」。'
  if (i === 7) return '这是助手复述的数字。预测它时，前文已经有工具返回的「7」。'
  if (i === 6) return '工具的最后一格预测了模型的第一格。用目标格的掩码决定是否计入。'
  if (i === 2) return '第一个动作由最后一个提示词位置预测。切 logits 时别漏掉这一行。'
  if (i === 3) return '站号由模型生成。这里只用「站」代替整个参数，方便看清位置。'
  if (i === 4) return '模型发起了查询，工具负责返回数量。两段在这里交接。'
  return '真实回答到这里结束。右边的填充不参与损失。'
})
</script>

<template>
  <section class="rollout" aria-label="多轮工具调用的掩码和预测位置">
    <div class="modes" role="group" aria-label="选择参与损失的范围">
      <button v-for="(name,i) in modes" :key="name" type="button"
        :aria-pressed="mode === i" @click="mode = i">{{ name }}</button>
    </div>
    <div class="guide">点选一个目标，第一列从位置 2 开始。</div>
    <div class="sequence">
      <div class="source model" style="grid-column:span 2">第一轮</div>
      <div class="source" style="grid-column:span 2">工具</div>
      <div class="source model" style="grid-column:span 3">第二轮</div>
      <div class="source">补</div>
      <button v-for="(token,i) in tokens.slice(2)" :key="i" type="button"
        :class="{active: mask[i] === 1}" :aria-pressed="target === i + 2"
        :disabled="i === 7" @click="target = i + 2"
        :aria-label="owners[i+2] + '，位置 ' + (i+2) + '，' + token + '，掩码 ' + mask[i]">
        <span class="index">{{ i+2 }}</span>
        <span class="token">{{ token }}</span>
        <span class="bit">{{ mask[i] }}</span>
      </button>
    </div>
    <div class="guide key">每格由上到下依次为位置、目标、损失掩码。</div>
    <div aria-live="polite">
      <div class="selection">
        <div>第 {{ target-1 }} 行「{{ tokens[target-1] }}」<span class="arrow">→</span>{{ owners[target] }}「{{ tokens[target] }}」</div>
        <span class="contribution">{{ mask[target-2] ? '计入 ' + nll[target-2] : '不计入' }}</span>
      </div>
      <div class="explainer">{{ hint }}</div>
      <div class="sum">
        <span>平均负对数概率</span>
        <span>{{ total }} ÷ {{ count }} = <b>{{ (total/count).toFixed(2) }}</b></span>
      </div>
      <div class="share" aria-label="各段分到的总权重">
        <div v-for="s in shares" :key="s.who">
          {{ s.who }} {{ s.n }}/{{ count }}
          <div class="scale"><div :style="{ width: (s.n / count * 100) + '%' }"></div></div>
        </div>
      </div>
      <div class="explainer">{{ notes[mode] }}</div>
    </div>
  </section>
</template>

<style scoped>
.rollout {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --dim: var(--read-faint, var(--vp-c-text-2));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --line: color-mix(in srgb, var(--ink) 17%, transparent);
  border-radius: 18px; margin: 28px 0; padding: clamp(12px,3vw,24px);
  background: color-mix(in srgb, var(--accent) 4%, transparent);
  color: var(--ink); border: 1px solid var(--line); font: 14px/1.55 system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
  container-type: inline-size;
}
.rollout button { font: inherit; cursor: pointer; color: inherit; border: 1px solid transparent }
.rollout button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.modes { display: flex; gap: 6px; flex-wrap: wrap }
.modes button { padding: 8px 12px; border-radius: 24px; border-color: var(--line) }
.modes button[aria-pressed=true] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent) }
.guide, .explainer { color: var(--dim); font-size: 13px }
.guide { margin: 18px 0 10px }
.key { margin: 8px 0 18px; font-size: 12px }
.sequence { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 8px 4px; text-align: center }
.source { font-size: 12px; color: var(--dim); border-bottom: 2px solid var(--line); padding-bottom: 4px }
.model { border-color: var(--accent) }
.sequence button { border-radius: 8px; padding: 6px 0; background: color-mix(in srgb, var(--ink) 5%, transparent) }
.sequence button.active { background: color-mix(in srgb, var(--accent) 13%, transparent) }
.sequence button[aria-pressed=true] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent) }
.sequence button:disabled { opacity: .58; cursor: default }
.sequence button span { display: block }
.index,.bit { color: var(--dim); font: 12px/1.5 ui-monospace,monospace }
.active .bit, .contribution, .sum b { color: var(--accent); font-weight: 650 }
.token { font-size: 18px; margin: 3px 0; font-weight: 600 }
.selection, .sum { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 5px; margin-bottom: 6px }
.arrow { margin: 0 12px; color: var(--accent) }
.sum { border-top: 1px solid var(--line); padding-top: 12px; margin-top: 18px }
.sum b { font-size: 1.35em }
.share { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; margin: 14px 0; font-size: 12px }
.scale { border-radius: 4px; overflow: hidden; margin-top: 4px; background: var(--line) }
.scale > div { height: 7px; background: var(--accent) }
@container (max-width: 400px) {
  .modes { gap: 4px }
  .modes button { padding: 8px 6px; font-size: 12px }
  .selection,.sum { font-size: 13px }
  .arrow { margin: 0 6px }
  .sequence { column-gap: 3px }
}
</style>
