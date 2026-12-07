import { withBase } from 'vitepress'
import { GlassBadge } from '@/components/liquid-glass/glass-badge'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { shortDate } from '../../data/articles'
import { data as profile } from '../../data/about.data'
import { data as articles } from '../../data/articles.data'
import { Icon } from './Icon'
import { CARD_GLASS, Follow } from './follow'

/* The home page: the title it has always had, and under it what the blog holds: the
   latest articles on cards of glass, and who writes it (read from the About page).
   The words and the layout are plain markup and custom.css; the glass is the kit's. */

const latest = articles.articles.slice(0, 4)
const newest = articles.articles[0]
const categoryName = new Map(articles.categories.map((category) => [category.id, category.name]))

const external = (href: string) => (/^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})

export function GlassHome() {
  return (
    <main className="home">
      <section className="home-hero">
        {/* Colour for the glass to bend: a plain element with gradients, the only kind it reads. */}
        <div aria-hidden="true" className="home-lights" />
        <h1 className="home-title">Mingshuo&rsquo;s Blog</h1>
        <p className="home-subtitle">Research, thoughts and daily records.</p>
        {profile.name && (
          <p className="home-who">
            {profile.name}
            {profile.degrees[0] && ` · ${profile.degrees[0]}`}
          </p>
        )}
        <div className="home-actions">
          {newest && (
            <GlassButton asChild size="lg" material="tinted" className="bg-violet-600 text-white" icon={<Icon name="arrow-right" />}>
              <a href={withBase(newest.url)}>Read the latest</a>
            </GlassButton>
          )}
          <GlassButton asChild size="lg">
            <a href={withBase('/about')}>About me</a>
          </GlassButton>
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-latest">
        <div aria-hidden="true" className="home-lights home-lights-latest" />
        <div className="home-section-head">
          <h2 id="home-latest">Latest</h2>
          <a className="home-more" href={withBase('/articles/')}>
            All {articles.articles.length} articles
            <Icon name="arrow-right" />
          </a>
        </div>
        <ul className="home-grid">
          {latest.map((article, i) => (
            <Follow key={article.url}>
              <GlassCard className="glass-card" role="group" aria-label={article.title} optics={CARD_GLASS}>
                <p className="glass-card-meta">
                  <time dateTime={article.date}>{shortDate(article.date)}</time>
                  <span aria-hidden="true"> · </span>
                  {categoryName.get(article.category)}
                </p>
                <h3 className="glass-card-title">
                  <a href={withBase(article.url)}>{article.title}</a>
                </h3>
                <p className="glass-card-desc">{article.description}</p>
                <p className="glass-card-foot">{article.minutes} min read</p>
              </GlassCard>
              {/* One badge on the page, on the one card worth a second look. (A named colour: the
                  kit's own default is an arbitrary value, which Tailwind sorts before these.) */}
              {i === 0 && <GlassBadge className="absolute -top-2.5 -right-2.5 bg-violet-600">New</GlassBadge>}
            </Follow>
          ))}
        </ul>
      </section>

      {profile.name && (
        <section className="home-section" aria-label="About the writer">
          <div aria-hidden="true" className="home-lights home-lights-about" />
          <GlassCard className="home-about-card" optics={CARD_GLASS}>
            <div className="min-w-0">
              <p className="home-about-name">{profile.name}</p>
              {profile.degrees.map((degree) => (
                <p key={degree} className="home-about-line">
                  {degree}
                </p>
              ))}
              {profile.research && <p className="home-about-line home-about-research">{profile.research}</p>}
            </div>
            <ul className="home-about-links">
              {profile.links.map((link) => (
                <li key={link.href}>
                  <GlassButton asChild size="md">
                    <a href={link.href} {...external(link.href)}>
                      {link.label}
                    </a>
                  </GlassButton>
                </li>
              ))}
            </ul>
          </GlassCard>
        </section>
      )}
    </main>
  )
}
