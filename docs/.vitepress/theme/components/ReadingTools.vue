<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount, ref } from 'vue'
import { withBase } from 'vitepress'

defineProps<{ minutes: number }>()

const tools = ref<HTMLElement>()
const progress = ref<HTMLElement>()
const viewer = ref<HTMLDialogElement>()
const figure = ref<HTMLImageElement>()
const zoom = ref(false)
const size = ref(0)
const sizeKey = 'blog:reading-size'
let article: HTMLElement | null = null
let resize: ResizeObserver | undefined
let fitFrame = 0
let progressFrame = 0
let sheet: HTMLLinkElement | undefined
let cancelLanding: (() => void) | undefined

// VitePress calculates its hash offset before KaTeX, the saved reading size
// and diagrams settle. Follow that heading only until the reader takes over.
function holdHeading() {
  if (!location.hash || !article) return
  const hash = location.hash
  let heading: HTMLElement | null
  try { heading = document.getElementById(decodeURIComponent(hash.slice(1))) }
  catch { return }
  if (!heading || !article.contains(heading)) return
  const controller = new AbortController()
  const watch = new ResizeObserver(() => {
    if (!heading?.isConnected || location.hash !== hash) return cancel()
    const top = heading.getBoundingClientRect().top + parseFloat(getComputedStyle(heading).paddingTop)
    if (Math.abs(top - 112) > 1) window.scrollBy({ top: top - 112, behavior: 'instant' })
  })
  function cancel() {
    controller.abort()
    watch.disconnect()
    clearTimeout(timer)
  }
  const timer = window.setTimeout(cancel, 3000)
  for (const event of ['wheel', 'keydown', 'pointerdown', 'touchstart', 'hashchange']) {
    window.addEventListener(event, cancel, { passive: true, signal: controller.signal })
  }
  watch.observe(article)
  cancelLanding = cancel
}

function setSize(value: number) {
  if (!article || ![-1, 0, 1, 2].includes(value)) return
  size.value = value
  article.style.setProperty('--reading-step', String(value))
  fitSoon()
  try { localStorage.setItem(sizeKey, String(value)) } catch { /* Private browsing */ }
}

// Take the whole column into account before shrinking a line. Read all widths together
// so an article with many displays needs a single layout pass per measurement.
function fit() {
  if (!article) return
  const formulas = [...article.querySelectorAll<HTMLElement>('.katex-display > .katex')]
  for (const math of formulas) math.style.fontSize = ''
  const ratios = formulas.map(math => math.parentElement!.clientWidth / math.scrollWidth)
  formulas.forEach((math, i) => {
    if (ratios[i] < 1) {
      math.style.fontSize = `calc(var(--formula-size) * ${Math.max(.7, ratios[i] * .995).toFixed(3)})`
    }
  })
  const scrollable = [...article.querySelectorAll<HTMLElement>('table, .katex-display')]
  const overflows = scrollable.map(el => el.scrollWidth > el.clientWidth + 1)
  scrollable.forEach((el, i) => {
    if (overflows[i]) el.tabIndex = 0
    else el.removeAttribute('tabindex')
  })
  updateProgress()
}
function fitSoon() {
  cancelAnimationFrame(fitFrame)
  fitFrame = requestAnimationFrame(fit)
}

function updateProgress() {
  progressFrame = 0
  if (!article || !progress.value) return
  const end = article.getBoundingClientRect().bottom + window.scrollY - window.innerHeight
  const part = end > 0 ? Math.min(1, Math.max(0, window.scrollY / end)) : 1
  progress.value.style.transform = `scaleX(${part})`
}
function scroll() {
  if (!progressFrame) progressFrame = requestAnimationFrame(updateProgress)
}

function expand(event: MouseEvent | KeyboardEvent) {
  if (!(event.target instanceof HTMLImageElement) || !event.target.hasAttribute('data-expand')) return
  if (event instanceof KeyboardEvent && !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  figure.value = event.target
  zoom.value = false
  viewer.value?.showModal()
}

onMounted(async () => {
  await nextTick()
  article = tools.value?.parentElement?.querySelector<HTMLElement>('.vp-doc') ?? null
  if (!article) return
  // transformHead links KaTeX on a direct visit. An in-app navigation from the index
  // can bring the same markup without its stylesheet.
  if (article.querySelector('.katex')) {
    const url = withBase('/katex/katex.min.css')
    const existing = document.head.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${url}"]`)
    sheet = existing ?? document.createElement('link')
    sheet.addEventListener('load', fitSoon)
    if (!existing) {
      sheet.rel = 'stylesheet'
      sheet.href = url
      document.head.append(sheet)
    }
  }
  try {
    const value = localStorage.getItem(sizeKey)
    if (value) setSize(Number(value))
  } catch { /* Keep the default. */ }
  for (const img of article.querySelectorAll<HTMLImageElement>('p > img:only-child')) {
    if (img.alt && img.parentElement) img.parentElement.dataset.caption = img.alt
    img.setAttribute('data-expand', '')
    img.setAttribute('role', 'button')
    img.setAttribute('aria-label', `Enlarge diagram · ${img.alt}`)
    img.setAttribute('aria-haspopup', 'dialog')
    img.tabIndex = 0
  }
  article.addEventListener('click', expand)
  article.addEventListener('keydown', expand)
  resize = new ResizeObserver(scroll)
  resize.observe(article)
  holdHeading()
  window.addEventListener('scroll', scroll, { passive: true })
  window.addEventListener('resize', fitSoon)
  document.fonts?.addEventListener('loadingdone', fitSoon)
  fitSoon()
})

onBeforeUnmount(() => {
  article?.removeEventListener('click', expand)
  article?.removeEventListener('keydown', expand)
  cancelLanding?.()
  resize?.disconnect()
  sheet?.removeEventListener('load', fitSoon)
  document.fonts?.removeEventListener('loadingdone', fitSoon)
  window.removeEventListener('scroll', scroll)
  window.removeEventListener('resize', fitSoon)
  cancelAnimationFrame(progressFrame)
  cancelAnimationFrame(fitFrame)
})
</script>

<template>
  <div ref="tools" class="reading-tools">
    <div ref="progress" class="reading-progress" aria-hidden="true" />
    <a :href="withBase('/articles/')">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
      Articles
    </a>
    <span>{{ minutes }} min read</span>
    <div role="group" aria-label="Text size" class="reading-size">
      <button aria-label="Decrease text size" :disabled="size <= -1" @click="setSize(size - 1)">A−</button>
      <button aria-label="Increase text size" :disabled="size >= 2" @click="setSize(size + 1)">A+</button>
    </div>
    <dialog ref="viewer" aria-label="Diagram viewer" class="reading-viewer" @click.self="viewer?.close()">
      <div v-if="figure" class="reading-figure">
        <div class="reading-caption">
          <span>{{ figure.alt }}</span>
          <button :aria-pressed="zoom" @click="zoom = !zoom">{{ zoom ? 'Fit' : 'Zoom' }}</button>
          <button aria-label="Close diagram" @click="viewer?.close()">×</button>
        </div>
        <div class="reading-canvas" tabindex="0" :class="{ enlarged: zoom }">
          <img :src="figure.src" :alt="figure.alt" @click="zoom = !zoom">
        </div>
      </div>
    </dialog>
  </div>
</template>
