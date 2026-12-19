import { createElement, useEffect, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { getGlassEngine, stepSpring, type Spring } from '@/components/liquid-glass/engine'
import { GlassLayer, type GlassOptics } from '@/components/liquid-glass/glass-layer'

/**
 * A bead of liquid glass that follows the pointer, on every page, unless the visitor turns it
 * off: the switch is an item of the bar's menu (nav.tsx), and what was chosen is remembered.
 *
 * The kit has glass that swells, stretches and slides under the pointer, but none that
 * travels with it; its layer (GlassLayer) is exported, so the bead is a host of our own
 * around one. It is real glass: as it goes it bends whatever is under it, the title, the
 * lights, the text of a card (the kit paints the page behind, other glass included, afresh
 * whenever the bead has moved over it).
 *
 * It follows a little behind the pointer and swings into place, stretches along its speed
 * and thins across it, is squashed by a press, and, left alone for a moment, draws in to
 * a small bead so that it does not sit over what is being read. It is over the page and
 * under the glass controls (custom.css): moved onto a button or the bar, it goes under
 * them, and the control answers the pointer itself.
 *
 * The kit's own glass is left alone, and while the bead is still nothing happens: no frame
 * is asked for. It is drawn on the engine's frame, ahead of the glass it moves past.
 */

/** Its diameter while the pointer moves, in px. */
const SIZE = 42
/** Left alone this long (s), it draws in to this share of its size. */
const REST_AFTER = 0.75
const REST = 0.26

/** Behind the pointer a moment, and swinging into place without a bounce. */
const FOLLOW = { omega: 24, zeta: 0.72 }
/** Coming in under the pointer, and going out as it leaves the page. */
const SHOW = { omega: 26, zeta: 0.7 }
/** Drawing in to rest, and out again at the first movement. */
const SETTLE = { omega: 16, zeta: 0.8 }
/** Pressed, it is squashed a little; let go, it springs back with a wobble. */
const PRESS = { omega: 22, zeta: 0.45 }

/** How far it stretches with its speed: this much at FAST (px/s) along the way it goes, and half as much thinner across it. */
const FAST = 2400
const STRETCH = 0.16

/**
 * The bead's glass. A dome (the kit's bezel, nearly as deep as a dome is): clear in the
 * middle, where it magnifies a little, and bending what is under it at its rim. No frost,
 * and the faintest white veil, so that what it passes over still reads. Its light is its
 * own and does not lean to the cursor: the cursor is at its centre.
 */
const OPTICS: GlassOptics = {
  bendMode: 'bezel',
  bendDepth: 0.8,
  refraction: 0.7,
  zoom: 1.12,
  dispersion: 0.25,
  rimShine: 1,
  reflection: 1.4,
  inner: 0.5,
  cursorLight: false,
  shadow: 0.5,
  shadowSoftness: 1.2,
  dark: { tintColor: '#ffffff', tint: 0.05 },
}
const TINT = 0.05

function Bead() {
  const shell = useRef<HTMLDivElement>(null)
  const glass = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const outer = shell.current
    const host = glass.current
    const engine = getGlassEngine()
    if (!outer || !host || !engine) return

    const x: Spring = { x: 0, v: 0 }
    const y: Spring = { x: 0, v: 0 }
    const size: Spring = { x: 0, v: 0 }
    const rest: Spring = { x: 1, v: 0 }
    const press: Spring = { x: 0, v: 0 }
    let tx = 0
    let ty = 0
    let shown = false
    let awake = true
    let down = false
    let restIn = 0

    const place = () => {
      // Shown from its first frame; gone only once it has shrunk away.
      if (shown) outer.dataset.shown = ''
      else if (size.x < 0.01) delete outer.dataset.shown
      const speed = Math.hypot(x.v, y.v)
      const along = Math.min(1, speed / FAST) * STRETCH
      // Most of the way it goes, a little of the other: the stretch turns with its direction.
      const shareX = speed > 1 ? (x.v * x.v) / (speed * speed) : 0
      const sx = 1 + along * shareX - along * 0.5 * (1 - shareX)
      const sy = 1 + along * (1 - shareX) - along * 0.5 * shareX
      const scale = Math.max(0, size.x) * rest.x * (1 - 0.1 * press.x)
      outer.style.transform = `translate3d(${(x.x - SIZE / 2).toFixed(2)}px, ${(y.x - SIZE / 2).toFixed(2)}px, 0) scale(${(sx * scale).toFixed(4)}, ${(sy * scale).toFixed(4)})`
      // It has moved over the page: the glass reads where it is now.
      host.dispatchEvent(new Event('glass-measure'))
    }

    const step = (dt: number) => {
      const a = stepSpring(x, tx, FOLLOW, dt)
      const b = stepSpring(y, ty, FOLLOW, dt)
      const c = stepSpring(size, shown ? 1 : 0, SHOW, dt)
      const d = stepSpring(press, down ? 1 : 0, PRESS, dt)
      const e = stepSpring(rest, shown && !awake ? REST : 1, SETTLE, dt)
      // Drawn on the last frame too, where each spring is exactly where it was going.
      place()
      return a || b || c || d || e
    }
    const go = () => void engine.drive(step)

    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      if (document.documentElement.classList.contains('search-open') ||
          (event.target instanceof Element && event.target.closest('.vp-doc, .blog-menu, .reading-tools, [role="dialog"], dialog'))) {
        if (shown) hide()
        return
      }
      if (!shown) {
        // It comes in where the pointer is, not from where it last went out.
        x.x = event.clientX
        y.x = event.clientY
        shown = true
      }
      tx = event.clientX
      ty = event.clientY
      awake = true
      clearTimeout(restIn)
      restIn = window.setTimeout(() => {
        awake = false
        go()
      }, REST_AFTER * 1000)
      go()
    }
    const hide = () => {
      down = false
      shown = false
      clearTimeout(restIn)
      go()
    }
    const lower = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return
      if (!shown) return
      down = true
      go()
    }
    const raise = () => {
      if (!down) return
      down = false
      go()
    }

    window.addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', hide)
    window.addEventListener('pointerdown', lower, true)
    window.addEventListener('pointerup', raise, true)
    window.addEventListener('pointercancel', raise, true)
    window.addEventListener('blur', hide)
    return () => {
      clearTimeout(restIn)
      window.removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', hide)
      window.removeEventListener('pointerdown', lower, true)
      window.removeEventListener('pointerup', raise, true)
      window.removeEventListener('pointercancel', raise, true)
      window.removeEventListener('blur', hide)
    }
  }, [])

  return (
    <div ref={shell} className="bead" data-glass-skip="" aria-hidden="true">
      {/* Left out of what every other glass bends (`data-glass-skip`): a card that drew again
          while the bead was over it would show a still of the bead in its own face. */}
      <div ref={glass} data-glass-host="" className="size-[42px] rounded-full">
        <GlassLayer material="clear" tint={TINT} blur={0} swell={false} pull={false} optics={OPTICS} />
      </div>
    </div>
  )
}

let root: Root | null = null

/**
 * Puts the bead on the page: an island of its own at the end of <body>, over the page and
 * under the bar. Nothing comes of it without WebGL2, with a pointer that is not a mouse's,
 * or when the visitor has asked for less movement.
 */
export function mountBead(): () => void {
  if (root) return () => {}
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {}
  const host = document.createElement('div')
  host.dataset.glassIsland = ''
  document.body.append(host)
  root = createRoot(host)
  root.render(createElement(Bead))
  return () => {
    root?.unmount()
    root = null
    host.remove()
  }
}

/** Whether the bead is there for a visitor who has not said. */
export const BEAD_BY_DEFAULT = true
/** What was chosen is kept under this name in the browser's storage. */
const KEY = 'blog.bead'

function asked(): boolean | null {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'off' ? false : saved === 'on' ? true : null
  } catch {
    // The storage may be refused: nothing was said, then.
    return null
  }
}

let off: (() => void) | null = null
const listening = new Set<(on: boolean) => void>()

/** Whether the bead is on now. */
export function beadOn(): boolean {
  return asked() ?? BEAD_BY_DEFAULT
}

/** Turns the bead on or off, now and on the pages that follow. */
export function setBead(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Not remembered: it holds for this page.
  }
  if (on) off ??= mountBead()
  else {
    off?.()
    off = null
  }
  for (const tell of listening) tell(on)
}

/**
 * Tells `tell` whether the bead is on, now and each time it is turned, and puts the bead on the
 * page if it is. The bar calls this (it is on every page). What it returns stops the telling.
 */
export function followBead(tell: (on: boolean) => void): () => void {
  listening.add(tell)
  tell(beadOn())
  if (beadOn()) off ??= mountBead()
  return () => {
    listening.delete(tell)
  }
}
