import { useEffect, useRef, useState } from 'react'
import { getGlassEngine, stepSpring, type Spring } from '@/components/liquid-glass/engine'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { GlassLayer, type GlassOptics } from '@/components/liquid-glass/glass-layer'
import { useOutline, type Heading } from './bridge'

/** A section counts as being read once its heading has come this far down the window (VitePress's
 * scrollOffset, and a little under the bar). */
const REACHED = 128
/** The lens's edges on their way: the one that leads comes in fast, the one that trails follows slower, so it stretches as it goes. */
const LEAD = { omega: 34, zeta: 0.9 }
const TRAIL = { omega: 17, zeta: 0.8 }
/** Coming off its link as its place changes, and lying back down once it has come to rest. */
const RAISE = { omega: 22, zeta: 0.8 }
/** How much taller it is off its link, as a share of the link's height. */
const LIFT = 0.3
/** The light that rolls along its left edge: how tall, in px (its look is in custom.css). */
const GLINT = 40

const idOf = (link: string) => {
  try {
    return decodeURIComponent(link.slice(1))
  } catch {
    return link.slice(1)
  }
}

/**
 * The outline's highlight, a lens of liquid glass that travels from section to section as the
 * page is read, and to the link under the pointer, as the bar's does (nav.tsx). At rest it is
 * a flat translucent pill on its link. When its place changes it comes off the link as clear
 * glass, taller than it was, and travels as one body: its leading edge runs ahead and its
 * trailing edge follows, so that it stretches along the way, and a light rolls along its
 * left edge. Come to rest, it lies back down.
 *
 * The titles are left out of what it bends (`data-glass-skip` on them). The glass paints what
 * lies under it from the page, text included, and draws that picture again through its rim;
 * with the titles in it, the one it rested on was drawn twice, the second a little enlarged.
 * (The bar's links are the kit's own buttons, which it leaves out by itself.) What is left for
 * it to bend is the light behind the card.
 * It draws only while it moves. With reduced motion it changes its place without the travel.
 * Until it is first placed, and without WebGL2 or JavaScript, the link carries the highlight
 * itself (`bg-white/12`, which the list's `data-lens` turns off).
 */
function OutlineLens({ active }: { active: string | null }) {
  const lens = useRef<HTMLSpanElement>(null)
  const fill = useRef<HTMLSpanElement>(null)
  const glint = useRef<HTMLSpanElement>(null)
  // Kept from one section to the next: the highlight travels between them.
  const motion = useRef({ top: { x: 0, v: 0 } as Spring, bottom: { x: 0, v: 0 } as Spring, lift: { x: 0, v: 0 } as Spring, placed: false })
  // The lens's glass, between lying flat and lifted; the kit reads it on every frame it draws.
  const glass = useRef<GlassOptics>({ light: 0, refraction: 0, magnify: 0, dispersion: 0, clearBlur: 0, clearBlurEdge: 0, cursorLight: true, shadow: 0 })
  // The section being read, as it is now: the step reads it on every frame (it is set up once).
  const current = useRef<string | null>(active)
  current.current = active
  /** Asks for the lens to move, from outside the step. */
  const wake = useRef<() => void>(() => {})

  // Set up once: a second step, from an effect that ran again, would pull on the same springs
  // towards a section that is no longer the one being read.
  useEffect(() => {
    const el = lens.current
    const flat = fill.current
    const engine = getGlassEngine()
    const list = el?.parentElement
    if (!el || !flat || !list || !engine) return
    const { top, bottom, lift } = motion.current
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
      // The link it belongs on: the one under the pointer, else the section being read.
      const link = over ?? [...list.querySelectorAll<HTMLElement>('[data-outline-lens]')].find((a) => a.getAttribute('href') === current.current)
      const box = link?.getBoundingClientRect()
      if (!link || !box || box.height < 1) {
        // Nothing to lie on (above the first section): the lens is not there.
        el.style.visibility = 'hidden'
        motion.current.placed = false
        bound = null
        return false
      }
      const at = list.getBoundingClientRect()
      const to = box.top - at.top
      const edge = box.bottom - at.top
      if (!motion.current.placed) {
        top.x = to
        bottom.x = edge
        top.v = bottom.v = 0
        lift.x = lift.v = 0
        raised = false
        bound = link
      } else if (link !== bound) {
        bound = link
        raised = true
        from = (top.x + bottom.x) / 2
      }
      if (still) {
        top.x = to
        bottom.x = edge
        top.v = bottom.v = lift.v = 0
        lift.x = 0
      }
      // On its way down the lower edge leads; on its way up the upper one.
      const forward = (to + edge) / 2 > (top.x + bottom.x) / 2
      const a = still ? false : stepSpring(top, to, forward ? TRAIL : LEAD, dt)
      const b = still ? false : stepSpring(bottom, edge, forward ? LEAD : TRAIL, dt)
      // Nearly where it is going, it is already lying down: the last of the travel is the landing.
      if (!(a || b) || (Math.abs(top.x - to) < 1 && Math.abs(bottom.x - edge) < 1)) raised = false
      const c = still ? false : stepSpring(lift, raised ? 1 : 0, RAISE, dt)

      // How far it is off its link (0 to 1) is the lens: clear glass with light and bend, taller
      // and a little wider than the list; at 0 the glass draws nothing and the flat pill is the highlight.
      const k = Math.min(1, Math.max(0, lift.x))
      optics.light = k
      optics.refraction = 1.3 * k
      optics.magnify = 0.14 * k
      optics.dispersion = 0.15 * k
      optics.clearBlur = 0.25 * k
      optics.clearBlurEdge = 1.6 * k
      const width = at.width * (1 + 0.06 * k)
      const height = (bottom.x - top.x) * (1 + LIFT * k)
      el.style.transform = `translate(${((at.width - width) / 2).toFixed(2)}px, ${((top.x + bottom.x) / 2 - height / 2).toFixed(2)}px)`
      el.style.width = `${Math.max(0, width).toFixed(2)}px`
      el.style.height = `${height.toFixed(2)}px`
      flat.style.opacity = (1 - k).toFixed(3)
      // A light rolls along its left edge as it goes: from the end it left to the one it arrives on.
      const gone = Math.min(1, Math.max(0, ((top.x + bottom.x) / 2 - from) / ((to + edge) / 2 - from || 1)))
      const roll = forward ? gone : 1 - gone
      if (glint.current) {
        glint.current.style.transform = `translateY(${(roll * (height - GLINT)).toFixed(1)}px)`
        glint.current.style.opacity = (Math.sin(Math.PI * gone) * k).toFixed(3)
      }
      // It has moved over the page: the glass reads where it is now.
      el.dispatchEvent(new Event('glass-measure'))
      if (!motion.current.placed) {
        motion.current.placed = true
        // From now on the lens is the highlight: the link's own goes.
        list.dataset.lens = ''
        el.style.visibility = 'visible'
      }
      return a || b || c
    }
    const go = () => void engine.drive(step)
    wake.current = go

    const enter = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const link = (event.target as Element).closest<HTMLElement>('[data-outline-lens]')
      if (link && link !== over) {
        over = link
        go()
      }
    }
    const leave = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const link = (event.target as Element).closest<HTMLElement>('[data-outline-lens]')
      if (link && link === over && !link.contains(event.relatedTarget as Node | null)) {
        over = null
        go()
      }
    }
    // The list's own size changes (the window; a heading that wraps): the links move in it.
    const size = new ResizeObserver(go)
    size.observe(list)

    list.addEventListener('pointerover', enter)
    list.addEventListener('pointerout', leave)
    go()
    return () => {
      wake.current = () => {}
      size.disconnect()
      list.removeEventListener('pointerover', enter)
      list.removeEventListener('pointerout', leave)
    }
  }, [])

  // The section being read has changed: the lens travels.
  useEffect(() => {
    wake.current()
  }, [active])

  return (
    <span ref={lens} data-glass-host="" data-glass-skip="" aria-hidden="true" className="invisible absolute top-0 left-0 z-[-1] rounded-lg">
      <GlassLayer material="clear" tint={0.04} blur={0} swell={false} pull={false} optics={glass.current} />
      {/* The flat pill: the highlight while the lens lies on its link. */}
      <span ref={fill} aria-hidden="true" className="absolute inset-0 rounded-lg bg-white/12" />
      <span ref={glint} aria-hidden="true" className="outline-glint" />
    </span>
  )
}

/**
 * The sections of an article, beside it: a card of glass with "On this page" and its headings.
 * The links are links (VitePress follows them as it does any other, and brings the heading up
 * under the bar). The section being read is found from where the page is scrolled to. Under
 * 1280 px VitePress shows no aside, and the sections are in the bar's menu instead.
 */
export function GlassOutline({ outline: built }: { outline?: Heading[] }) {
  // Built with its page (`built`): shown there; in the browser the page is followed.
  const live = useOutline()
  const outline = import.meta.env.SSR ? (built ?? live) : live
  const nav = useRef<HTMLElement>(null)
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    if (!outline.length) return
    const ids = outline.map((heading) => idOf(heading.link))
    let frame = 0
    const read = () => {
      frame = 0
      // The last section whose heading has come up under the bar.
      let reached: string | null = null
      ids.forEach((id, i) => {
        const heading = document.getElementById(id)
        if (heading && heading.getBoundingClientRect().top <= REACHED) reached = outline[i].link
      })
      // At the end of the article the last section is being read, however little of it there was to scroll through.
      if (document.documentElement.scrollHeight - window.innerHeight - window.scrollY < 4) reached = outline[outline.length - 1].link
      setActive((was) => (was === reached ? was : reached))
    }
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(read)
    }
    window.addEventListener('scroll', ask, { passive: true })
    window.addEventListener('resize', ask)
    read()
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', ask)
      window.removeEventListener('resize', ask)
    }
  }, [outline])

  // Keep the current heading in view on a short laptop screen without scrolling
  // the article itself or pulling the menu away while a visitor is using it.
  useEffect(() => {
    const pane = nav.current?.closest<HTMLElement>('.aside-container')
    if (!pane || pane.matches(':hover, :focus-within')) return
    if (!active) {
      pane.scrollTop = 0
      return
    }
    const link = nav.current?.querySelector('[aria-current="location"]')
    if (!link) return
    const box = link.getBoundingClientRect()
    const edge = pane.getBoundingClientRect()
    if (box.bottom > edge.bottom - 20 || box.top < edge.top + 84)
      pane.scrollTop += box.top - edge.top - pane.clientHeight / 2
  }, [active, outline])

  if (!outline.length) return null
  const section = outline.findIndex((heading) => heading.link === active) + 1
  return (
    <>
      {/* Colour for the glass to bend: a light in the margin, where the card is (a plain element with
          gradients, the only kind the glass reads; where it is put is in custom.css). */}
      <span className="outline-lights" aria-hidden="true">
        <span className="outline-lights-in" />
      </span>
      <GlassCard className="outline-card relative rounded-2xl px-5 py-4" tint={0.42} blur={8}>
        <p className="outline-title" data-glass-skip="">
          On this page
          <span aria-hidden="true">{section || '–'} / {outline.length}</span>
        </p>
        {/* `isolate`: the lens lies behind the links and over the card's glass. */}
        <nav ref={nav} aria-label="Outline" className="relative isolate -mx-2">
          <OutlineLens active={active} />
          {outline.map((heading) => {
            const current = heading.link === active
            return (
              /* A heading written in Chinese is often longer than the column: whole on two lines
                 reads better than cut off with "…" (custom.css: `white-space: normal`). */
              <a
                key={heading.link}
                href={heading.link}
                data-outline-lens=""
                data-glass-skip=""
                aria-current={current ? 'location' : undefined}
                className={`outline-link relative block rounded-lg px-2 ${current ? 'bg-white/12 text-white [[data-lens]_&]:bg-transparent' : ''}`}
              >
                {heading.title}
              </a>
            )
          })}
        </nav>
      </GlassCard>
    </>
  )
}
