import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitepress'

/** Where the site is served from (GitHub Pages, a project site). */
const base = '/my-blog/'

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
        // again by itself on the next page.
        disableQueryPersistence: true
      }
    }
  },
  
  head: [
    // The dot the bar's name begins with (the head is not given the site's base by itself).
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#0a0a0a' }],
    ['meta', { name: 'viewport', content: 'width=device-width, initial-scale=1.0' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    // The site is dark and has no appearance switch (appearance: false). The liquid glass kit's
    // dark styles answer to this attribute (theme/glass/glass.css), popups included, as they
    // open at the end of <body>. Set before the first paint, so nothing flashes light.
    ['script', {}, "document.documentElement.dataset.theme = 'dark'"]
  ],
  
  base,
  
  appearance: false,
  
  markdown: {
    lineNumbers: true,
    // The sections of each page (its headings), for "On this page" beside an article and for the
    // bar's menu on a narrow screen. Without this they are left out of the page's data: the site
    // has no sidebar, and that is the only thing VitePress keeps them for by itself.
    headers: true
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
