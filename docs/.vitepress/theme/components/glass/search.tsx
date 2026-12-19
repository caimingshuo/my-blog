import { createElement, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type MiniSearch from 'minisearch'
import { withBase } from 'vitepress'
import { GlassSearch, type GlassSearchItem, type GlassSearchLayer } from '@/components/liquid-glass/glass-search'
import { searchTokens } from '../../data/searchTokens'
import { shortDate } from '../../data/articles'
import { data as articles } from '../../data/articles.data'
import { bridge, usePath, withoutBase } from './bridge'
import { Icon } from './Icon'
import { searchState, useSearchOpen } from './searchState'

/* Three kinds of thing to find, answering at three speeds: the three pages and every
   title are known up front; the full text comes from the index VitePress makes of each
   page for its own search box, which is loaded when it is first asked. */

const pages: GlassSearchItem[] = [
  { value: '/', label: 'Home', keywords: ['index', '主页', '首页'] },
  { value: '/articles/', label: 'Articles', description: 'Every article', keywords: ['list', 'blog', '文章'] },
  { value: '/about', label: 'About', description: 'Who writes this', keywords: ['me', 'contact', '关于'] },
]

const categoryName = new Map(articles.categories.map((category) => [category.id, category.name]))

type Hit = { id: string; title: string; titles: string[] }

let loading: Promise<MiniSearch<Hit>> | null = null

/** The full-text index, as VitePress's own search box loads it (and with its ranking). */
async function index() {
  loading ??= (async () => {
    const [{ default: indexes }, { default: MiniSearch }] = await Promise.all([import('@localSearchIndex'), import('minisearch')])
    const load = indexes.root ?? Object.values(indexes)[0]
    return MiniSearch.loadJSON<Hit>((await load()).default, {
      fields: ['title', 'titles', 'text'],
      storeFields: ['title', 'titles'],
      tokenize: searchTokens,
      searchOptions: {
        combineWith: 'AND',
        prefix: (term) => !/\p{Script=Han}/u.test(term) || term.length === 1,
        fuzzy: (term) => term.length >= 5 ? 0.18 : false,
        boost: { title: 4, text: 2, titles: 1 },
      },
    })
  })()
  try {
    return await loading
  } catch (error) {
    loading = null // the next query asks again
    throw error
  }
}

async function fullText(query: string, signal: AbortSignal, showTitles = false): Promise<GlassSearchItem[]> {
  if (!query.trim()) return []
  const search = await index()
  if (signal.aborted) return []
  const hits: GlassSearchItem[] = []
  const counts = new Map<string, number>()
  for (const hit of search.search(query)) {
    // The index already includes the project's base. The palette adds it once
    // on activation, for all three layers. Skip the hand-written list itself.
    const value = withoutBase(hit.id, withBase('/'))
    const [page] = value.split('#')
    if (page === '/articles/' || !page.startsWith('/')) continue
    if (!showTitles && !hit.titles.length && hit.title.toLowerCase().includes(query.trim().toLowerCase())) continue
    const count = counts.get(page) ?? 0
    if (count >= 3) continue
    counts.set(page, count + 1)
    const clean = (text: string) => text.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
    hits.push({ value, label: clean(hit.title), description: clean(hit.titles[0] || 'Open article') })
    if (hits.length === 24) break
  }
  return hits
}

const layers: GlassSearchLayer[] = [
  { value: 'pages', label: 'Pages', icon: <Icon name="page" />, items: pages },
  {
    value: 'titles',
    label: 'Titles',
    icon: <Icon name="file" />,
    items: articles.articles.map((article) => ({
      value: article.url,
      label: article.title,
      description: `${categoryName.get(article.category)} · ${shortDate(article.date)}`,
      keywords: [categoryName.get(article.category) ?? '', article.description],
    })),
  },
  { value: 'text', label: 'Full text', icon: <Icon name="text" />, search: fullText },
]

/**
 * The search, when it is asked for (searchState): the page dims behind it and waits.
 * Escape, a press outside or a result chosen closes it. Chosen, a result goes to its page.
 */
function GlassSearchPalette() {
  const open = useSearchOpen()
  const layer = useRef<string | null>(null)
  const path = usePath()
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) { layer.current = null; return }
    // What had the focus gets it back; the field has it now; the page does not scroll.
    const was = document.activeElement
    document.documentElement.classList.add('search-open')
    const frame = requestAnimationFrame(() => box.current?.querySelector('input')?.focus({ preventScroll: true }))
    const down = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (event.key === 'Tab') {
        const controls = [...(box.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled), [tabindex="0"]') ?? [])]
          .filter((el) => el.tabIndex >= 0 && el.getClientRects().length)
        const edge = event.shiftKey ? controls[0] : controls.at(-1)
        if (edge && document.activeElement === edge && controls.length > 1) {
          event.preventDefault()
          const next = event.shiftKey ? controls.at(-1) : controls[0]
          next?.focus()
        }
      }
      if (event.key !== 'Escape') return
      const field = box.current?.querySelector('input')
      if (field?.value) return // the kit empties the field first
      event.stopPropagation()
      searchState.hide()
    }
    window.addEventListener('keydown', down, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', down, true)
      document.documentElement.classList.remove('search-open')
      if (was instanceof HTMLElement && was.isConnected) was.focus({ preventScroll: true })
    }
  }, [open])

  // Choosing a result changes the page: the field goes with it. (Only when the page really
  // changes: the field is put on the page as it opens, and starts from the page it is on.)
  const last = useRef(path)
  useEffect(() => {
    if (last.current === path) return
    last.current = path
    searchState.hide()
  }, [path])

  if (!open) return null
  const outside = (event: ReactPointerEvent) => {
    if (event.target === event.currentTarget) searchState.hide()
  }
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label="Search the blog" className="blog-search fixed inset-0 z-50 flex justify-center px-4 pt-[16vh]" onPointerDown={outside}>
      <div aria-hidden="true" className="absolute inset-0 bg-black/70" onPointerDown={outside} />
      {/* Colour for the glass to bend: over a plain dark veil there is none, and the field
          would be a line around nothing. A plain element with gradients, the only kind it reads. */}
      <div aria-hidden="true" className="search-lights pointer-events-none absolute inset-0" />
      <GlassSearch
        arrive
        tempo="quick"
        /* As tinted as the bar is: a result must be the thing that reads, not the page's own
           title showing through the list. The frost is heavier for the same reason. */
        tint={0.86}
        blur={6}
        label="Search"
        placeholder="Search the blog"
        className="relative w-full max-w-xl"
        onLayerChange={(value) => { layer.current = value }}
        layers={layers.map((item) => item.value === 'text'
          ? { ...item, search: (q, signal) => fullText(q, signal, layer.current === 'text') }
          : item)}
        empty="Nothing found"
        limit={12}
        onAction={(item) => {
          searchState.hide()
          return bridge.go(withBase(item.value))
        }}
      />
    </div>
  )
}

let host: HTMLDivElement | null = null

/**
 * Puts the search on the page: an island of its own at the end of <body>, over everything.
 * It is first called when the search is asked for; it shows nothing while it is closed.
 */
export function mountSearch(): void {
  if (host) return
  host = document.createElement('div')
  host.dataset.glassIsland = ''
  document.body.append(host)
  const root: Root = createRoot(host)
  root.render(createElement(GlassSearchPalette))
}
