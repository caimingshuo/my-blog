import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import './custom.css'
import './glass/glass.css'
import GlassHello from './components/GlassHello.vue'

export default {
  extends: DefaultTheme,
  enhanceApp({ app, router, siteData }) {
    app.component('GlassHello', GlassHello)
  }
} as Theme
