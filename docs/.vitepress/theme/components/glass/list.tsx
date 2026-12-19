import { useEffect, useState } from 'react'
import { withBase } from 'vitepress'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { articleTopics, shortDate, type Article } from '../../data/articles'
import { data } from '../../data/articles.data'

const { topics, options } = articleTopics(data.categories, data.articles)

const sections = [{ value: 'all', label: 'All topics' }, ...options.map(({ id, name }) => ({ value: id, label: name }))]
const sortBy = { latest: 'Newest first', oldest: 'Oldest first', short: 'Shortest first' }

// A shelf link can be shared, and returning from an article preserves the view.
// A plain link (or a static build) shows the complete archive.
function readView() {
  const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.hash.slice(1))
  const topic = sections.find(({ value }) => value === params.get('topic'))?.value ?? 'all'
  const sort = Object.keys(sortBy).find((key) => key === params.get('sort')) ?? 'latest'
  return { topic, sort, compact: params.get('view') === 'list' }
}

// Chronological runs get a year margin. Sorting by length interleaves years,
// so every entry then carries its own year.
function runs(articles: Article[], chronological: boolean) {
  const result: { year: string; entries: Article[] }[] = []
  for (const article of articles) {
    const year = chronological ? article.date.slice(0, 4) : ''
    if (result[result.length - 1]?.year !== year) result.push({ year, entries: [] })
    result[result.length - 1].entries.push(article)
  }
  return result
}

export function GlassList() {
  const [view, setView] = useState(readView)
  const { topic, sort, compact } = view
  useEffect(() => {
    const sync = () => setView(readView())
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])
  function update(change: Partial<typeof view>) {
    const next = { ...view, ...change }
    const hash = new URLSearchParams()
    if (next.topic !== 'all') hash.set('topic', next.topic)
    if (next.sort !== 'latest') hash.set('sort', next.sort)
    if (next.compact) hash.set('view', 'list')
    const url = new URL(location.href)
    url.hash = hash.toString()
    history.replaceState(history.state, '', url)
    setView(next)
  }

  const shown = data.articles.filter((article) => topic === 'all' || topics.get(article.url)?.id === topic)
  if (sort === 'oldest') shown.reverse()
  if (sort === 'short') shown.sort((a, b) => a.minutes - b.minutes)
  return (
    <main className="list journal" data-compact={compact}>
      <div aria-hidden="true" className="list-lights" />
      <header className="list-head">
        <h1 className="list-title">
          Articles
          <span role="status" aria-atomic="true" className="journal-count">
            {shown.length}<span className="sr-only"> articles</span>
          </span>
        </h1>
        <div className="list-tabs">
          <GlassTabs aria-label="Topic" size="md" value={topic} onValueChange={(topic) => update({ topic })} options={sections} />
        </div>
        <div className="archive-actions">
          <select aria-label="Topic" className="archive-topic" value={topic} onChange={(e) => update({ topic: e.target.value })}>
            {sections.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Sort articles" value={sort} onChange={(e) => update({ sort: e.target.value })}>
            {Object.entries(sortBy).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button type="button" aria-label="Compact list" title={compact ? 'Show summaries' : 'Show compact list'}
            aria-pressed={compact} onClick={() => update({ compact: !compact })}>
            <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d={compact ? 'M3 4h18 M3 8h12 M3 15h18 M3 19h12' : 'M3 5h1 M8 5h13 M3 12h1 M8 12h13 M3 19h1 M8 19h13'} />
            </svg>
          </button>
        </div>
      </header>

      <div className="journal-index">
        {runs(shown, sort !== 'short').map(({ year, entries }) => (
          <div className="journal-run" key={year} data-dated={!!year}>
            {year && <h2 className="journal-year">{year}</h2>}
            <ol>
              {entries.map((article) => {
                const Heading = year ? 'h3' : 'h2'
                const stamp = shortDate(article.date)
                return (
                  <li key={article.url}>
                    <a className="journal-row" href={withBase(article.url)}>
                      <time dateTime={article.date}>{year ? stamp.split(',')[0] : stamp}</time>
                      <Heading>{article.title}</Heading>
                      {!compact && <p>{article.description.replace(/`/g, '')}</p>}
                      <span className="journal-topic">{topics.get(article.url)?.name}</span>
                      <span className="journal-duration">{article.minutes} min</span>
                    </a>
                  </li>
                )
              })}
            </ol>
          </div>
        ))}
      </div>
    </main>
  )
}
