/// <reference types="vite/client" />

// VitePress builds this site; it names these two modules itself.
// The full-text search index that VitePress makes for its own search box.
declare module '@localSearchIndex' {
  const index: Record<string, () => Promise<{ default: string }>>
  export default index
}

// The islands are React components, mounted from Vue by ReactIsland.vue.
declare module '*.tsx' {
  import type { ComponentType } from 'react'
  const component: ComponentType<Record<string, unknown>>
  export default component
}
