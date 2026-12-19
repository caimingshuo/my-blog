import { useEffect, useRef, useState } from 'react'
import { withBase } from 'vitepress'
import { getGlassEngine, stepSpring, type Spring } from '@/components/liquid-glass/engine'
import { GlassLayer, type GlassOptics } from '@/components/liquid-glass/glass-layer'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass/glass-button-group'
import {
  GlassMenu,
  GlassMenuCheckboxItem,
  GlassMenuContent,
  GlassMenuGroup,
  GlassMenuRadioGroup,
  GlassMenuRadioItem,
  GlassMenuItem,
  GlassMenuLabel,
  GlassMenuSeparator,
  GlassMenuTrigger,
} from '@/components/liquid-glass/glass-menu'
import { followBead, setBead } from './bead'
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

/** The lens's edges on their way: the one that leads comes in fast, the one that trails follows slower, so it stretches as it goes. */
const LEAD = { omega: 34, zeta: 0.9 }
const TRAIL = { omega: 17, zeta: 0.8 }
/** Coming off its link as its place changes, and lying back down once it has come to rest. */
const RAISE = { omega: 22, zeta: 0.8 }
/** How much taller it is off its link, as a share of the link's height (the kit's own lens: 35 %). */
const LIFT = 0.3
/** The light that rolls along its upper edge: how wide, in px (its look is in custom.css). */
const GLINT = 44

/**
 * The bar's highlight: a lens of liquid glass that rolls to where the pointer is, as the
 * selected segment of macOS 26 and iOS 26 does.
 *
 * At rest it is what it always was, a flat translucent pill on the page's own link. When
 * its place changes (the pointer is on another link, or the page did), it comes off the
 * link as clear glass, taller than it was, and travels as one body: its leading edge runs
 * ahead and its trailing edge follows, so that it stretches along the way, the glass bends
 * and magnifies the labels it passes, and a light rolls along its upper edge from the end
 * it left to the one it arrives on. Come to rest, it lies back down into the flat pill on
 * the link it belongs on.
 *
 * It is a host of our own around the kit's layer (GlassLayer), as the bead is: the kit's
 * own lens (GlassLens) is for options that are radio buttons or tabs, and these are links.
 * The bar is one body of glass already; the lens lies in it and is left out of what every
 * other glass bends (`data-glass-skip`), as the bar is left out of nothing in its own. It
 * draws only while it moves. With reduced motion it changes its place without the travel.
 * Until it is first placed, and without WebGL2 or JavaScript, the page's own link carries
 * the highlight itself (`bg-white/12`, which the bar's `data-lens` turns off).
 */
function NavLens({ path }: { path: string }) {
  const lens = useRef<HTMLSpanElement>(null)
  const fill = useRef<HTMLSpanElement>(null)
  const glint = useRef<HTMLSpanElement>(null)
  // Kept from one page to the next: on the way to another page the highlight travels.
  const motion = useRef({ left: { x: 0, v: 0 } as Spring, right: { x: 0, v: 0 } as Spring, lift: { x: 0, v: 0 } as Spring, placed: false })
  // The lens's glass, between lying flat and lifted; the kit reads it on every frame it draws.
  const glass = useRef<GlassOptics>({ light: 0, refraction: 0, magnify: 0, dispersion: 0, clearBlur: 0, clearBlurEdge: 0, cursorLight: true, shadow: 0 })

  useEffect(() => {
    const el = lens.current
    const flat = fill.current
    const engine = getGlassEngine()
    const bar = el?.parentElement
    if (!el || !flat || !bar || !engine) return
    const { left, right, lift } = motion.current
    const optics = glass.current
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let over: HTMLElement | null = null
    /** The link it is on its way to. */
    let bound: HTMLElement | null = null
    /** Off its link: from the moment its place changes until it has come to rest in the new one. */
    let raised = false
    /** Where it lifted off from (the middle of its link): the light rolls from there to where it lands. */
    let from = 0

    const step = (dt: number) => {
      // The link it belongs on: the one under the pointer, else the page's own.
      const link = over ?? bar.querySelector<HTMLElement>('[data-nav-lens][aria-current="page"]')
      const box = link?.getBoundingClientRect()
      if (!link || !box || box.width < 1) {
        // Nothing to lie on (on a phone the links are a menu): the lens is not there.
        el.style.visibility = 'hidden'
        motion.current.placed = false
        bound = null
        return false
      }
      const at = bar.getBoundingClientRect()
      const to = box.left - at.left
      const edge = box.right - at.left
      if (!motion.current.placed) {
        left.x = to
        right.x = edge
        left.v = right.v = 0
        lift.x = lift.v = 0
        raised = false
        bound = link
      } else if (link !== bound) {
        bound = link
        raised = true
        from = (left.x + right.x) / 2
      }
      if (still) {
        left.x = to
        right.x = edge
        left.v = right.v = lift.v = 0
        lift.x = 0
      }
      const forward = (to + edge) / 2 > (left.x + right.x) / 2
      const a = still ? false : stepSpring(left, to, forward ? TRAIL : LEAD, dt)
      const b = still ? false : stepSpring(right, edge, forward ? LEAD : TRAIL, dt)
      // Nearly where it is going, it is already lying down: the last of the travel is the landing.
      if (!(a || b) || (Math.abs(left.x - to) < 1 && Math.abs(right.x - edge) < 1)) raised = false
      const c = still ? false : stepSpring(lift, raised ? 1 : 0, RAISE, dt)

      // How far it is off its link (0 to 1) is the lens: clear glass with light and bend, taller
      // and a little wider than the link; at 0 the glass draws nothing and the flat pill is the highlight.
      const k = Math.min(1, Math.max(0, lift.x))
      optics.light = k
      optics.refraction = 1.3 * k
      optics.magnify = 0.14 * k
      optics.dispersion = 0.15 * k
      optics.clearBlur = 0.25 * k
      optics.clearBlurEdge = 1.6 * k
      const width = (right.x - left.x) * (1 + 0.08 * k)
      const height = box.height * (1 + LIFT * k)
      el.style.transform = `translate(${((left.x + right.x) / 2 - width / 2).toFixed(2)}px, ${(box.top - at.top - (height - box.height) / 2).toFixed(2)}px)`
      el.style.width = `${Math.max(0, width).toFixed(2)}px`
      el.style.height = `${height.toFixed(2)}px`
      flat.style.opacity = (1 - k).toFixed(3)
      // A light rolls along its upper edge as it goes: from the end it left to the one it arrives on.
      const gone = Math.min(1, Math.max(0, ((left.x + right.x) / 2 - from) / ((to + edge) / 2 - from || 1)))
      const roll = forward ? gone : 1 - gone
      if (glint.current) {
        glint.current.style.transform = `translateX(${(roll * (width - GLINT)).toFixed(1)}px)`
        glint.current.style.opacity = (Math.sin(Math.PI * gone) * k).toFixed(3)
      }
      // It has moved over the page: the glass reads where it is now.
      el.dispatchEvent(new Event('glass-measure'))
      if (!motion.current.placed) {
        motion.current.placed = true
        // From now on the lens is the highlight: the link's own goes.
        bar.dataset.lens = ''
        el.style.visibility = 'visible'
      }
      return a || b || c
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

  return (
    <span ref={lens} data-glass-host="" data-glass-skip="" aria-hidden="true" className="invisible absolute top-0 left-0 z-[-1] rounded-full">
      <GlassLayer material="clear" tint={0.04} blur={0} swell={false} pull={false} optics={glass.current} />
      {/* The flat pill: the highlight while the lens lies on its link. */}
      <span ref={fill} aria-hidden="true" className="absolute inset-0 rounded-full bg-white/12" />
      <span ref={glint} aria-hidden="true" className="nav-glint" />
    </span>
  )
}

/**
 * The site's bar, on every page: one body of glass with the site's name, its three pages,
 * the search and a menu. The links are links (VitePress follows them as it does any other).
 * The menu is the bar's own glass grown into what it holds: the pages (under 640 px, where
 * the bar has no room for them), the sections of an article (where VitePress's own second
 * bar would have had them on a screen that narrow) and the bead's switch.
 */
export function GlassNav({ path: built }: { path?: string }) {
  // Built with its page (`built`): shown there; in the browser the route is followed.
  const path = usePath(built)
  const outline = useOutline()
  useSearchKeys()
  const [look, setLook] = useState(() => typeof document === 'undefined' ? 'silk' : document.documentElement.dataset.look || 'silk')
  const choose = (value: string) => {
    const url = new URL(location.href)
    if (url.searchParams.has('look')) {
      url.searchParams.delete('look')
      history.replaceState(history.state, '', url)
    }
    setLook(value)
    document.documentElement.dataset.look = value
    try { localStorage.setItem('blog.look', value) } catch { /* Keep this visit's choice. */ }
    // Let the glass sample the new background after the menu closes.
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')))
  }
  const [bead, setBeadState] = useState(true)
  // The bead follows the pointer on every page, so it is put on the page by the bar, which is on every page.
  useEffect(() => followBead(setBeadState), [])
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
            const page = pageOf(link.href)
            // A page inside it is it too: an article is in Articles.
            const active = path === page || path.startsWith(`${page}/`)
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
            <GlassButtonGroupItem aria-label="Menu">
              <Icon name="menu" />
            </GlassButtonGroupItem>
          </GlassMenuTrigger>
        </GlassButtonGroup>
        {/* `max-w-*`: a heading can be longer than a phone is wide. */}
        <GlassMenuContent align="end" className="blog-menu max-w-[calc(100vw-2rem)]">
          {links.map((link) => (
            <GlassMenuItem key={link.href} onSelect={() => void bridge.go(withBase(link.href))}>
              {link.label}
            </GlassMenuItem>
          ))}
          <GlassMenuItem onSelect={searchState.show}>
            <Icon name="search" />
            Search
          </GlassMenuItem>
          <GlassMenuSeparator />
          <GlassMenuGroup>
            <GlassMenuLabel>Appearance</GlassMenuLabel>
            <GlassMenuRadioGroup value={look} onValueChange={choose} aria-label="Appearance">
              {['Silk', 'Atlas', 'Ember'].map((label) => (
                <GlassMenuRadioItem key={label} value={label.toLowerCase()}>
                  <span aria-hidden="true" className={`look-sample sample-${label.toLowerCase()}`} />
                  {label}
                </GlassMenuRadioItem>
              ))}
            </GlassMenuRadioGroup>
          </GlassMenuGroup>
          <GlassMenuCheckboxItem checked={bead} onCheckedChange={setBead}>Cursor bubble</GlassMenuCheckboxItem>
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
