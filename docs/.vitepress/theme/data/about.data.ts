import { createContentLoader } from 'vitepress'

// The footer uses the name and contact links from the public profile.
export type Profile = {
  name: string
  links: { label: string; href: string }[]
}

declare const data: Profile
export { data }

export default createContentLoader('about.md', {
  includeSrc: true,
  transform(pages): Profile {
    const lines = (pages[0]?.src ?? '').split('\n').map((line) => line.trim())
    const heading = lines.find(line => line.startsWith('# ')) ?? ''
    const name = heading.slice(2).replace(/<[^>]+>/g, '')
    const connect = lines.find((line) => line.startsWith('**Connect:**')) ?? ''
    return {
      name,
      links: [...connect.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)].map(([, label, href]) => ({ label, href })),
    }
  },
})
