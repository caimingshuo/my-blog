<script setup lang="ts">
import { computed, ref } from 'vue'

// Real cl100k_base IDs, precomputed with tiktoken 0.12.0.
// The tokenizer itself is not downloaded in the reader's browser.
const ids: Record<string, number> = {
  '1': 16, '2': 17, '3': 18, '4': 19, '12': 717, '34': 1958, '123': 4513, '234': 11727
}
const pieces = [['1', '234'], ['12', '34'], ['123', '4'], ['1', '2', '3', '4']]
const standard = pieces[2]
const option = ref(1)
const sample = computed(() => pieces[option.value])
const digitsAsBytes = ref(false)
function display(digit: string) {
  return digitsAsBytes.value ? digit.charCodeAt(0).toString(16) : digit
}
const rows = computed(() => [sample.value, standard])
const sameLength = computed(() => sample.value.length === standard.length)
const mismatch = computed(() => sample.value.findIndex((piece, i) => piece !== standard[i]))
const explanation = computed(() => {
  if (mismatch.value === -1) return '这次两条路径完全重合。文本、长度、每一步选中的 ID 都一致。'
  if (!sameLength.value) return '四次采样被压成两步，后面的右花括号也往前移了两格。'
  return '第一步从 ' + ids[sample.value[0]] + ' 变成 4513。两次采样的总步数没变，两个位置的 ID 都换了。'
})
</script>

<template>
  <section class="roundtrip" aria-label="1234 的四种分词路径">
    <div class="control-label">选择模型采样时的边界</div>
    <div role="group" aria-label="数字切分" class="controls">
      <button v-for="(tokens, i) in pieces" :key="i" type="button"
        :aria-pressed="option === i" @click="option = i">{{ tokens.join(' | ') }}</button>
    </div>
    <label class="byte-mode">
      <input v-model="digitsAsBytes" type="checkbox" />
      显示每个数字的 UTF-8 字节（十六进制）
    </label>
    <div v-for="(row, i) in rows" :key="i" class="track">
      <div class="legend">
        <span>{{ i ? '整段文字重新编码' : '保留采样 ID' }}</span>
        <span>{{ row.length }} 步</span>
      </div>
      <div class="blocks" :class="{ canonical: i }">
        <div v-for="p in row" :key="p" class="segment" :style="{ gridColumn: 'span ' + p.length }">
          <span class="digits">
            <span v-for="digit in p" :key="digit">{{ display(digit) }}</span>
          </span>
          <span class="number">ID {{ ids[p] }}</span>
        </div>
      </div>
    </div>
    <div class="check" aria-live="polite">
      <div class="labels">
        <span>文字相同</span>
        <span>{{ sameLength ? '长度相同' : '长度不同' }}</span>
        <span class="result">{{ mismatch < 0 ? 'ID 相同' : 'ID 不同' }}</span>
      </div>
      {{ explanation }}
    </div>
  </section>
</template>

<style scoped>
.roundtrip {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --dim: var(--read-faint, var(--vp-c-text-2));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --line: color-mix(in srgb, var(--ink) 17%, transparent);
  background: color-mix(in srgb, var(--accent) 4%, transparent);
  border: 1px solid var(--line);
  color: var(--ink);
  font: 14px/1.55 system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
  border-radius: 18px;
  padding: clamp(12px, 3vw, 24px);
  margin: 26px 0;
  container-type: inline-size;
}
.controls { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px }
.controls button {
  flex: 1 1 auto; cursor: pointer; color: inherit; border: 1px solid var(--line);
  padding: 7px 9px; border-radius: 20px; font: 550 13px/1.65 ui-monospace, monospace;
  white-space: nowrap;
}
.controls button[aria-pressed=true] {
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  border-color: var(--accent);
}
.controls button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.byte-mode { display: flex; gap: 6px; align-items: center; margin-top: 14px; font-size: 12px; cursor: pointer }
.byte-mode input { flex: none; accent-color: var(--accent) }
.byte-mode input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.track { margin-top: 16px }
.legend { display: flex; justify-content: space-between; color: var(--dim); font-size: 13px; margin-bottom: 7px }
.blocks { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 4px; --tint: var(--accent) }
.canonical { --tint: var(--ink) }
.segment { background: color-mix(in srgb, var(--tint) 10%, transparent); border-radius: 9px; padding: 8px 0; text-align: center; border-top: 2px solid color-mix(in srgb, var(--tint) 62%, transparent) }
.digits { display: flex; font: 600 22px/1.45 ui-monospace, monospace }
.digits span { flex: 1 }
.number { font: 12px/1.4 ui-monospace, monospace; color: var(--dim) }
.check { margin-top: 20px; padding-top: 13px; border-top: 1px solid var(--line); color: var(--dim); font-size: 13px }
.labels { display: flex; gap: 16px; margin-bottom: 6px; color: var(--ink); flex-wrap: wrap }
.result { font-weight: 650; color: var(--accent) }
@container (max-width: 415px) {
  .controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)) }
  .controls button { font-size: 12px; padding: 8px 1px }
  .number { font-size: 11px }
  .labels { gap: 10px }
}
</style>
