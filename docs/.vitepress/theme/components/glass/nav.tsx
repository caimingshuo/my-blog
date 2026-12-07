import { useEffect, useRef } from 'react'
import { withBase } from 'vitepress'
import { getGlassEngine, stepSpring, type Spring } from '@/components/liquid-glass/engine'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass/glass-button-group'
import {
  GlassMenu,
  GlassMenuContent,
  GlassMenuGroup,
  GlassMenuItem,
  GlassMenuLabel,
  GlassMenuSeparator,
  GlassMenuTrigger,
} from '@/components/liquid-glass/glass-menu'
import { mountBead } from './bead'
import { bridge, pageOf, useOutline, usePath } from './bridge'
import { Icon } from './Icon'
import { searchState, useSearchKeys } from './searchState'

const TITLE = 'Mingshuo\u2019s Blog'
const links = [
  { href: '/', label: 'Home' },
  { href: '/articles/', label: 'Articles' },
  { href: '/about', label: 'About' },
]

/** To a heading of the page (its link is "#…"): VitePress scrolls there itself, under the bar. */
const jump = (link: string) => bridge.go(`${location.pathname}${link}`)

/** The highlight's edges on their way: the one that leads comes in fast, the one that trails follows slower, so it stretches as it flows. */
const LEAD = { omega: 34, zeta: 0.9 }
const TRAIL = { omega: 17, zeta: 0.8 }

/**
 * The bar's highlight, which flows to where the pointer is. At rest it is the page's own
 * link; under the pointer it is the link there, and between the two it travels as one body:
 * its leading edge runs ahead and its trailing edge follows, so that it stretches along
 * the way, and it is a little taller while it moves, as the kit's lens is.
 *
 * It is a flat pill in the bar's glass, as the selected segment of a segmented control is
 * at rest; the bar is one body of glass already (a lens within a lens bends nothing).
 * Until it is first placed, and without WebGL2 or JavaScript, the page's own link carries
 * the highlight itself (`bg-white/12`, which the bar's `data-lens` turns off).
 */
function NavLens({ path }: { path: string }) {
  const lens = useRef<HTMLSpanElement>(null)
  // Kept from one page to the next: on the way to another page the highlight travels.
  const springs = useRef({ left: { x: 0, v: 0 } as Spring, right: { x: 0, v: 0 } as Spring, placed: false })

  useEffect(() => {
    const el = lens.current
    const engine = getGlassEngine()
    const bar = el?.parentElement
    if (!el || !bar || !engine) return
    const { left, right } = springs.current
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let over: HTMLElement | null = null

    const step = (dt: number) => {
      // The link it belongs on: the one under the pointer, else the page's own.
      const link = over ?? bar.querySelector<HTMLElement>('[data-nav-lens][aria-current="page"]')
      const box = link?.getBoundingClientRect()
      if (!link || !box || box.width < 1) {
        // Nothing to lie on (on a phone the links are a menu): the lens is not there.
        el.style.visibility = 'hidden'
        springs.current.placed = false
        return false
      }
      const at = bar.getBoundingClientRect()
      const to = box.left - at.left
      const edge = box.right - at.left
      if (!springs.current.placed || still) {
        left.x = to
        right.x = edge
        left.v = right.v = 0
      }
      const forward = (to + edge) / 2 > (left.x + right.x) / 2
      const a = still ? false : stepSpring(left, to, forward ? TRAIL : LEAD, dt)
      const b = still ? false : stepSpring(right, edge, forward ? LEAD : TRAIL, dt)
      // Taller while it is stretched, by a share of how far it is past its own width.
      const grow = Math.min(3, Math.max(0, right.x - left.x - (edge - to)) * 0.12)
      el.style.transform = `translate(${left.x.toFixed(2)}px, ${(box.top - at.top - grow).toFixed(2)}px)`
      el.style.width = `${Math.max(0, right.x - left.x).toFixed(2)}px`
      el.style.height = `${(box.height + 2 * grow).toFixed(2)}px`
      if (!springs.current.placed) {
        springs.current.placed = true
        // From now on the lens is the highlight: the link's own goes.
        bar.dataset.lens = ''
        el.style.visibility = 'visible'
      }
      return a || b
    }
    const go = () => void engine.drive(step)

    const enter = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const link = (event.target as Element).closest<HTMLElement>('[data-nav-lens]')
      if (link && link !== over) {
        over = link
        go()
      }
    }
    const leave = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const link = (event.target as Element).closest<HTMLElement>('[data-nav-lens]')
      if (link && link === over && !link.contains(event.relatedTarget as Node | null)) {
        over = null
        go()
      }
    }
    // The bar's own width changes (the window, the search's word coming in): the links move in it.
    const size = new ResizeObserver(go)
    size.observe(bar)

    bar.addEventListener('pointerover', enter)
    bar.addEventListener('pointerout', leave)
    go()
    return () => {
      size.disconnect()
      bar.removeEventListener('pointerover', enter)
      bar.removeEventListener('pointerout', leave)
    }
  }, [path])

  return <span ref={lens} aria-hidden="true" className="pointer-events-none invisible absolute top-0 left-0 z-[-1] rounded-full bg-white/14" />
}

/**
 * The site's bar, on every page: one body of glass with the site's name, its three pages
 * and the search. The links are links (VitePress follows them as it does any other).
 * Under 640 px the pages are a menu, and it is the bar's own glass that grows into it;
 * the sections of an article are in that menu too (where VitePress's own second bar
 * would have had them on a screen that narrow).
 */
export function GlassNav() {
  const path = usePath()
  const outline = useOutline()
  useSearchKeys()
  // The bead follows the pointer on every page, so it is put on the page by the bar, which is on every page.
  useEffect(() => mountBead(), [])
  return (
    <nav aria-label="Site" className="flex w-full justify-center">
      <GlassMenu>
        {/* Clear glass, more tinted than a button usually is: article text passes under the bar as
              the page scrolls, and the labels must stay the thing that reads. */}
        <GlassButtonGroup aria-label="Site" size="lg" material="clear" tint={0.86} className="max-w-full">
          <NavLens path={path} />
          <GlassButtonGroupItem asChild>
            <a href={withBase('/')} data-nav-lens="" className="gap-2.5 pl-4 text-white">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-linear-to-br from-[#f4b6d2] to-[#8b5cf6]" />
              {TITLE}
            </a>
          </GlassButtonGroupItem>
          <GlassButtonGroupSeparator className="hidden sm:block" />
          {/* `max-sm:hidden`, not `hidden sm:inline-flex`: among utilities that set the same property
              Tailwind v4 keeps the alphabetically later one, and the item's own is `inline-flex`. */}
          {links.map((link) => {
            const active = path === pageOf(link.href)
            return (
              <GlassButtonGroupItem
                key={link.href}
                asChild
                className={`max-sm:hidden ${active ? 'bg-white/12 text-white [[data-lens]_&]:bg-transparent' : 'text-white/70 hover:text-white'}`}
              >
                <a href={withBase(link.href)} data-nav-lens="" aria-current={active ? 'page' : undefined}>
                  {link.label}
                </a>
              </GlassButtonGroupItem>
            )
          })}
          <GlassButtonGroupSeparator className="hidden sm:block" />
          {/* The word stays out where the bar is narrow (a phone) and comes in under the pointer. */}
          <GlassButtonGroupItem reveal="Search" className="sm:[--glass-open:1]" onClick={searchState.show}>
            <Icon name="search" />
          </GlassButtonGroupItem>
          <GlassMenuTrigger asChild>
            <GlassButtonGroupItem aria-label="Menu" className="sm:hidden">
              <Icon name="menu" />
            </GlassButtonGroupItem>
          </GlassMenuTrigger>
        </GlassButtonGroup>
        {/* `max-w-*`: a heading can be longer than a phone is wide. */}
        <GlassMenuContent align="end" className="max-w-[calc(100vw-2rem)]">
          {links.map((link) => (
            <GlassMenuItem key={link.href} onSelect={() => void bridge.go(withBase(link.href))}>
              {link.label}
            </GlassMenuItem>
          ))}
          <GlassMenuItem onSelect={searchState.show}>
            <Icon name="search" />
            Search
          </GlassMenuItem>
          {outline.length > 0 && (
            <>
              <GlassMenuSeparator />
              <GlassMenuGroup>
                <GlassMenuLabel>On this page</GlassMenuLabel>
                {outline.map((heading) => (
                  /* `whitespace-normal!`: the item's own is not to wrap, and these do. */
                  <GlassMenuItem key={heading.link} className="h-auto min-h-10 whitespace-normal! py-2 text-left" onSelect={() => void jump(heading.link)}>
                    {heading.title}
                  </GlassMenuItem>
                ))}
              </GlassMenuGroup>
            </>
          )}
        </GlassMenuContent>
      </GlassMenu>
    </nav>
  )
}
