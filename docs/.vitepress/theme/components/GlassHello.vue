<script setup lang="ts">
import { Suspense } from 'vue'
import ReactIsland from './ReactIsland.vue'
import { Hello } from './glass/Hello'

// Only for the page that tests the stack (docs/glass-test.md).
</script>

<template>
  <Suspense>
    <ReactIsland :component="Hello" />
  </Suspense>
</template>
