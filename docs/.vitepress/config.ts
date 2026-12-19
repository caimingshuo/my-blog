import { searchTokens } from './theme/data/searchTokens'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import katex from 'katex'
import math from 'markdown-it-math/no-default-renderer'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitepress'
import type { LocalSearchOptions } from 'vitepress'

/** Where the site is served from (GitHub Pages, a project site). */
const base = '/my-blog/'

/**
 * Formulas are LaTeX, between `$…$` and `$$…$$`, rendered by KaTeX while the site is built:
 * the browser is sent the result, and no KaTeX. A formula that does not parse stops the
 * build, so that a broken one is not published.
 */
const tex = (source: string, displayMode: boolean) => katex.renderToString(source, { displayMode, throwOnError: true })

/** A page's formulas as they were written, each in code. The search index keeps a page's HTML;
 * rendered, a formula is a tree of spans with the same thing in it twice (for MathML, and to be
 * seen), and the index would grow several times over. */
function formulasAsSource(src: string): string {
  return src.replace(/^[ \t]*\$\$[ \t]*\n([\s\S]*?)\n[ \t]*\$\$[ \t]*$/gm, '\n```tex\n$1\n```\n').replace(/\$([^$\n]+?)\$/g, (_, formula: string) => `\`${formula}\``)
}

/** Whether a page has a formula in what it says (a piece of code may hold a dollar sign). */
function hasFormulas(file: string): boolean {
  let source: string
  try {
    source = readFileSync(file, 'utf-8')
  } catch {
    // No such page file (the 404 page is made from nothing): no formula either.
    return false
  }
  const prose = source.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]+`/g, '')
  return /\$\$|\$[^$\n]+\$/.test(prose)
}

type Search = LocalSearchOptions & {
  /** What VitePress's own local search calls for the HTML of a page (1.6). */
  _render: (src: string, env: { frontmatter?: { search?: boolean } }, md: { render: (src: string, env: unknown) => string }) => string
}

const search: Search = {
  disableQueryPersistence: true,
  miniSearch: { options: { tokenize: searchTokens } },
  _render: (src, env, md) => (env.frontmatter?.search === false ? '' : md.render(formulasAsSource(src), env))
}

/** This file's folder (the config is loaded as an ES module: there is no `__dirname`). */
const here = path.dirname(fileURLToPath(import.meta.url))

/**
 * The default theme's styles go into a cascade layer of their own, the lowest of all.
 * They are a reset as much as a theme (`button { padding: 0 }`, `p { margin: 0 }`), and
 * styles outside the layers always win over styles inside one: left as they are, nothing
 * layered could style a button on this site. In the layer they still lay out every page,
 * while custom.css (outside the layers) and the glass islands' Tailwind utilities (in the
 * layers above) each win where they say something.
 */
function vitepressStylesInALayer(): Plugin {
  const theme = /\/node_modules\/vitepress\/dist\/client\/theme-default\/styles\/.*\.css$/
  return {
    name: 'blog:vitepress-in-a-layer',
    enforce: 'pre',
    transform(code, id) {
      if (!theme.test(id)) return null
      return { code: `@layer vitepress, theme, base, components, utilities;\n@layer vitepress {\n${code}\n}\n`, map: null }
    }
  }
}

export default defineConfig({
  lang: 'zh-CN',
  title: "Mingshuo's Blog",
  description: '技术、思考与生活记录',
  
  themeConfig: {
    nav: [
      { text: 'Home', link: '/' },
      { text: 'Articles', link: '/articles/' },
      { text: 'About', link: '/about' }
    ],
    
    sidebar: false,
    

    
    footer: {
      message: 'Built with VitePress',
      copyright: 'Copyright © 2025–2026 Mingshuo'
    },
    
    search: {
      provider: 'local',
      options: {
        // VitePress makes the full-text index the glass search reads (components/glass/search.tsx).
        // Its own box is not used: this keeps it from keeping what was typed, and so from opening
        // again by itself on the next page. A formula goes into the index as it was written.
        ...search
      }
    }
  },
  
  head: [
    // The dot the bar's name begins with (the head is not given the site's base by itself).
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#0a0a0a' }],
    ['meta', { name: 'color-scheme', content: 'dark' }],
    // The site is dark and has no appearance switch (appearance: false). The liquid glass kit's
    // dark styles answer to this attribute (theme/glass/glass.css), popups included, as they
    // open at the end of <body>. Set before the first paint, so nothing flashes light.
    ['script', {}, `document.documentElement.dataset.theme = 'dark'
      try {
        const look = new URLSearchParams(location.search).get('look') || localStorage.getItem('blog.look')
        if (['silk', 'atlas', 'ember'].includes(look)) document.documentElement.dataset.look = look
      } catch {}`]
  ],
  
  base,
  
  appearance: false,
  // Each article can contain hundreds of KB of rendered formulas.
  router: { prefetchLinks: false },
  
  markdown: {
    lineNumbers: true,
    // The sections of each page (its headings), for "On this page" beside an article and for the
    // bar's menu on a narrow screen. Without this they are left out of the page's data: the site
    // has no sidebar, and that is the only thing VitePress keeps them for by itself.
    headers: true,
    config(md) {
      md.use(math, {
        inlineDelimiters: '$',
        // As in TeX, no space just inside the dollars of an inline formula: a price in prose
        // ("$5") is then never taken for one.
        inlineRenderer: (source) => tex(source, false),
        blockRenderer: (source) => tex(source, true)
      })
    }
  },

  transformHead({ pageData }) {
    if (pageData.relativePath === 'index.md') {
      return [['link', { rel: 'preload', as: 'font', type: 'font/woff2', href: `${base}type/great-vibes-latin-400-normal.woff2`, crossorigin: '' }]]
    }
    // KaTeX's stylesheet, with its fonts, is in public/katex (copied from the package): it is
    // linked on the pages that have a formula, and on no other.
    const file = path.join(here, '..', pageData.relativePath)
    if (pageData.relativePath.endsWith('.md') && hasFormulas(file)) {
      return [['link', { rel: 'stylesheet', href: `${base}katex/katex.min.css` }]]
    }
  },
  
  lastUpdated: true,
  
  cleanUrls: true,

  // A link to a heading leaves its text this far below the top of the window: the glass bar's
  // 64 px, the 24 px a heading keeps above its own text, and 24 px between the two. (VitePress's
  // own 134 px is for its bar and the second one under it.)
  scrollOffset: 112,

  // The liquid glass kit is React styled with Tailwind, and imports through "@".
  vite: {
    plugins: [vitepressStylesInALayer(), react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./theme', import.meta.url)) }
    }
  }
})
