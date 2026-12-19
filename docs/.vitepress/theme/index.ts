import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import './custom.css'
import './glass/glass.css'
import './glass/discovery.css'
import './glass/reading.css'
import './glass/looks.css'
import './glass/archive.css'
import './glass/front.css'
import GlassLayout from './components/GlassLayout.vue'
import GlassHome from './components/GlassHome.vue'
import GlassList from './components/GlassList.vue'

export default {
  extends: DefaultTheme,
  // The default theme's layout, with the glass on every page.
  Layout: GlassLayout,
  enhanceApp({ app, router, siteData }) {
    // Pages drawn by the theme: `layout: glass-home` / `layout: glass-list` in a page's frontmatter.
    app.component('GlassHome', GlassHome)
    app.component('GlassList', GlassList)
  }
} as Theme
