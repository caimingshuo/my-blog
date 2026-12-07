/* What VitePress gives the theme at build time and types no further: the full-text index of
   every page, which its own search box reads (and the glass search with it: glass/search.tsx). */
declare module '@localSearchIndex' {
  const indexes: Record<string, () => Promise<{ default: string }>>
  export default indexes
}
