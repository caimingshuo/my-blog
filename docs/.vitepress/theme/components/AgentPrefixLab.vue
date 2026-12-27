<script setup lang="ts">
import { computed, ref } from 'vue'

const scenarios = ['只追加追问', '改系统时间', '改工具表', '按需发现']
const mode = ref(2)
const checkpoint = ref(true)
const shown = (n: number) => n.toLocaleString('en-US')
const base = [
  { id: 'A', size: 5120 },
  { id: 'B', size: 1024 },
  { id: 'C', size: 3072 }
]

const result = computed(() => {
  const changeTools = mode.value === 2
  const changeTime = mode.value === 1
  const deferred = mode.value === 3
  const read = changeTools ? 0 : changeTime ? (checkpoint.value ? 5120 : 0) : 9216
  const write = 9216 + (changeTools ? 512 : 0) - read
  const uncached = 256 + (deferred ? 512 : 0)
  const blocks = [
    { id: changeTools ? 'A′' : 'A', size: 5120 + (changeTools ? 512 : 0) },
    { id: changeTime ? 'B′' : 'B', size: 1024 },
    base[2],
    { id: 'D', size: 256 },
    ...(deferred ? [{ id: 'E', size: 512 }] : [])
  ]
  const note = [
    '旧对话末尾的记录仍然匹配。新回答和追问 D 留在断点外。',
    checkpoint.value
      ? 'B 开头的时间变了。还能读 A，后面的 B′ 和 C 需要一起写回。'
      : 'A 和上次一样，但上次没单独存它。能查到的长前缀又在 B 处变了。',
    '把一个新工具直接加进 A，变成了 A′。两轮对话的旧消息依旧相同，却已无法沿用旧前缀。',
    '在 D 后面发现工具，新增的搜索与展开内容记作 E。工具表 A 保持原样，旧对话仍然可用。这里未计入服务端为工具结果自动添加的断点。'
  ][mode.value]
  return { read, write, uncached, total: read + write + uncached, blocks, note }
})
</script>

<template>
  <section class="prefix" aria-label="模拟两轮对话里的缓存命中情况">
    <div class="label">第二轮改哪里？</div>
    <div class="cases" role="group" aria-label="请求变化">
      <button v-for="(name, i) in scenarios" :key="name" type="button"
        :aria-pressed="i === mode" @click="mode = i">{{ name }}</button>
    </div>
    <label class="toggle">
      <input type="checkbox" v-model="checkpoint" />
      第一轮也在工具末尾写入
    </label>
    <div class="caption"><b>第一轮 · 写入位置</b><span>9,216 tokens</span></div>
    <div class="track" aria-label="A 工具、B 系统提示、C 历史对话">
      <div v-for="(item, i) of base" :key="item.id" class="block old" :style="{ flexGrow: item.size }">
        {{ item.id }}<span v-if="i !== 1" class="size">{{ shown(item.size) }}</span>
        <span v-if="i === 2 || (i === 0 && checkpoint)" class="mark" aria-label="写入断点"></span>
      </div>
    </div>
    <div class="caption"><b>第二轮 · 前缀匹配</b><span>{{ shown(result.total) }} tokens</span></div>
    <div class="track">
      <div v-for="(item, i) of result.blocks" :key="item.id" class="block"
        :class="i >= 3 ? 'fresh' : (result.read >= 9216 || (result.read && i === 0)) ? 'hit' : 'write'"
        :style="{ flexGrow: item.size }" :title="item.id + ' · ' + shown(item.size)">
        {{ item.id }}<span v-if="i === 0 || i === 2" class="size">{{ shown(item.size) }}</span>
      </div>
    </div>
    <div class="balance" aria-live="polite">
      <span>旧前缀保留 <b>{{ (100 * result.read / 9216).toFixed(1) }}%</b></span>
      <span>当前输入中读取 <b>{{ (100 * result.read / result.total).toFixed(1) }}%</b></span>
    </div>
    <div class="key">A 工具 · B 系统 · C 旧消息 · D 新消息<span v-if="mode === 3"> · E 搜索结果</span></div>
    <div aria-live="polite">
      <div class="summary">
        <div class="hit">读缓存<b>{{ shown(result.read) }}</b></div>
        <div class="write">写缓存<b>{{ shown(result.write) }}</b></div>
        <div class="fresh">{{ mode === 3 ? '原断点外' : '普通输入' }}<b>{{ shown(result.uncached) }}</b></div>
      </div>
      <div class="note">{{ result.note }}</div>
    </div>
    <div class="key">色块按 token 数近似分配，小块保留标签宽度。竖线为第一轮写入点。算例使用固定分段，不调用真实 API。</div>
  </section>
</template>

<style scoped>
.prefix {
  --ink: var(--read-ink, var(--vp-c-text-1));
  --accent: var(--read-accent, var(--vp-c-brand-1));
  --muted: var(--read-faint, var(--vp-c-text-2));
  --hair: color-mix(in srgb, var(--ink) 15%, transparent);
  margin: 28px 0; padding: clamp(12px, 3vw, 22px);
  color: var(--ink); background: color-mix(in srgb, var(--accent) 5%, transparent);
  border: 1px solid var(--hair); border-radius: 18px;
  font: 14px/1.55 system-ui, sans-serif; font-variant-numeric: tabular-nums;
}
.label { font-weight: 650; margin-bottom: 8px }
.cases, .summary { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 6px }
.cases button {
  font: inherit; color: inherit; border: 1px solid var(--hair); cursor: pointer;
  padding: 8px 2px; border-radius: 10px; background: transparent;
}
.cases button[aria-pressed=true] {
  color: var(--ink); background: color-mix(in srgb, var(--accent) 16%, transparent);
  border-color: var(--accent); font-weight: 650;
}
.cases button:focus-visible, .toggle input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.toggle { display: flex; align-items: center; gap: 7px; padding: 12px 0 2px; cursor: pointer }
.toggle input { width: 16px; height: 16px; flex: none; appearance: auto; accent-color: var(--accent); cursor: pointer }
.caption { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 18px 0 10px }
.balance { display:flex; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-top:12px; color:var(--muted) }
.balance b { color:var(--ink) }
.caption span, .key { font-size: .93em; color: var(--muted) }
.track { display: flex; align-items: stretch; gap: 3px }
.old { --tone: var(--accent) }
.hit { --tone: color-mix(in srgb, #4bceb6 76%, var(--ink)) }
.write { --tone: color-mix(in srgb, #efa957 76%, var(--ink)) }
.fresh { --tone: var(--muted) }
.block {
  flex-basis: 0; min-width: 1.55em; height: 46px; position: relative;
  display: flex; align-items: center; justify-content: center; gap: 6px;
  background: color-mix(in srgb, var(--tone) 19%, transparent);
  border-radius: 5px; font-weight: 650;
}
.size { font-size: .85em; font-weight: 400 }
.mark { position: absolute; right: 0; top: -4px; bottom: -4px; border-right: 2px solid var(--accent) }
.mark::before { content: ''; position: absolute; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); left: -2px; top: -2px }
.key { margin-top: 9px }
.summary { grid-template-columns: repeat(3,minmax(0,1fr)); margin: 18px 0 12px; gap: 10px }
.summary > div { border-top: 2px solid var(--tone); padding-top: 7px; font-size: .93em; color: var(--muted) }
.summary b { display: block; color: var(--ink); font-weight: 650; font-size: 1.48em }
.note { min-height: 3.1em }
@media (max-width: 560px) {
  .prefix { font-size: 12px }
  .cases { grid-template-columns: 1fr 1fr }
  .block { flex-direction: column; gap: 0 }
  .summary { gap: 6px }
}
</style>
