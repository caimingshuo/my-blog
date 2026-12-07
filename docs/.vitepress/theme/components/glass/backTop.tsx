import { useSyncExternalStore } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { Icon } from './Icon'

let far = false
const listeners = new Set<() => void>()

const read = () => {
  const next = window.scrollY > window.innerHeight * 0.8
  if (next === far) return
  far = next
  for (const listen of listeners) listen()
}

function subscribe(listen: () => void) {
  if (!listeners.size) {
    read()
    window.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', read)
  }
  listeners.add(listen)
  return () => {
    listeners.delete(listen)
    if (!listeners.size) {
      window.removeEventListener('scroll', read)
      window.removeEventListener('resize', read)
    }
  }
}

/** Whether the page is scrolled past its first screen. */
function useFarDown(): boolean {
  return useSyncExternalStore(subscribe, () => far, () => false)
}

/** A floating way back to the top of a long page, once the top is out of sight. */
export function GlassBackTop() {
  if (!useFarDown()) return null
  return (
    <GlassButton
      size="lg"
      aria-label="Back to top"
      className="fixed right-5 bottom-5 z-40 w-12 !px-0 sm:right-8 sm:bottom-8"
      onClick={() => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}
    >
      <Icon name="arrow-up" />
    </GlassButton>
  )
}
