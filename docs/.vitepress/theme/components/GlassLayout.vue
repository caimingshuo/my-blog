<script setup lang="ts">
// The default theme's layout, with the glass on it: the bar in the place of VitePress's own
// and the way back to the top on every page. (The search puts itself on the page when it is
// first asked for: glass/searchState.ts.) It also tells the islands where the visitor is and
// what sections the page has (bridge.ts), before the first render and on every route change.
import DefaultTheme from 'vitepress/theme'
import { useData, useRoute, useRouter } from 'vitepress'
import { watch } from 'vue'
import { bridge, pageOf, withoutBase, type Heading } from './glass/bridge'
import GlassNav from './GlassNav.vue'
import GlassBackTop from './GlassBackTop.vue'

const { Layout } = DefaultTheme
const route = useRoute()
const router = useRouter()
const { site, page } = useData()

watch(
  // Both are watched: a page and its headings come together, whichever is set first.
  () => [pageOf(withoutBase(route.path, site.value.base)), page.value.headers] as const,
  ([path, headers]) =>
    bridge.set(
      path,
      (href) => router.go(href),
      // The sections of the page, as "On this page" lists them (the headings under the title).
      (headers ?? []).filter((heading) => heading.level === 2).map(({ title, link }) => ({ level: 2, title, link }) as Heading),
    ),
  { immediate: true },
)
</script>

<template>
  <Layout>
    <template #nav-bar-content-before>
      <Suspense><GlassNav /></Suspense>
    </template>
    <template #layout-top>
      <div class="glass-backdrop" aria-hidden="true"></div>
      <Suspense><GlassBackTop /></Suspense>
    </template>
  </Layout>
</template>
