import { useState } from 'react'
import { withBase } from 'vitepress'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { shortDate } from '../../data/articles'
import { data as articles } from '../../data/articles.data'
import { CARD_GLASS, Follow } from './follow'

/* Every article of the blog: its sections as tabs (the list's own "## …" headings), and the
   articles of the chosen one on cards of glass, the newest first. The words and the layout are
   plain markup and custom.css; the glass is the kit's. */

const ALL = 'all'
const categoryName = new Map(articles.categories.map((category) => [category.id, category.name]))

export function GlassList() {
  const [section, setSection] = useState<string>(ALL)
  const shown = section === ALL ? articles.articles : articles.articles.filter((article) => article.category === section)
  return (
    <main className="list">
      {/* Colour for the glass to bend: a plain element with gradients, the only kind it reads. */}
      <div aria-hidden="true" className="list-lights" />

      <header className="list-head">
        <h1 className="list-title">Articles</h1>
        <p className="list-subtitle">{articles.articles.length} pieces of writing, the newest first.</p>
        <div className="list-tabs">
          <GlassTabs
            aria-label="Section"
            size="md"
            value={section}
            onValueChange={setSection}
            className="max-w-full"
            options={[{ value: ALL, label: 'All' }, ...articles.categories.map((category) => ({ value: category.id, label: category.name }))]}
          />
        </div>
      </header>

      <ul className="list-grid">
        {shown.map((article) => (
          <Follow key={article.url}>
            <GlassCard className="glass-card" role="group" aria-label={article.title} optics={CARD_GLASS}>
              <p className="glass-card-meta">
                <time dateTime={article.date}>{shortDate(article.date)}</time>
                <span aria-hidden="true"> · </span>
                {categoryName.get(article.category)}
              </p>
              <h2 className="glass-card-title">
                <a href={withBase(article.url)}>{article.title}</a>
              </h2>
              <p className="glass-card-desc">{article.description}</p>
              <p className="glass-card-foot">{article.minutes} min read</p>
            </GlassCard>
          </Follow>
        ))}
      </ul>
    </main>
  )
}
