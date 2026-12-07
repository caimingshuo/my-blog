import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import './custom.css'
import './glass/glass.css'
import GlassLayout from './components/GlassLayout.vue'
import GlassHello from './components/GlassHello.vue'

export default {
  extends: DefaultTheme,
  // The default theme's layout, with the glass on every page.
  Layout: GlassLayout,
  enhanceApp({ app, router, siteData }) {
    app.component('GlassHello', GlassHello) // scratch, for docs/glass-test.md
  }
} as Theme
