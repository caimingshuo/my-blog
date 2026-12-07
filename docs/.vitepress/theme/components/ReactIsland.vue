<script lang="ts">
// A React component mounted in the Vue page: a glass island.
//
// The kit (components/liquid-glass) is written in React, this blog in Vue. Each island
// is rendered to HTML while the page is built, so it is in the first paint and its links
// are real links; once the page is up in the browser, React takes that HTML over
// (hydrateRoot) and draws the glass. A wrapper is always used inside <Suspense>, as the
// rendering is awaited.
//
//   <Suspense><ReactIsland :component="GlassNav" /></Suspense>
//
// The component manages its own state (the route, see bridge.ts): nothing is passed on
// that the server would not know. `props` is for plain values that are the same on both.
import { defineComponent, h, onBeforeUnmount, onMounted, ref } from 'vue'
import { createElement, type ComponentType } from 'react'
import type { Root } from 'react-dom/client'

export default defineComponent({
  name: 'ReactIsland',
  props: {
    component: { type: Object as () => ComponentType<Record<string, unknown>>, required: true },
    props: { type: Object as () => Record<string, unknown> | undefined, default: undefined },
  },
  async setup(props) {
    const el = ref<HTMLElement>()
    let root: Root | undefined
    let html = ''
    if (import.meta.env.SSR) {
      const { renderToString } = await import('react-dom/server')
      html = renderToString(createElement(props.component, props.props ?? {}))
    }
    onMounted(async () => {
      const { hydrateRoot } = await import('react-dom/client')
      root = hydrateRoot(el.value!, createElement(props.component, props.props ?? {}))
    })
    onBeforeUnmount(() => root?.unmount())
    // The server writes the island's HTML inside the div. The client is given no value to
    // put there: a property Vue would write on mounting (an empty `v-html`) empties the div
    // before React can take its own HTML over.
    // `data-theme="dark"`: the site is dark and an island says so itself (see glass.css).
    return () => h('div', { ref: el, 'data-glass-island': '', 'data-theme': 'dark', ...(html ? { innerHTML: html } : {}) })
  },
})
</script>
