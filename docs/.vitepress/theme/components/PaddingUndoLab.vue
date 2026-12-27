<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

const trim = ref(0)
const height = computed(() => 240-trim.value)
const top = computed(() => 43*260/height.value)
const bottom = computed(() => 63*260/height.value)
const overlap = computed(() => Math.max(0,bottom.value-86))
const iou = computed(() => overlap.value/(40+bottom.value-top.value-overlap.value))
</script>

<template>
  <ArticleExperiment title="邮票向上偏了多少？" hint="从补边后的方图底部裁去若干行，然后恢复成 480 × 260。橙色为目标，实线框为还原结果。">
    <label class="slider">裁去底部<input type="range" min="0" max="110" step="1" v-model.number="trim"><b>{{trim}} 行</b></label>
    <div class="switches">
      <button v-for="n in [0,55,110]" :key="n" :aria-pressed="trim===n" @click="trim=n">{{n===0?'直接拉伸':n===55?'裁一半':'去掉全部补边'}}</button>
    </div>
    <div class="views">
      <div>
        <small>保留 240 × {{height}}</small>
        <svg viewBox="-4 -4 248 248" role="img" aria-label="保留下来的缩小图像及补边">
          <rect width="240" height="130" fill="var(--wash)"/>
          <rect y="130" width="240" :height="height-130" fill="var(--edge)"/>
          <rect x="110" y="43" width="16" height="20" fill="var(--sand)"/>
          <path :d="'M0 '+height+'H240'" stroke="currentColor" stroke-width="4" stroke-dasharray="9 6"/>
        </svg>
      </div>
      <div>
        <small>还原到 480 × 260</small>
        <svg viewBox="-4 -4 488 268" role="img" :aria-label="'还原后与目标相交的高度为 '+overlap.toFixed(2)">
          <rect width="480" height="260" fill="var(--wash)"/>
          <rect x="220" y="86" width="32" height="40" fill="var(--sand)"/>
          <rect x="220" :y="top" width="32" :height="bottom-top" fill="none" stroke="currentColor" stroke-width="4"/>
          <path v-if="trim!==110" :d="'M260 '+top+'h46 M260 86h46 M300 '+top+'V86'" stroke="currentColor" fill="none" stroke-width="2"/>
        </svg>
      </div>
    </div>
    <template #reading>
      恢复后纵坐标为 [{{top.toFixed(1)}}, {{bottom.toFixed(1)}})，上边缘偏移 <b>{{(86-top).toFixed(1)}} px</b>。按连续矩形计算，IoU 为 <b>{{iou.toFixed(3)}}</b>。
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.views{display:grid;grid-template-columns:1fr 1.9fr;gap:10px;text-align:center}
.views>div{display:grid;grid-template-rows:1fr auto;align-items:end;gap:5px}
.views svg{width:100%;border:1px solid var(--edge);border-radius:5px}
.views>div:first-child svg{background:var(--hatch)}
</style>
