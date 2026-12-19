import { withBase } from 'vitepress'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { ArticleCard } from './ArticleCard'
import { data as profile } from '../../data/about.data'
import { data as articles } from '../../data/articles.data'
import { Icon } from './Icon'
import { CARD_GLASS } from './follow'

/* The home page: the title it has always had, and under it what the blog holds: the
   latest articles on cards of glass, and who writes it (read from the About page).
   The words and the layout are plain markup and custom.css; the glass is the kit's. */

const latest = articles.articles.slice(0, 4)
const newest = articles.articles[0]
// A single static drawing. The lines cross at the sides and thin out behind the type.
function Ribbons() {
  return (
    <svg aria-hidden="true" className="home-ribbons" viewBox="0 0 1440 600" preserveAspectRatio="none" fill="none">
      <defs>
        <linearGradient id="silk" x1="0%" x2="100%" y1="0%" y2="0%">
          <stop stopColor="#81b9ff" />
          <stop offset=".15" stopColor="#bd99ff" />
          <stop offset=".34" stopColor="#976aff" stopOpacity=".03" />
          <stop offset=".66" stopColor="#fc95ce" stopOpacity=".03" />
          <stop offset=".88" stopColor="#f7aeda" />
          <stop offset="1" stopColor="#ab9aff" />
        </linearGradient>
      </defs>
      <g stroke="url(#silk)" strokeWidth=".85">
        {Array.from({ length: 45 }, (_, i) => (
          <path key={i} strokeOpacity={0.13 + i / 116}
            d={`M-10 ${110 + 6*i} C220 ${300 - 7*i} 105 ${565 + i} 550 ${473 - 3*i}
                S1050 ${615 + i} 1190 ${290 + 3*i} S1380 ${85 + 5*i} 1480 ${150 + 5*i}`} />
        ))}
      </g>
    </svg>
  )
}

const external = (href: string) => (/^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})

export function GlassHome() {
  return (
    <main className="home">
      <section className="home-hero">
        {/* Colour for the glass to bend: a plain element with gradients, the only kind it reads. */}
        <div aria-hidden="true" className="home-lights" />
        <Ribbons />
        <h1 className="home-title">Mingshuo&rsquo;s Blog</h1>
        <p className="home-subtitle">Notes on generative models, vision and ML systems.</p>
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
          <h2 id="home-latest">Latest articles</h2>
          <a className="home-more" href={withBase('/articles/')}>
            All {articles.articles.length} articles
            <Icon name="arrow-right" />
          </a>
        </div>
        <ul className="home-grid">
          {latest.map((article, i) => (
            <ArticleCard key={article.url} article={article} home newest={i === 0} />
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
