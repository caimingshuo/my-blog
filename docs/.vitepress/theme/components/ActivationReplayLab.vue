<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

type Phase = '正向' | '重算' | '反向'
type Frame = { phase: Phase, text: string, slots: number[], count: number }
const plans = [{ length: 1, label: '全留' }, { length: 3, label: '每三层一段' }, { length: 6, label: '六层一段' }]
const length = ref(3)
const step = ref(6)
const frames = computed(() => {
  const slots = Array<number>(6).fill(0)
  const history: Frame[] = []
  function log(phase: Phase, text: string) {
    history.push({ phase, text, slots: slots.slice(), count: slots.filter(Boolean).length })
  }
  for (let i = 0; i < 6; i++) {
    const keep = i % length.value === 0
    if (keep) slots[i] = 1
    log('正向', '算完第 ' + (i + 1) + ' 层，' + (keep ? '留下' : '用完释放') + ' H' + i)
  }
  for (let start = 6 - length.value; start >= 0; start -= length.value) {
    for (let i = start + 1; i < start + length.value; i++) {
      slots[i] = 2
      log('重算', '再跑第 ' + i + ' 层，补回 H' + i)
    }
    for (let i = start + length.value - 1; i >= start; i--) {
      slots[i] = 0
      log('反向', '第 ' + (i + 1) + ' 层传回梯度，释放 H' + i)
    }
  }
  return history
})
const frame = computed(() => frames.value[step.value - 1])
const peak = computed(() => Math.max(...frames.value.map(s => s.count)))
const runs = [
  { label: '保留随机状态', mask: 2 },
  { label: '不保留', mask: 0 }
]
const mode = ref(0)
const slope = computed(() => (1 / (1 + Math.exp(-0.5)) - 1) * runs[mode.value].mask / 10)
</script>

<template>
  <ArticleExperiment title="六层模型，反向传播时还剩哪几份输入？" hint="每格是一整层的输入，包含完整上下文。只数留给反向传播的张量。每一步显示该操作完成后的状态。">
    <div class="switches" role="group" aria-label="激活保存策略">
      <button v-for="plan in plans" :key="plan.length" type="button" :aria-pressed="length === plan.length"
        @click="length = plan.length; step = 6">{{ plan.label }}</button>
    </div>
    <div class="split"><span>正向结束 <b>{{ frames[5].count }} 份</b></span><span>最多 <b>{{ peak }} 份</b></span><span>多跑 <b>{{ frames.length - 12 }} 层</b></span></div>
    <div class="timeline">
      <div class="bars" aria-hidden="true">
        <div v-for="(s, i) in frames" :key="i" :class="{ here: i + 1 === step }">
          <i :class="s.phase" :style="{ height: 100 * s.count / 6 + '%' }"></i>
        </div>
      </div>
      <div class="split"><small>柱高表示留存份数</small><div class="key"><small v-for="p in ['正向','重算','反向']" :key="p"><i :class="p"></i>{{ p }}</small></div></div>
      <label class="slider">第几步
        <input type="range" min="1" :max="frames.length" v-model.number="step" :aria-valuetext="frame.phase + '，' + frame.text">
        <b>{{ step }} / {{ frames.length }}</b>
      </label>
      <div class="switches" role="group" aria-label="查看前后步骤">
        <button type="button" :disabled="step <= 1" @click="step--">上一步</button>
        <button type="button" :disabled="step === 6" @click="step = 6">正向结束</button>
        <button type="button" :disabled="step >= frames.length" @click="step++">下一步</button>
      </div>
    </div>
    <div class="slots" aria-hidden="true">
      <span v-for="(slot, i) in frame.slots" :key="i" :class="{ kept:slot === 1, replay:slot === 2 }">H{{ i }}</span>
    </div>
    <div aria-live="polite">
      <b>{{ frame.phase }}</b> · {{ frame.text }}。还留 {{ frame.count }} 份。
      <div><small>绿色从正向留到现在，橙色由重算补回。</small></div>
    </div>
    <div class="dropout">
      <strong>单独重算工具「7」上的 dropout</strong>
      <small>下面是独立的 CPU 实验，种子为 4。上方分段方式不参与计算。</small>
      <div class="switches" role="group" aria-label="重算是否保留随机状态">
        <button v-for="(run, i) in runs" :key="run.label" type="button" :aria-pressed="mode === i" @click="mode = i">{{ run.label }}</button>
      </div>
      <div class="trace">
        <span>正向乘 <b>2</b></span><span>重算乘 <b>{{ runs[mode].mask }}</b></span>
      </div>
    </div>
    <template #reading>
      模型「7」这一项对平均损失的贡献为 0.09482。传回工具 V₅ 的梯度为 <b>{{ slope.toFixed(5) }}</b>。
      {{ mode ? '重算把同一个输入丢掉了，梯度没能传回来。' : '两遍使用相同的掩码，梯度和不开检查点时一致。' }}
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.timeline,.dropout {display:grid;gap:9px}
.bars {display:flex;height:91px;gap:4px;border-bottom:1px solid var(--edge);background:repeating-linear-gradient(to top,transparent 0,transparent calc(100% / 6 - 1px),var(--edge) calc(100% / 6))}
.bars div {flex:1;display:flex;align-items:end}
.bars i {display:block;width:100%;border-radius:3px 3px 0 0}
.here {outline:2px solid var(--signal);outline-offset:1px;background:var(--wash);border-radius:3px}
.正向,.slots .kept {background:var(--mint)}
.重算,.slots .replay {background:var(--sand)}
.反向 {background:var(--sky)}
.key {display:flex;gap:9px}
.key i {display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px}
button:disabled {opacity:.5;cursor:default}
.slots,.trace {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px}
.slots span,.trace span {text-align:center;border-radius:7px;padding:7px 0;border:1px solid var(--edge)}
.slots span {color:var(--faint)}
.slots .replay,.slots .kept {color:var(--dark);font-weight:650}
.dropout {border-top:1px solid var(--edge);padding-top:12px}
.trace {grid-template-columns:1fr 1fr}
.trace span {background:var(--wash)}
</style>
