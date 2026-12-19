import { withBase } from 'vitepress'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { articleTopics, shortDate, type Article } from '../../data/articles'
import { data } from '../../data/articles.data'
import { CARD_GLASS, Follow } from './follow'
import { Icon } from './Icon'

export const { topics, options } = articleTopics(data.categories, data.articles)

export function ArticleCard({ article, home = false, newest = false }: { article: Article; home?: boolean; newest?: boolean }) {
  const Heading = home ? 'h3' : 'h2'
  const topic = topics.get(article.url)
  return (
    <Follow>
      <GlassCard className="glass-card" data-topic={topic?.id} optics={CARD_GLASS}>
        <p className="glass-card-meta">
          {topic && (home ? (
            <a className="story-topic" href={withBase('/articles/') + '#topic=' + topic.id}>{topic.name}</a>
          ) : <span className="story-topic">{topic.name}</span>)}
          <time dateTime={article.date}>{shortDate(article.date)}</time>
        </p>
        <Heading className="glass-card-title">
          <a href={withBase(article.url)}>{article.title}</a>
        </Heading>
        <p className="glass-card-desc">{article.description.replace(/`/g, '')}</p>
        <p className="glass-card-foot">
          {newest && <span className="story-new">New</span>}
          {article.minutes} min read
          <Icon name="arrow-right" />
        </p>
      </GlassCard>
    </Follow>
  )
}
