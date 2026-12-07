<script setup lang="ts">
// GlassNav, mounted in the page (see ReactIsland.vue).
import { useData, useRoute } from 'vitepress'
import { computed } from 'vue'
import { pageOf, withoutBase } from './glass/bridge'
import ReactIsland from './ReactIsland.vue'

const load = () => import('./glass/nav')

// The page this is the bar of. It is passed on because the server knows it here, for this
// page: the island's own copy of it is not this page's while the pages are built (bridge.ts).
const route = useRoute()
const { site } = useData()
const passed = computed(() => ({ path: pageOf(withoutBase(route.path, site.value.base)) }))
</script>

<template>
  <Suspense>
    <ReactIsland :load="load" name="GlassNav" :passed="passed" />
  </Suspense>
</template>
