<script setup lang="ts">
// The default theme's layout, with the glass on it: the bar in the place of VitePress's own,
// the sections of an article beside it and the way back to the top on every page. (The search
// puts itself on the page when it is first asked for: glass/searchState.ts.) It also tells the
// islands where the visitor is and what sections the page has (bridge.ts), before the first
// render and on every route change.
import DefaultTheme from 'vitepress/theme'
import { useData, useRoute, useRouter } from 'vitepress'
import { computed, watch } from 'vue'
import { data } from '../data/articles.data'
import ReadingTools from './ReadingTools.vue'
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
const article = computed(() => {
  const path = pageOf(withoutBase(route.path, site.value.base))
  return data.articles.find((a) => pageOf(a.url) === path)
})
</script>

<template>
  <Layout>
    <template #nav-bar-content-before>
      <Suspense><GlassNav /></Suspense>
    </template>
    <template #doc-before>
      <ReadingTools v-if="article" :key="article.url" :minutes="article.minutes" />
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
