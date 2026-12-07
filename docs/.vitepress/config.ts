import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitepress'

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
      provider: 'local'
    }
  },
  
  head: [
    ['link', { rel: 'icon', href: '/favicon.ico' }],
    ['meta', { name: 'theme-color', content: '#0a0a0a' }],
    ['meta', { name: 'viewport', content: 'width=device-width, initial-scale=1.0' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    // The site is dark and has no appearance switch (appearance: false). The liquid glass kit's
    // dark styles answer to this attribute (theme/glass/glass.css), popups included, as they
    // open at the end of <body>. Set before the first paint, so nothing flashes light.
    ['script', {}, "document.documentElement.dataset.theme = 'dark'"]
  ],
  
  base: '/my-blog/',
  
  appearance: false,
  
  markdown: {
    lineNumbers: true
  },
  
  lastUpdated: true,
  
  cleanUrls: true,

  // The liquid glass kit is React styled with Tailwind, and imports through "@".
  vite: {
    plugins: [vitepressStylesInALayer(), react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./theme', import.meta.url)) }
    }
  }
})
