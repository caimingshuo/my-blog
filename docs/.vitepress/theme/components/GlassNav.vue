<script setup lang="ts">
// GlassNav, mounted in the page (see ReactIsland.vue).
import { Suspense } from 'vue'
import ReactIsland from './ReactIsland.vue'

const load = () => import('./glass/nav')
</script>

<template>
  <Suspense>
    <ReactIsland :load="load" name="GlassNav" />
  </Suspense>
</template>
