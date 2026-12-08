<script setup lang="ts">
// The default theme's layout, with the glass on it: the bar in the place of VitePress's own,
// the sections of an article beside it and the way back to the top on every page. (The search
// puts itself on the page when it is first asked for: glass/searchState.ts.) It also tells the
// islands where the visitor is and what sections the page has (bridge.ts), before the first
// render and on every route change.
import DefaultTheme from 'vitepress/theme'
import { useData, useRoute, useRouter } from 'vitepress'
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { bridge, pageOf, sectionsOf, withoutBase } from './glass/bridge'
import GlassNav from './GlassNav.vue'
import GlassOutline from './GlassOutline.vue'
import GlassBackTop from './GlassBackTop.vue'

const { Layout } = DefaultTheme
const route = useRoute()
const router = useRouter()
const { site, page } = useData()

watch(
  // Both are watched: a page and its headings come together, whichever is set first.
  () => [pageOf(withoutBase(route.path, site.value.base)), page.value.headers] as const,
  ([path, headers]) => bridge.set(path, (href) => router.go(href), sectionsOf(headers)),
  { immediate: true },
)
/**
 * A formula on its own that is wider than the column (a phone's, mostly) is made smaller until it
 * fits, and never below FLOOR of its size (custom.css): wider than that, it scrolls inside its
 * line. How wide a formula is is only known once its fonts are in, so it is done again when
 * they arrive.
 */
const FLOOR = 0.7
function fitFormulas() {
  document.querySelectorAll<HTMLElement>('.VPDoc .katex-display').forEach((line) => {
    const math = line.firstElementChild as HTMLElement | null
    if (!math) return
    math.style.fontSize = ''
    let size = 1
    // Twice at most: the second time only for what the first left over (a rounded width).
    for (let pass = 0; pass < 2 && line.scrollWidth > line.clientWidth + 1; pass++) {
      size *= line.clientWidth / line.scrollWidth
      if (size < FLOOR) {
        math.style.fontSize = ''
        break
      }
      math.style.fontSize = `calc(var(--formula-size) * ${size.toFixed(3)})`
    }
  })
}
let frame = 0
const fitSoon = () => {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(fitFormulas)
}
onMounted(() => {
  fitSoon()
  document.fonts?.addEventListener('loadingdone', fitSoon)
  window.addEventListener('resize', fitSoon)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  document.fonts?.removeEventListener('loadingdone', fitSoon)
  window.removeEventListener('resize', fitSoon)
})
// Another page: its formulas, once it is on the screen.
watch(() => route.path, () => nextTick(fitSoon))
</script>

<template>
  <Layout>
    <template #nav-bar-content-before>
      <Suspense><GlassNav /></Suspense>
    </template>
    <template #aside-top>
      <Suspense><GlassOutline /></Suspense>
    </template>
    <template #layout-top>
      <div class="glass-backdrop" aria-hidden="true"></div>
      <Suspense><GlassBackTop /></Suspense>
    </template>
  </Layout>
</template>
