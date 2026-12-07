import { useEffect, useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()
let mounting: Promise<void> | null = null

/** The field's code (the kit's search, the full-text index reader) comes with its first use. */
function mount() {
  mounting ??= import('./search')
    .then((module) => module.mountSearch())
    .catch((error: unknown) => {
      mounting = null // the next time asks again
      throw error
    })
}

/**
 * Whether the search is open. The bar that asks for the field and the field itself are
 * two islands, so they meet here: the bar and the menu call `show`, the field reads it.
 */
export const searchState = {
  show() {
    void mount()
    if (open) return
    open = true
    for (const listen of listeners) listen()
  },
  hide() {
    if (!open) return
    open = false
    for (const listen of listeners) listen()
  },
  subscribe(listen: () => void) {
    listeners.add(listen)
    return () => {
      listeners.delete(listen)
    }
  },
}

export function useSearchOpen(): boolean {
  return useSyncExternalStore(searchState.subscribe, () => open, () => open)
}

const typingIn = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')

/**
 * ⌘K, Ctrl+K and "/" ask for the search from anywhere on the page. Called by an island that is
 * on every page. The keys are taken as they come into the window and are not passed on:
 * VitePress's own search box listens for the same ones (its button in the bar is hidden, its
 * listener is not), and would open on top of this one.
 */
export function useSearchKeys() {
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const plain = !event.altKey
      const asks =
        ((event.metaKey || event.ctrlKey) && plain && event.key.toLowerCase() === 'k') ||
        (event.key === '/' && plain && !event.metaKey && !event.ctrlKey && !typingIn(event.target))
      if (!asks) return
      event.preventDefault()
      event.stopPropagation()
      searchState.show()
    }
    window.addEventListener('keydown', down, true)
    return () => window.removeEventListener('keydown', down, true)
  }, [])
}
