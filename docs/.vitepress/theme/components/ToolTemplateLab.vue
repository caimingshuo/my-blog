<script setup lang="ts">
import { computed, ref } from 'vue'
import ArticleExperiment from './ArticleExperiment.vue'

// Generated with docs/public/examples/prefix_template_probe.py, no model on the client.
// Within each model, rows are ordered first by content, then by argument edit.
const series = [
  { name:'DeepSeek-V3', results:[
    { kept:false, lengths:[27,27], prefix:27, first:[null,null] },
    { kept:false, lengths:[27,27], prefix:27, first:[null,null] },
    { kept:false, lengths:[27,27], prefix:27, first:[null,null] },
    { kept:true, lengths:[44,44], prefix:25, first:[1002,5863] },
    { kept:true, lengths:[44,45], prefix:25, first:[1002,223] },
    { kept:true, lengths:[44,44], prefix:44, first:[null,null] },
    { kept:false, lengths:[30,30], prefix:30, first:[null,null] },
    { kept:false, lengths:[30,30], prefix:30, first:[null,null] },
    { kept:false, lengths:[30,30], prefix:30, first:[null,null] }
  ] },
  { name:'DeepSeek-V3-0324', results:[
    { kept:true, lengths:[46,46], prefix:25, first:[1002,5863] },
    { kept:true, lengths:[46,47], prefix:25, first:[1002,223] },
    { kept:true, lengths:[46,46], prefix:46, first:[null,null] },
    { kept:true, lengths:[46,46], prefix:25, first:[1002,5863] },
    { kept:true, lengths:[46,47], prefix:25, first:[1002,223] },
    { kept:true, lengths:[46,46], prefix:46, first:[null,null] },
    { kept:true, lengths:[49,49], prefix:28, first:[1002,5863] },
    { kept:true, lengths:[49,50], prefix:28, first:[1002,223] },
    { kept:true, lengths:[49,49], prefix:49, first:[null,null] }
  ] }
]
const content = ref(0)
const edit = ref(0)
const variants = ['空字符串','None','我来查。']
const choices = ['改为 71','只加空格','原样回放']
const modified = ['{"run_id":71}', '{"run_id": 17}', '{"run_id":17}']
const readings = computed(() => series.map(m => ({
  name:m.name, ...m.results[content.value*3+edit.value]
})))
</script>

<template>
  <ArticleExperiment title="参数改了，模型能看出来吗？" hint="横向每格是一个 token。每个版本内比较两份日志，固定工具返回和后面的答复。">
    <div>
      <small>助手的 content 字段</small>
      <div class="switches" role="group" aria-label="助手正文">
        <button v-for="(s,i) in variants" :key="s" :aria-pressed="content===i" @click="content=i">{{s}}</button>
      </div>
    </div>
    <div>
      <small>第二份请求里的 arguments 字符串</small>
      <div class="switches" role="group" aria-label="更改工具参数">
        <button v-for="(s,i) in choices" :key="s" :aria-pressed="edit===i" @click="edit=i">{{s}}</button>
      </div>
      <div class="diff"><span>{"run_id":17}</span><span>→</span><span>{{modified[edit]}}</span></div>
    </div>
    <div class="key"><span>共同前缀</span><span>首次差异</span><span>后续位置</span></div>
    <div v-for="r in readings" :key="r.name" class="panel">
      <div class="split"><strong>{{r.name}}</strong><small :class="{gone:!r.kept}">{{r.kept?'保留调用':'漏掉调用'}}</small></div>
      <div v-for="(len,j) in r.lengths" :key="j" class="strip">
        <span>{{j?'新':'原'}}</span>
        <div class="ticks" aria-hidden="true">
          <i v-for="n in len" :key="n" :class="{common:n<=r.prefix,first:n===r.prefix+1}"></i>
        </div>
        <span>{{len}}</span>
      </div>
      <div class="split">
        <span>共同 <b>{{r.prefix}}</b> 个</span>
        <small>{{r.first[0]===null?'两串 ID 完全一致':'第 '+(r.prefix+1)+' 个 ID　'+r.first[0]+' → '+r.first[1]}}</small>
      </div>
    </div>
    <template #reading>
      <template v-if="edit===0">
        {{readings[0].kept?'两个版本都留下了编号。两串 ID 等长也要逐个比较。':'旧模板没有写入工具调用，17 与 71 连同函数名一起消失了。0324 能区分两条记录。'}}
      </template>
      <template v-else-if="edit===1">
        参数解析后的值相同。{{readings[0].kept?'两份模板都保留了空格。':'0324 保留了空格，旧模板漏掉了整次调用。'}}前缀匹配会在空格处停止。
      </template>
      <template v-else>原样回放是对照组。{{readings[0].kept?'两次都保留了调用，且各自的 ID 完全一致。':'两次都漏写调用，同样能得到完全一致的 ID。'}}</template>
    </template>
  </ArticleExperiment>
</template>

<style scoped>
.switches{margin-top:5px}
.diff,.key,.strip{display:flex;align-items:center}
.diff{margin-top:10px;justify-content:space-around;gap:4px;font:clamp(11px,2.6vw,13px)/1.6 ui-monospace,monospace;white-space:pre}
.key{flex-wrap:wrap;gap:10px;font-size:12px}
.key span::before{content:'';display:inline-block;width:9px;height:9px;margin-right:5px;border-radius:2px;background:var(--edge)}
.key span:first-child::before,.ticks .common{background:var(--mint)}
.key span:nth-child(2)::before,.ticks .first,.panel .gone{background:var(--sand)}
.panel{display:grid;gap:7px;font-size:13px;border-top:1px solid var(--edge);padding-top:12px}
.panel .gone{color:var(--dark);padding:1px 6px;border-radius:5px}
.strip{gap:6px;font-size:12px}
.ticks{flex:1;display:grid;grid-template-columns:repeat(50,minmax(0,1fr));gap:1px}
.ticks i{height:22px;background:var(--edge);border-radius:2px}
</style>
