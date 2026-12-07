<script setup lang="ts">
// GlassBackTop, mounted in the page (see ReactIsland.vue).
import { Suspense } from 'vue'
import ReactIsland from './ReactIsland.vue'

const load = () => import('./glass/backTop')
</script>

<template>
  <Suspense>
    <ReactIsland :load="load" name="GlassBackTop" />
  </Suspense>
</template>
