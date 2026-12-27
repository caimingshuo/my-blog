<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const countA = ref(3)
const decay = ref(0.1)
const skip = ref(false)
const coord = ref(0)
const w = computed(() => coord.value ? -1 : 1)
const previous = computed(() => coord.value ? 0 : (countA.value - 2) / 6)
const signed = (x: number) => (x > 0 ? '+' : '') + x.toFixed(5)
function preset(n: number) {
  countA.value = n
  decay.value = 0.1
  coord.value = 0
  skip.value = false
}

// Both optimizers have seen one batch with zero learning rate and zero regularization.
function adaptive(g: number) {
  if (skip.value) return 0
  const last = previous.value
  const m = (last / 4 + g / 2) / 0.75
  const v = (last * last / 4 + g * g / 2) / 0.75
  return -0.1 * m / (Math.sqrt(v) + 1e-8)
}
const momentum = computed(() => adaptive(0))
const shrink = computed(() => skip.value ? 0 : -0.1 * decay.value * w.value)
const adamW = computed(() => momentum.value + shrink.value)
const adam = computed(() => adaptive(decay.value * w.value))
const bars = computed(() => [
  { name: '历史动量', delta: momentum.value, color: 'var(--sky)' },
  { name: '单独衰减', delta: shrink.value, color: 'var(--sand)' },
  { name: 'AdamW 合计', delta: adamW.value, color: 'var(--mint)' },
  { name: 'Adam 加 L2', delta: adam.value, color: 'var(--mint)' }
])
const barStyle = (delta: number, color: string) => ({
  background: color,
  left: 50 + 400 * Math.min(0, delta) + '%',
  width: 400 * Math.abs(delta) + '%'
})
</script>

<template>
  <ArticleExperiment title="当「帆」的梯度抵消，谁还在推它？" hint="第一步只积累历史。第二步 A、B 各两次，学习率 0.1。条形从零线出发，向左减小，向右增大。">
    <div class="switches" role="group" aria-label="比较两种更新的方向">
      <button @click="preset(1)">让两种更新反向</button>
      <button @click="preset(3)">恢复初始</button>
    </div>
    <div class="switches" role="group" aria-label="第一批样本配比">
      <small>上批</small>
      <button v-for="n in [3, 2, 1]" :key="n" :aria-pressed="countA === n" @click="countA = n">{{ n }} A ＋ {{ 4 - n }} B</button>
    </div>
    <div class="switches" role="group" aria-label="本批反向传播后留下的梯度">
      <small>本批</small>
      <button :aria-pressed="!skip" @click="skip = false">「帆」行全零</button>
      <button :aria-pressed="skip" @click="skip = true">整表 grad = None</button>
    </div>
    <label class="slider">衰减系数 λ<input type="range" min="0" max="0.5" step="0.01" v-model.number="decay"><b>{{ decay.toFixed(2) }}</b></label>
    <div class="switches" role="group" aria-label="观察帆的哪个坐标">
      <button v-for="i in [0, 1]" :key="i" :aria-pressed="coord === i" @click="coord = i">第{{ i ? '二' : '一' }}维</button>
      <small>初值 {{ w }}，上批梯度 {{ previous === 0 ? '0' : previous > 0 ? '1/6' : '−1/6' }}</small>
    </div>
    <div class="chart">
      <div v-for="bar in bars" :key="bar.name" class="bar-row">
        <span>{{ bar.name }}</span>
        <div class="rail"><span :style="barStyle(bar.delta, bar.color)"/></div>
        <span>{{ signed(bar.delta) }}</span>
      </div>
    </div>
    <template #reading>
      <template v-if="skip">优化器跳过整张表，步数停在 1。两者都保留初值 <b>{{ w }}</b>，历史也没有衰减。</template>
      <template v-else>
        走完第 2 步，AdamW 得到 <b>{{ (w + adamW).toFixed(5) }}</b>，Adam 加 L2 得到 <b>{{ (w + adam).toFixed(5) }}</b>。
        {{ adamW * adam < 0 ? '同一行零梯度，两种算法的更新方向相反。' : decay === 0 ? '关掉衰减，两条更新规则重合。' : momentum === 0 ? '这一维没有旧动量，变化全由正则化引起。' : momentum * shrink < 0 ? '在 AdamW 中，动量和衰减把这一维往相反方向推。' : '在 AdamW 中，动量和衰减把这一维往同一方向推。' }}
      </template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.chart{display:grid;gap:8px;font-size:13px}
.bar-row{display:grid;grid-template-columns:6.8em minmax(0,1fr) minmax(5.6em,max-content);gap:7px;align-items:center}
.bar-row:nth-child(3){border-top:1px solid var(--edge);padding-top:9px}
.bar-row:nth-child(n+3){font-weight:650}
.bar-row>span:last-child{text-align:right;white-space:nowrap}
.rail{position:relative;background:var(--wash);height:20px;border-radius:4px}
.rail::after{content:'';position:absolute;left:50%;top:-2px;bottom:-2px;border-left:1px solid var(--ink)}
.rail span{position:absolute;height:100%;border-radius:3px}
@media(max-width:420px){.chart{font-size:12px}.bar-row{gap:4px}}
</style>
