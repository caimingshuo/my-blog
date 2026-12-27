// Reading the blog's own lists: pure functions, for articles.data.ts.
//
// The list of articles is articles/index.md, written by hand:
//
//   ## AI & 技术
//   - [Title](./file.md) - *Dec 5, 2026* - one line on what the article is about
//
// and each article starts with its title and the date it was published:
//
//   # Title
//   *Published: December 5, 2026*
//
// Nothing is kept twice: these read both, and the pages are built from what they find.

export type Article = {
  /** Where the article lives, as VitePress names it in a data loader: "/articles/name" (cleanUrls) or "/articles/name.html". */
  url: string
  title: string
  /** The day it was published: 2026-12-05. */
  date: string
  /** The one line under the title in the list. */
  description: string
  /** The id of its section of the list. */
  category: string
  /** About how long it takes to read. */
  minutes: number
}

export type Category = { id: string; name: string }

/** The sections of the list, in the order they are written, and the lines of each. */
export function parseList(markdown: string): { name: string; lines: string[] }[] {
  const sections: { name: string; lines: string[] }[] = []
  let empty = true
  for (const raw of markdown.split('\n')) {
    const heading = /^##\s+(.+?)\s*$/.exec(raw)
    if (heading) {
      sections.push({ name: heading[1], lines: [] })
      empty = false
    } else if (empty) continue
    // Only the article lines matter; "[← Back to Home](../)" and the like are not articles.
    else if (/^- \[.+\]\(\.\/[^)]+\)/.test(raw)) sections[sections.length - 1].lines.push(raw)
  }
  return sections
}

const ENTRY = /^- \[(.+)\]\(\.\/([^)\s]+)\) - \*([^*]+?)\* - (.*)$/

/**
 * The articles of one section's lines. A line that is not shaped like the list's
 * is left out: a page is better without one card than with a broken one.
 * `ext` is what VitePress puts after a page's name in its address: nothing while
 * cleanUrls is on (this blog's setting), ".html" otherwise.
 */
export function parseEntries(lines: string[], categoryId: string, ext: string): Omit<Article, 'minutes'>[] {
  const found: Omit<Article, 'minutes'>[] = []
  for (const line of lines) {
    const entry = ENTRY.exec(line.trim())
    if (!entry) continue
    const [, title, file, published, description] = entry
    const date = dateOf(published)
    if (!date) continue
    found.push({ url: `/articles/${file.replace(/\.md$/, '')}${ext}`, title, date, description: description.trim(), category: categoryId })
  }
  return found
}

/** "December 5, 2026" or "Dec 5, 2026" → "2026-12-05"; null for anything else. */
export function dateOf(text: string): string | null {
  const date = new Date(text.trim())
  if (Number.isNaN(date.getTime())) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  // The day as it was written, whatever the clock of the machine that builds says.
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** How many minutes the article takes to read: about 400 Chinese characters or 200 Latin words a minute. */
export function minutesOf(markdown: string): number {
  const body = markdown
    .replace(/^(# |\*Published:).*/gm, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
  const characters = (body.match(/[\u3400-\u9fff]/g) ?? []).length
  const words = (body.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9_'-]+/g) ?? []).length
  return Math.max(1, Math.round(characters / 400 + words / 200))
}

/**
 * The whole list and the articles it names, newest first. `sources` are the articles'
 * own texts by the url VitePress gives them, for the reading time; an article whose
 * text is missing still gets its card. `ext` is as in parseEntries.
 */
export function collect(
  indexMarkdown: string,
  sources: Record<string, string>,
  ext: string,
): { categories: Category[]; articles: Article[] } {
  const categories: Category[] = []
  const articles: Article[] = []
  parseList(indexMarkdown).forEach((section, i) => {
    const id = `section-${i + 1}`
    categories.push({ id, name: section.name })
    for (const article of parseEntries(section.lines, id, ext)) {
      articles.push({ ...article, minutes: minutesOf(sources[article.url] ?? '') })
    }
  })
  // Keep the reading order from the index for essays published together.
  articles.sort((a, b) => b.date.localeCompare(a.date))
  return { categories, articles }
}

/** "2026-12-05" → "Dec 5, 2026". */
export function shortDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${names[month - 1]} ${day}, ${year}`
}

// The broad AI section has most of the archive. Give its essays narrower, linkable
// shelves. An unclassified article keeps its original section until it's assigned.
const shelves = [
  { id: 'systems', name: 'AI Infra', prefixes: ['ray-', 'roofline-', 'training-step-', 'flashattention-', 'fsdp-', 'fp-determinism-', 'dataloader-', 'multimodal-training-infra-', 'vllm-', 'sparse-moe-', 'muon-'] },
  { id: 'generation', name: '生成模型', prefixes: ['generative-svg-', 'diffusion-', 't2i-', 'perceptual-', 'vae-', 'flow-matching-', 'lcm-', 'vq-'] },
  { id: 'models', name: '大模型与多模态', prefixes: ['visual-prompt-', 'mha-', 'softmax-', 'rloo-', 'confidence-', 'dpo-', 'attention-sink-', 'vlm-', 'multimodal-data-', 'siglip-', 'unified-', 'multimodal-loss-', 'representation-', 'mrope-'] },
  { id: 'agents', name: 'Agent', prefixes: ['harness-', 'tool-use-', 'computer-using-', 'mcp-', 'world-model-', 'agent-', 'autoresearch-'] },
  { id: 'vision', name: '3D 视觉', prefixes: ['vggt-', 'light-stage-', 'soulx-'] },
]

export function articleTopics(categories: Category[], articles: Article[]) {
  const topics = new Map<string, Category>()
  for (const article of articles) {
    const slug = article.url.slice('/articles/'.length)
    const shelf = shelves.find(({ prefixes }) => prefixes.some((prefix) => slug.startsWith(prefix)))
    const category = shelf ?? categories.find(({ id }) => id === article.category)
    if (category) topics.set(article.url, category)
  }
  const used = new Set([...topics.values()].map(({ id }) => id))
  return { topics, options: [...shelves, ...categories].filter(({ id }) => used.has(id)) }
}
