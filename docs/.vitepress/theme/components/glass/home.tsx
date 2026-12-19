import { useEffect, useRef } from 'react'
import { withBase } from 'vitepress'
import { data as profile } from '../../data/about.data'
import { data } from '../../data/articles.data'
import { articleTopics, shortDate } from '../../data/articles'
import { Icon } from './Icon'

const { topics } = articleTopics(data.categories, data.articles)
const feature = data.articles.find(a => a.url.includes('/diffusion-bridges-and-schrodinger-bridge'))
const recent = data.articles.filter(a => a !== feature).slice(0, 5)

// Pause the masthead and the diagram independently. CSS handles the motion;
// there is no per-frame JS and the static page works without these APIs.
function useVisibleMotion() {
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!root.current || !('IntersectionObserver' in window)) return
    const visible = new Set<Element>()
    const sync = () => {
      for (const node of visible) node.toggleAttribute('data-playing', !document.hidden)
    }
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) visible.add(target)
        else {
          visible.delete(target)
          target.removeAttribute('data-playing')
        }
      }
      sync()
    })
    root.current.querySelectorAll('.home-hero, .bridge').forEach(node => observer.observe(node))
    document.addEventListener('visibilitychange', sync)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  return root
}

// The lines cross at the sides and thin out behind the type.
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

// A deterministic sketch of paths between two distributions. The same seed
// gives the static page and the hydrated component identical coordinates.
function Bridge() {
  let seed = 131
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296 - .5
  }
  const normal = () => noise() + noise() + noise() + noise()
  const paths = Array.from({ length: 78 }, () => {
    const y0 = Math.round(151 + normal() * 36)
    const y1 = Math.round(101 + normal() * 32)
    const a = Math.round(normal() * 93)
    const b = Math.round(normal() * 88)
    const d = 'M44 ' + y0 + ' C169 ' + (154 + a) + ' 328 ' + (98 + b) + ' 476 ' + y1
    return { y0, y1, d }
  })
  return (
    <svg className="bridge" viewBox="0 0 520 260" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="trajectory">
          <stop stopColor="var(--ink)" />
          <stop offset=".52" stopColor="var(--paper, #fff)" />
          <stop offset="1" stopColor="var(--tail)" />
        </linearGradient>
        <pattern id="lattice" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="12" cy="12" r=".85" fill="currentColor" opacity=".25" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="520" height="260" fill="url(#lattice)" />
      <path stroke="currentColor" opacity=".3" strokeDasharray="3 5" d="M44 58V222 M476 22V190" />
      {paths.map(({ d, y0, y1 }, i) => (
        <g key={i}>
          <path d={d} stroke="url(#trajectory)" strokeOpacity={i % 7 ? .32 : .83} strokeWidth={i % 7 ? .75 : 1.15} />
          <circle cx="44" cy={y0} r="2.2" fill="var(--ink)" />
          <circle cx="476" cy={y1} r="2.2" fill="var(--tail)" />
        </g>
      ))}
      {/* A sample of the trajectories above, in the same coordinate system. */}
      {[0, 7, 21, 28, 42, 49, 63, 70].map((index, i) => (
        <g key={index} className="bridge-particle" style={{
          offsetPath: `path("${paths[index].d}")`,
          animationDuration: `${4.5 + (i % 3) * .65}s`,
          animationDelay: `-${i * .68}s`,
        }}>
          <ellipse rx="10" ry="6" fill="currentColor" opacity=".22" />
          <circle r="3.3" fill="currentColor" />
          <circle r="1.8" fill="#fff" />
        </g>
      ))}
      <g fill="currentColor" fontSize="21" fontStyle="italic" fontFamily="Georgia, serif">
        <text x="34" y="49">π₀</text>
        <text x="465" y="213">π₁</text>
      </g>
    </svg>
  )
}

export function GlassHome() {
  const root = useVisibleMotion()
  return (
    <main className="home" ref={root}>
      <header className="home-hero">
        <div aria-hidden="true" className="home-lights" />
        <Ribbons />
        <h1 className="home-title">Mingshuo&rsquo;s Blog</h1>
        <p className="home-subtitle"><a href={withBase('/articles/') + '#topic=vision'}>3D graphics</a>, <a href={withBase('/articles/') + '#topic=models'}>image generation</a> and <a href={withBase('/articles/') + '#topic=systems'}>ML systems</a></p>
      </header>
      {feature && (
        <section className="home-section" aria-label="Featured article">
          <a className="cover-story" href={withBase(feature.url)}>
            <div>
              <div className="cover-label">Featured <span lang="zh-CN">{topics.get(feature.url)?.name}</span></div>
              <h2>Diffusion Bridge <span lang="zh-CN">与</span> Schrödinger Bridge</h2>
              <p lang="zh-CN">手里已经有了一张模糊的照片，为什么还要从纯噪声开始生成？</p>
              <div className="cover-meta">
                <time dateTime={feature.date}>{shortDate(feature.date)}</time>
                <span>{feature.minutes} min read</span>
                <Icon name="arrow-right" />
              </div>
            </div>
            <Bridge />
          </a>
        </section>
      )}
      <section className="home-section" aria-labelledby="home-latest">
        <div className="home-section-head">
          <h2 id="home-latest">Latest articles</h2>
          <a className="home-more" href={withBase('/articles/')}>
            All {data.articles.length} articles <Icon name="arrow-right" />
          </a>
        </div>
        <ul className="recent">
          {recent.map(article => {
            const topic = topics.get(article.url)
            return (
              <li key={article.url} className="recent-entry">
                <time dateTime={article.date}>{shortDate(article.date)}</time>
                <a className="recent-title" lang="zh-CN" href={withBase(article.url)}>{article.title}</a>
                {topic && <a className="recent-topic" href={withBase('/articles/') + '#topic=' + topic.id}>{topic.name}</a>}
                <span>{article.minutes} min</span>
              </li>
            )
          })}
        </ul>
      </section>
      <footer className="home-section byline">
        <a href={withBase('/about')}>{profile.name}</a>
        {profile.links.map(link => (
          <a key={link.href} href={link.href} {...external(link.href)}>{link.label}</a>
        ))}
      </footer>
    </main>
  )
}
