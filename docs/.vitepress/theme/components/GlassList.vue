<script setup lang="ts">
// The articles page's layout (frontmatter `layout: glass-list` in articles/index.md): GlassList,
// mounted in the page (see ReactIsland.vue).
import { Suspense } from 'vue'
import ReactIsland from './ReactIsland.vue'

const load = () => import('./glass/list')
</script>

<template>
  <Suspense>
    <ReactIsland :load="load" name="GlassList" />
  </Suspense>
</template>
