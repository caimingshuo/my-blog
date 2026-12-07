import { useSyncExternalStore } from 'react'
import type { PageData } from 'vitepress'

/** Goes to a page of this site the way VitePress does, without reloading it. */
export type Go = (href: string) => Promise<unknown>

/** A line of the page's table of contents, as VitePress makes it from the page's headings. */
export type Heading = { level: number; title: string; link: string }

/** The sections of a page, as "On this page" lists them: the headings under its title. */
export function sectionsOf(headers: PageData['headers'] | undefined): Heading[] {
  return (headers ?? []).filter((heading) => heading.level === 2).map(({ title, link }) => ({ level: 2, title, link }) as Heading)
}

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

/** A path of this site without its base ("/my-blog/about" at the base "/my-blog/" is "/about"). */
export function withoutBase(path: string, base: string): string {
  const bare = base.replace(/^\//, '').replace(/\/$/, '')
  return bare ? path.replace(new RegExp(`^/?${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=/|$)`), '') : path
}

/** A page as the islands name it: no base, no ".html", no trailing slash. "/" is the home page. */
export function pageOf(path: string): string {
  const bare = path.replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.html$/, '').replace(/(^|\/)index$/, '$1').replace(/\/+$/, '')
  return bare ? `/${bare}` : '/'
}

/**
 * The page the visitor is on (pageOf), as it is now: an island that reads it follows the route.
 *
 * While the HTML is built the store is not to be trusted: the pages are built several at a
 * time, in one process, and it holds whichever of them was rendered last. An island that is
 * given its own page there (`built`) shows that.
 */
export function usePath(built?: string): string {
  return useSyncExternalStore(bridge.subscribe, () => state.path, built === undefined ? () => state.path : () => built)
}

/** The headings of the page the visitor is on: none where the page has no sections. */
export function useOutline(): Heading[] {
  return useSyncExternalStore(bridge.subscribe, () => state.outline, () => state.outline)
}
