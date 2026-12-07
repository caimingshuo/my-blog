<script setup lang="ts">
// GlassOutline, mounted in the page (see ReactIsland.vue).
import { Suspense, computed } from 'vue'
import { useData } from 'vitepress'
import ReactIsland from './ReactIsland.vue'
import { sectionsOf } from './glass/bridge'

const load = () => import('./glass/outline')
const { page } = useData()
// The sections of this page as it is built.
const passed = computed(() => ({ outline: sectionsOf(page.value.headers) }))
</script>

<template>
  <Suspense>
    <ReactIsland :load="load" name="GlassOutline" :passed="passed" />
  </Suspense>
</template>
