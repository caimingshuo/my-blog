import { useEffect, useRef, type ReactNode } from 'react'
import { SPRINGS, getGlassEngine, stepSpring, type Spring } from '@/components/liquid-glass/engine'
import type { GlassOptics } from '@/components/liquid-glass/glass-layer'

/**
 * A card of glass that moves under the pointer, as the kit's buttons do.
 *
 * The kit's own card holds still ("a card holds content, it is not a button"), and the
 * article cards here are links. So around each card this adds what the kit gives a button:
 * under the pointer it swells, each way on its own spring, so that it wobbles like a drop,
 * and it leans after the pointer, following it a few px across the card and swinging back
 * when the pointer leaves. The glass inside is the kit's, untouched: the card is moved
 * and that moves the glass with it.
 *
 * Nothing moves under a finger (there is no pointer hovering a touch screen), without
 * WebGL2, or with reduced motion.
 */

/** How far it swells under the pointer, each way. */
const HOVER = { x: 0.012, y: 0.02 }
/** How far it follows the pointer: at the card's edge it has come this many px. */
const REACH = 5
/** Following the pointer, close behind it. */
const LEAN = { omega: 22, zeta: 0.75 }

/**
 * The light of the article cards. The kit's card has none (a plain frosted face); with half
 * of it the rim, the bevel and the top reflection show, as on a tile of glass, and the rim
 * light leans to the cursor, so that each card answers where the pointer is. The text on
 * the card still reads: the face itself is as the kit made it.
 */
export const CARD_GLASS: GlassOptics = { light: 0.5, cursorLight: true }

export function Follow({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLLIElement>(null)

  useEffect(() => {
    const el = ref.current
    const engine = getGlassEngine()
    if (!el || !engine || matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const sx: Spring = { x: 1, v: 0 }
    const sy: Spring = { x: 1, v: 0 }
    const x: Spring = { x: 0, v: 0 }
    const y: Spring = { x: 0, v: 0 }
    let over = false
    let px = 0.5
    let py = 0.5

    const place = () => {
      // At rest the card is as it was: no transform of its own.
      if (sx.x === 1 && sy.x === 1 && x.x === 0 && y.x === 0) {
        el.style.removeProperty('transform')
        el.style.removeProperty('will-change')
        return
      }
      el.style.willChange = 'transform'
      el.style.transform = `translate(${x.x.toFixed(2)}px, ${y.x.toFixed(2)}px) scale(${sx.x.toFixed(4)}, ${sy.x.toFixed(4)})`
    }

    const step = (dt: number) => {
      const a = stepSpring(sx, over ? 1 + HOVER.x : 1, SPRINGS.hoverX, dt)
      const b = stepSpring(sy, over ? 1 + HOVER.y : 1, SPRINGS.hoverY, dt)
      const c = stepSpring(x, over ? (px - 0.5) * 2 * REACH : 0, LEAN, dt)
      const d = stepSpring(y, over ? (py - 0.5) * 2 * REACH : 0, LEAN, dt)
      // Drawn on the last frame too, where each spring is exactly where it was going.
      place()
      return a || b || c || d
    }
    const go = () => void engine.drive(step)

    const enter = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      over = true
      go()
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      // Where in the card the pointer is, as a share of its width and height.
      const box = el.getBoundingClientRect()
      px = (event.clientX - box.left) / Math.max(1, box.width)
      py = (event.clientY - box.top) / Math.max(1, box.height)
      if (!over) {
        over = true
        px = py = 0.5
      }
      go()
    }
    const leave = () => {
      over = false
      px = py = 0.5
      go()
    }

    el.addEventListener('pointerenter', enter)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('pointercancel', leave)
    return () => {
      el.removeEventListener('pointerenter', enter)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
      el.removeEventListener('pointercancel', leave)
    }
  }, [])

  return (
    <li ref={ref} className={`relative ${className}`}>
      {children}
    </li>
  )
}
