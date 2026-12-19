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
// The component manages its own state (the route, see bridge.ts). What is passed on to it
// (`passed`) is what the server knows as well, so that the HTML of the build is right for its
// own page.
import { defineComponent, h, onBeforeUnmount, onMounted, ref } from 'vue'
import { createElement, type ComponentType } from 'react'
import type { Root } from 'react-dom/client'

type Island = Record<string, ComponentType<Record<string, unknown>>>

/**
 * The kit ships its stylesheet as a <style> inside every island it is rendered in.
 * React in the browser looks for that stylesheet in the document by its data-href and,
 * finding one, uses it instead of adding its own: with two islands on a page, the first
 * to be taken over used the second one's, and threw it away with the rest of the markup
 * when it took that one over too. So as each island mounts, its copy is moved to <head>
 * without those attributes: it stays whatever React does (it is what the page shows
 * before React comes, and without JavaScript), and React adds a copy of its own.
 */
function keepStylesheet(el: HTMLElement) {
  const kept = [...document.head.querySelectorAll('style[data-glass-style]')].map((style) => style.getAttribute('data-glass-style') ?? '')
  for (const style of el.querySelectorAll<HTMLStyleElement>('style[data-href]')) {
    const names = (style.getAttribute('data-href') ?? '').split(/\s+/).filter(Boolean).sort()
    // The same stylesheets are in every island that uses them (some bring more than others):
    // a copy already kept that has all of these is enough.
    if (!names.length || kept.some((has) => names.every((n) => has.split(/\s+/).includes(n)))) continue
    style.removeAttribute('data-href')
    style.removeAttribute('data-precedence')
    style.setAttribute('data-glass-style', names.join(' '))
    document.head.append(style)
  }
}

export default defineComponent({
  name: 'ReactIsland',
  props: {
    /** Brings the island's module (React, the kit, its data): called once on the server and once in the browser. */
    load: { type: Function as unknown as () => Promise<Island>, required: true },
    /** The component to mount, as the module exports it. */
    name: { type: String, required: true },
    /** What is passed on to the component as its props, on the server and in the browser. */
    passed: { type: Object, default: undefined },
  },
  async setup(props) {
    const el = ref<HTMLElement>()
    let root: Root | undefined
    let html = ''
    if (import.meta.env.SSR) {
      const [{ renderToString }, module] = await Promise.all([import('react-dom/server'), props.load()])
      html = renderToString(createElement(module[props.name], props.passed))
    }
    onMounted(async () => {
      keepStylesheet(el.value!)
      // What is on the screen already works; the glass may wait for the browser to be idle.
      if (props.name !== 'GlassNav') await new Promise((done) =>
        'requestIdleCallback' in window ? window.requestIdleCallback(() => done(undefined), { timeout: 2000 }) : setTimeout(() => done(undefined), 300),
      )
      if (!el.value) return
      const [{ createRoot }, module] = await Promise.all([import('react-dom/client'), props.load()])
      if (!el.value?.isConnected) return
      // createRoot, not hydrateRoot: the visitor may have gone to another page while the code
      // was on its way, and the island then differs from the HTML of the build (the active
      // link, the cards). It is drawn again from the page as it is now, not checked against it.
      root = createRoot(el.value!)
      root.render(createElement(module[props.name], props.passed))
    })
    onBeforeUnmount(() => root?.unmount())
    // The server writes the island's HTML inside the div. The client is given no value to
    // put there: a property Vue would write on mounting (an empty `v-html`) empties the div
    // before React can take over.
    return () => h('div', { ref: el, 'data-glass-island': '', ...(html ? { innerHTML: html } : {}) })
  },
})
</script>
