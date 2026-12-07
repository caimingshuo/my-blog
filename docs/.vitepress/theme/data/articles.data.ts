import { createContentLoader } from 'vitepress'
import { collect, type Article, type Category } from './articles'

/**
 * Every article of the blog, read while it is built: its section of the list, its
 * title, its date, the line written under it and how long it takes to read.
 *
 *   import { data } from '../data/articles.data'
 */
export type Articles = { categories: Category[]; articles: Article[] }

declare const data: Articles
export { data }

export default createContentLoader('articles/*.md', {
  includeSrc: true,
  transform(pages): Articles {
    // The list itself is one of the pages the pattern finds.
    const list = pages.find((page) => page.url === '/articles/')
    const sources: Record<string, string> = {}
    for (const page of pages) sources[page.url] = page.src ?? ''
    // The address the cards link to is the one VitePress gives the page (cleanUrls is on:
    // "/articles/name", not "/articles/name.html"; the list itself, "/articles/", tells nothing).
    const ext = pages.some((page) => page.url.endsWith('.html')) ? '.html' : ''
    return collect(list?.src ?? '', sources, ext)
  },
})
