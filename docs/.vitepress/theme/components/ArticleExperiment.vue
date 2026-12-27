<script setup lang="ts">
defineProps<{ title: string, hint: string }>()
</script>

<template>
  <section class="article-experiment" :aria-label="title">
    <header><strong>{{ title }}</strong><small>{{ hint }}</small></header>
    <slot />
    <footer aria-live="polite"><slot name="reading" /></footer>
  </section>
</template>

<style>
.article-experiment {
  --ink:var(--read-ink,var(--vp-c-text-1));
  --signal:var(--read-accent,var(--vp-c-brand-1));
  --faint:var(--read-faint,var(--vp-c-text-2));
  --edge:color-mix(in srgb,var(--ink) 16%,transparent);
  --wash:color-mix(in srgb,var(--signal) 14%,transparent);
  --hatch:repeating-linear-gradient(125deg,transparent 0 4px,var(--edge) 4px 5px);
  --mint:#8adbc7;
  --sand:#ffd19e;
  --sky:#acccf9;
  --dark:#142537;
  display:grid;
  grid-template-columns:minmax(0,1fr);
  gap:16px;
  border:1px solid var(--edge);
  border-radius:18px;
  color:var(--ink);
  background:color-mix(in srgb,var(--signal) 3%,transparent);
  padding:clamp(14px,3vw,24px);
  margin:26px 0;
  font:14px/1.6 system-ui,sans-serif;
  font-variant-numeric:tabular-nums;
}
.article-experiment header {display:grid;gap:4px}
.article-experiment header strong {font-size:16px;line-height:1.45}
.article-experiment small {font-size:12px;color:var(--faint);line-height:1.6}
.article-experiment footer {padding-top:12px;border-top:1px solid var(--edge);font-size:13px;overflow-wrap:anywhere}
.article-experiment b {color:var(--signal)}
.article-experiment .switches {display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.article-experiment button {
  background:transparent;color:inherit;font:inherit;
  padding:6px 10px;min-width:34px;line-height:1.45;
  border:1px solid var(--edge);border-radius:9px;cursor:pointer;
}
.article-experiment button:hover {border-color:var(--signal)}
.article-experiment button[aria-pressed=true] {background:var(--wash);border-color:var(--signal);font-weight:650}
.article-experiment :focus-visible {outline:2px solid var(--signal);outline-offset:3px}
.article-experiment .slider {display:grid;grid-template-columns:auto minmax(46px,1fr) auto;gap:10px;align-items:center}
.article-experiment input[type=range] {width:100%;min-width:0;accent-color:var(--signal);cursor:pointer}
.article-experiment .split {display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap}
.article-experiment .band {display:flex;overflow:hidden;height:24px;border-radius:6px;background:var(--hatch)}
.article-experiment .band > span {display:grid;place-items:center;font-size:12px;color:var(--dark)}
@media(max-width:480px){
  .article-experiment{font-size:13px;gap:13px}
  .article-experiment button{padding:6px 8px}
}
</style>
