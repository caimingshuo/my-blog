import { useSyncExternalStore } from 'react'

/** Goes to a page of this site the way VitePress does, without reloading it. */
export type Go = (href: string) => Promise<unknown>

/** A line of the page's table of contents, as VitePress makes it from the page's headings. */
export type Heading = { level: number; title: string; link: string }

const state = { path: '/', go: null as Go | null, outline: [] as Heading[] }
const listeners = new Set<() => void>()

/**
 * Between the Vue page and the islands: where the visitor is, how to leave, and the
 * headings of the page they are on.
 * GlassLayout.vue sets them before the first render and on every route change.
 * A link in an island (<a href>) needs none of this: VitePress follows every link
 * on the page itself. This is for the places an island navigates by itself.
 */
export const bridge = {
  set(path: string, go: Go | null, outline: Heading[] = []) {
    const changed = path !== state.path || outline !== state.outline
    state.path = path
    state.go = go
    state.outline = outline
    if (changed) for (const listen of listeners) listen()
  },
  go(href: string): Promise<unknown> {
    return state.go?.(href) ?? Promise.resolve()
  },
  subscribe(listen: () => void) {
    listeners.add(listen)
    return () => {
      listeners.delete(listen)
    }
  },
}

/** A page as the islands name it: no base, no ".html", no trailing slash. "/" is the home page. */
export function pageOf(path: string): string {
  const bare = path.replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.html$/, '').replace(/(^|\/)index$/, '$1').replace(/\/+$/, '')
  return bare ? `/${bare}` : '/'
}

/** The page the visitor is on (pageOf), as it is now: an island that reads it follows the route. */
export function usePath(): string {
  return useSyncExternalStore(bridge.subscribe, () => state.path, () => state.path)
}

/** The headings of the page the visitor is on: none where the page has no sections. */
export function useOutline(): Heading[] {
  return useSyncExternalStore(bridge.subscribe, () => state.outline, () => state.outline)
}
