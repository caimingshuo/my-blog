<script setup lang="ts">
import { computed, ref } from 'vue'

// Greedy outputs from the four controlled verification cases. The prompt
// lengths align the next complete block with the same exclusive end, 48.
const cases = [
  { prompt: 46, confirmed: [100] },
  { prompt: 45, confirmed: [80, 111] },
  { prompt: 44, confirmed: [80, 81, 122] },
  { prompt: 43, confirmed: [80, 81, 82, 133] },
]
const accepted = ref(2)
const fromTracker = ref(false)
const sample = computed(() => cases[accepted.value])
const drafts = [80, 81, 82]
const blockStart = 32
const blockEnd = 48
const trace = computed(() => {
  const { prompt, confirmed } = sample.value
  const prior = [...Array.from({ length: prompt }, (_, i) => i), 79]
  const known = prior.concat(confirmed)
  const computedCount = prompt + 1 + accepted.value
  const begin = fromTracker.value ? prior.length : computedCount
  const target = Math.min(computedCount + 4, known.length)
  const append = known.slice(begin, target)
  const payload = prior.concat(append).slice(blockStart, blockEnd)
  const event = blockStart + payload.length < blockEnd ? [] : payload
  const slots = known.slice(blockStart, blockEnd).map((id, i) => {
    const pos = blockStart + i
    const state = pos < prior.length ? 'kept' : pos < begin ? 'miss' : 'add'
    return { pos, id, state }
  })
  return { computedCount, begin, known, prior, target, append, payload, event, slots,
    omitted: known.slice(prior.length, begin) }
})
</script>

<template>
  <section class="kv-lab" aria-label="交互实验，回放一次 KV 缓存事件">
    <div class="kv-title"><span>第 3 块 · 位置 32–47</span>
      <button class="kv-reset" type="button" @click="accepted = 2; fromTracker = false">重置</button>
    </div>
    <div class="kv-choice" role="group" aria-label="接受的草稿数量">
      <span>接受几个草稿？</span>
      <div class="kv-opts">
        <button v-for="n in [0, 1, 2, 3]" :key="n" type="button"
          :aria-pressed="accepted === n" @click="accepted = n">{{ n }}</button>
      </div>
    </div>
    <div class="kv-tape">
      <span>提示 {{ sample.prompt }} 个</span><span class="kv-past">79</span>
      <span v-for="(d, i) in drafts" :key="d" :class="i < accepted ? 'kv-yes' : 'kv-no'">
        <span :class="{ rejected: i >= accepted }">{{ d }}</span>{{ i < accepted ? ' ✓' : ' ×' }}
      </span>
      <span>→</span><span class="kv-last">{{ sample.confirmed.at(-1) }}</span>
    </div>
    <div class="kv-explain">✓ 接受　× 丢弃　末尾数字是目标模型新给出的 ID</div>
    <div class="kv-stats">
      <div><span>已知 token</span><b>{{ trace.known.length }}</b></div>
      <div><span>有效 KV</span><b>{{ trace.computedCount }}</b></div>
      <div><span>此前记录</span><b>{{ trace.prior.length }}</b></div>
    </div>
    <div class="kv-method" role="group" aria-label="选择事件追加方式">
      <button type="button" :aria-pressed="!fromTracker" @click="fromTracker = false">从计算进度追加</button>
      <button type="button" :aria-pressed="fromTracker" @click="fromTracker = true">从记录长度追加</button>
    </div>
    <div class="kv-slice">ids[{{ trace.begin }}:{{ trace.target }}] → [{{ trace.append.join(', ') }}]</div>
    <div class="kv-grid" aria-label="每个原始位置的 ID 与记录情况">
      <div v-for="entry in trace.slots" :key="entry.pos" :class="['kv-slot', entry.state]"
        :aria-label="'位置 ' + entry.pos + '，ID ' + entry.id + (entry.state === 'miss' ? ' 被漏记' : entry.state === 'add' ? ' 新追加' : ' 已记录')">
        <span>{{ entry.pos }}</span><b>{{ entry.id }}</b>
      </div>
    </div>
    <div class="kv-key">
      <span>上方是位置，下方是 ID</span>
      <span class="kv-yes">＋ 本轮追加</span>
      <span class="kv-no"><s>漏记</s></span>
    </div>
    <div class="kv-answer" aria-live="polite" aria-atomic="true">
      <div><span>元数据 {{ trace.payload.length }} / 16</span><b>事件返回 {{ trace.event.length }} 个 ID</b></div>
      <span v-if="trace.omitted.length">漏掉了 {{ trace.omitted.join('、') }}。只拿到了 {{ trace.payload.length }} 项，无法覆盖整个区间 [32, 48)，查询得到 []。</span>
      <span v-else-if="accepted === 0">没有接受草稿，两个起点恰好都是 47。改成接受 1 个，看看两个起点还相同吗？</span>
      <span v-else>从第一个还没记下的位置 {{ trace.begin }} 补齐。现在可以按顺序取出整个区间 [32, 48)。</span>
    </div>
  </section>
</template>

<style scoped>
.kv-lab {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --dim: var(--read-faint, var(--vp-c-text-2));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --line: color-mix(in srgb, var(--ink) 16%, transparent);
  --quiet: color-mix(in srgb, var(--ink) 6%, transparent);
  --ok: color-mix(in srgb, #12ab89 60%, var(--ink));
  --loss: color-mix(in srgb, #ff634a 63%, var(--ink));
  color: var(--ink); margin: 30px 0; padding: clamp(14px,3vw,26px);
  border: 1px solid var(--line); border-radius: 20px;
  background: linear-gradient(150deg,color-mix(in srgb,var(--accent) 7%,transparent), transparent 65%),var(--read-surface);
  font: 14px/1.6 system-ui, 'PingFang SC', sans-serif; font-variant-numeric: tabular-nums;
  container-type:inline-size;
}
.kv-title,.kv-choice,.kv-answer>div,.kv-key,.kv-tape {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.kv-title {font-size:17px;font-weight:700;letter-spacing:.01em;padding-bottom:12px;margin-bottom:16px;border-bottom:1px solid var(--line)}
.kv-lab button {font:inherit;color:inherit;cursor:pointer;min-height:40px;padding:5px 12px;border-radius:10px;border:1px solid var(--line);background:transparent}
.kv-lab button:hover {background:var(--quiet)}
.kv-lab button:focus-visible {outline:2px solid var(--accent);outline-offset:3px}
.kv-lab button[aria-pressed=true] {color:var(--accent);font-weight:700;border-color:var(--accent);background:color-mix(in srgb,var(--accent) 13%,transparent)}
.kv-lab .kv-reset {font-size:13px;color:var(--dim);font-weight:500;min-height:34px;border-radius:30px}
.kv-choice {font-weight:600}
.kv-opts,.kv-method,.kv-stats,.kv-grid {display:grid;gap:6px}
.kv-opts {grid-template-columns:repeat(4,minmax(42px,1fr))}
.kv-tape {justify-content:flex-start;margin:16px 0 5px;gap:6px;font-weight:600}
.kv-tape>span:not(:first-child,:nth-last-child(2)) {padding:2px 9px;background:var(--quiet);border-radius:7px}
.kv-yes {color:var(--ok)}
.kv-no {color:var(--loss)}
.rejected,.kv-no s,.miss b {text-decoration:line-through;text-decoration-thickness:1.7px}
.kv-last {color:var(--accent)}
.kv-explain,.kv-key,.kv-stats span {font-size:12px;color:var(--dim)}
.kv-stats {grid-template-columns:repeat(3,1fr);padding:14px 0;margin:16px 0;border-block:1px solid var(--line)}
.kv-stats>div {text-align:center}
.kv-stats>div+div {border-left:1px solid var(--line)}
.kv-stats b {display:block;font-size:25px;line-height:1.28}
.kv-method {grid-template-columns:repeat(2,1fr)}
.kv-slice {margin:14px 0 18px;text-align:center;font:500 14px/1.5 ui-monospace,monospace;color:var(--accent)}
.kv-grid {grid-template-columns:repeat(16,1fr);gap:4px}
.kv-slot {min-width:0;text-align:center}
.kv-slot span {display:block;font-size:11px;color:var(--dim)}
.kv-slot b {display:block;background:var(--quiet);padding:8px 0;border-radius:6px;margin-top:4px;font-size:13px}
.kv-slot.add b {background:color-mix(in srgb,var(--ok) 16%,transparent);color:var(--ok);box-shadow:inset 0 0 0 1px var(--ok)}
.kv-slot.miss b {background:color-mix(in srgb,var(--loss) 14%,transparent);color:var(--loss);box-shadow:inset 0 0 0 1px var(--loss)}
.kv-key {margin:10px 0 18px;justify-content:flex-start;gap:6px 16px}
.kv-answer {border-top:1px solid var(--line);padding-top:14px}
.kv-answer>div {margin-bottom:6px}
.kv-answer>span {font-size:13px;color:var(--dim)}
@container (max-width: 555px) {
  .kv-grid {grid-template-columns:repeat(8,1fr);row-gap:9px}
  .kv-method button {font-size:13px;padding-inline:3px}
}
@container (max-width: 360px) {
  .kv-opts {width:100%}
  .kv-tape {font-size:12px;gap:4px}
  .kv-tape>span:not(:first-child,:nth-last-child(2)) {padding:3px 5px}
  .kv-slice {font-size:12px}
  .kv-title {font-size:15px}
  .kv-key {gap:5px 8px}
  .kv-key>span:first-child {width:100%}
}
@container (max-width: 264px) {
  .kv-tape>span:first-child {flex-basis:100%}
  .kv-answer>div {flex-direction:column;align-items:flex-start}
  .kv-lab .kv-method button {font-size:12px}
}
</style>
