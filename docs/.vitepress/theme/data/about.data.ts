import { createContentLoader } from 'vitepress'

/**
 * Who writes the blog, read from the About page while the site is built, so that the home
 * page can introduce the writer without a second copy to keep up. docs/about.md keeps
 * its shape:
 *
 *   **Mingshuo Cai (蔡明硕)**
 *
 *   Master's Student in Computer Graphics @ Nanjing University
 *   B.Eng. in Artificial Intelligence @ Xidian University (Top 1%)
 *
 *   **Research Interests:**
 *   Unified Multimodal Generation & Understanding · Generative Models · …
 *
 *   **Connect:** [Email](mailto:…) · [Homepage](https://…) · …
 *
 *   import { data } from '../data/about.data'
 */
export type Profile = {
  name: string
  /** A line each: the degrees and where they were taken. */
  degrees: string[]
  /** What the writer works on, as the page writes it. */
  research: string
  links: { label: string; href: string }[]
}

declare const data: Profile
export { data }

const empty: Profile = { name: '', degrees: [], research: '', links: [] }
/** A line that is only a bold name or label: `**Mingshuo Cai (蔡明硕)**`. */
const bold = (line: string) => /^\*\*([^*]+)\*\*\s*$/.exec(line)?.[1]

export default createContentLoader('about.md', {
  includeSrc: true,
  transform(pages): Profile {
    const lines = (pages[0]?.src ?? '').split('\n').map((line) => line.trim())
    const nameAt = lines.findIndex((line) => bold(line))
    if (nameAt < 0) return empty

    // The lines under the name, down to the first empty one after them (the name stands
    // on a line of its own, with an empty line between it and them).
    const below = lines.slice(nameAt + 1)
    const first = below.findIndex(Boolean)
    const last = below.findIndex((line, i) => i > first && !line)
    const degrees = first < 0 ? [] : below.slice(first, last < 0 ? undefined : last)
    const under = (label: string) => {
      const at = lines.findIndex((line) => bold(line) === label)
      return at < 0 ? '' : (lines.slice(at + 1).find(Boolean) ?? '')
    }
    const connect = lines.find((line) => line.startsWith('**Connect:**')) ?? ''
    return {
      name: bold(lines[nameAt]) ?? '',
      degrees,
      research: under('Research Interests:'),
      links: [...connect.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)].map(([, label, href]) => ({ label, href })),
    }
  },
})
