<script lang="ts">
// A React component mounted in the Vue page: a glass island.
//
// The kit (components/liquid-glass) is written in React, this blog in Vue. Each island
// is rendered to HTML while the page is built, so it is in the first paint and its links
// are real links. In the browser the island's code is loaded only once the page is up
// and the browser has nothing else to do: until then the HTML from the build is shown,
// which the kit styles as plain glass (its look without WebGL2). When the code arrives,
// React takes the island over and draws the glass.
//
//   <Suspense><ReactIsland :load="load" name="GlassNav" /></Suspense>   // load = () => import('./glass/nav')
//
// The component manages its own state (the route, see bridge.ts): nothing is passed on
// that the server would not know.
import { defineComponent, h, onBeforeUnmount, onMounted, ref } from 'vue'
import type { ComponentType } from 'react'
import type { Root } from 'react-dom/client'

type Island = Record<string, ComponentType<Record<string, unknown>>>

export default defineComponent({
  name: 'ReactIsland',
  props: {
    /** Brings the island's module (React, the kit, its data): called once on the server and once in the browser. */
    load: { type: Function as unknown as () => Promise<Island>, required: true },
    /** The component to mount, as the module exports it. */
    name: { type: String, required: true },
  },
  async setup(props) {
    const el = ref<HTMLElement>()
    let root: Root | undefined
    let html = ''
    if (import.meta.env.SSR) {
      const [{ createElement }, { renderToString }, module] = await Promise.all([import('react'), import('react-dom/server'), props.load()])
      html = renderToString(createElement(module[props.name]))
    }
    onMounted(async () => {
      // What is on the screen already works; the glass may wait for the browser to be idle.
      await new Promise((done) =>
        'requestIdleCallback' in window ? window.requestIdleCallback(() => done(undefined), { timeout: 2000 }) : setTimeout(() => done(undefined), 300),
      )
      const [{ createElement }, { createRoot }, module] = await Promise.all([import('react'), import('react-dom/client'), props.load()])
      // createRoot, not hydrateRoot: the visitor may have gone to another page while the code
      // was on its way, and the island then differs from the HTML of the build (the active
      // link, the cards). It is drawn again from the page as it is now, not checked against it.
      root = createRoot(el.value!)
      root.render(createElement(module[props.name]))
    })
    onBeforeUnmount(() => root?.unmount())
    // The server writes the island's HTML inside the div. The client is given no value to
    // put there: a property Vue would write on mounting (an empty `v-html`) empties the div
    // before React can take over.
    return () => h('div', { ref: el, 'data-glass-island': '', ...(html ? { innerHTML: html } : {}) })
  },
})
</script>
