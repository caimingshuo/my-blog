<script setup lang="ts">
// The home page's layout (frontmatter `layout: glass-home` in index.md): GlassHome, mounted in the page (see ReactIsland.vue).
import { Suspense } from 'vue'
import ReactIsland from './ReactIsland.vue'

const load = () => import('./glass/home')
</script>

<template>
  <Suspense>
    <ReactIsland :load="load" name="GlassHome" />
  </Suspense>
</template>
