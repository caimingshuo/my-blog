import { withBase } from 'vitepress'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass/glass-button-group'
import {
  GlassMenu,
  GlassMenuContent,
  GlassMenuGroup,
  GlassMenuItem,
  GlassMenuLabel,
  GlassMenuSeparator,
  GlassMenuTrigger,
} from '@/components/liquid-glass/glass-menu'
import { bridge, pageOf, useOutline, usePath } from './bridge'
import { Icon } from './Icon'
import { searchState, useSearchKeys } from './searchState'

const TITLE = 'Mingshuo\u2019s Blog'
const links = [
  { href: '/', label: 'Home' },
  { href: '/articles/', label: 'Articles' },
  { href: '/about', label: 'About' },
]

/** To a heading of the page (its link is "#…"): VitePress scrolls there itself, under the bar. */
const jump = (link: string) => bridge.go(`${location.pathname}${link}`)

/**
 * The site's bar, on every page: one body of glass with the site's name, its three pages
 * and the search. The links are links (VitePress follows them as it does any other).
 * Under 640 px the pages are a menu, and it is the bar's own glass that grows into it;
 * the sections of an article are in that menu too (where VitePress's own second bar
 * would have had them on a screen that narrow).
 */
export function GlassNav() {
  const path = usePath()
  const outline = useOutline()
  useSearchKeys()
  return (
    <nav aria-label="Site" className="flex w-full justify-center">
      <GlassMenu>
        {/* Clear glass, more tinted than a button usually is: article text passes under the bar as
              the page scrolls, and the labels must stay the thing that reads. */}
        <GlassButtonGroup aria-label="Site" size="lg" material="clear" tint={0.86} className="max-w-full">
          <GlassButtonGroupItem asChild>
            <a href={withBase('/')} className="gap-2.5 pl-4 text-white">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-linear-to-br from-[#f4b6d2] to-[#8b5cf6]" />
              {TITLE}
            </a>
          </GlassButtonGroupItem>
          <GlassButtonGroupSeparator className="hidden sm:block" />
          {/* `max-sm:hidden`, not `hidden sm:inline-flex`: among utilities that set the same property
              Tailwind v4 keeps the alphabetically later one, and the item's own is `inline-flex`. */}
          {links.map((link) => {
            const active = path === pageOf(link.href)
            return (
              <GlassButtonGroupItem
                key={link.href}
                asChild
                className={`max-sm:hidden ${active ? 'bg-white/12 text-white' : 'text-white/70 hover:text-white'}`}
              >
                <a href={withBase(link.href)} aria-current={active ? 'page' : undefined}>
                  {link.label}
                </a>
              </GlassButtonGroupItem>
            )
          })}
          <GlassButtonGroupSeparator className="hidden sm:block" />
          {/* The word stays out where the bar is narrow (a phone) and comes in under the pointer. */}
          <GlassButtonGroupItem reveal="Search" className="sm:[--glass-open:1]" onClick={searchState.show}>
            <Icon name="search" />
          </GlassButtonGroupItem>
          <GlassMenuTrigger asChild>
            <GlassButtonGroupItem aria-label="Menu" className="sm:hidden">
              <Icon name="menu" />
            </GlassButtonGroupItem>
          </GlassMenuTrigger>
        </GlassButtonGroup>
        {/* `max-w-*`: a heading can be longer than a phone is wide. */}
        <GlassMenuContent align="end" className="max-w-[calc(100vw-2rem)]">
          {links.map((link) => (
            <GlassMenuItem key={link.href} onSelect={() => void bridge.go(withBase(link.href))}>
              {link.label}
            </GlassMenuItem>
          ))}
          <GlassMenuItem onSelect={searchState.show}>
            <Icon name="search" />
            Search
          </GlassMenuItem>
          {outline.length > 0 && (
            <>
              <GlassMenuSeparator />
              <GlassMenuGroup>
                <GlassMenuLabel>On this page</GlassMenuLabel>
                {outline.map((heading) => (
                  /* `whitespace-normal!`: the item's own is not to wrap, and these do. */
                  <GlassMenuItem key={heading.link} className="h-auto min-h-10 whitespace-normal! py-2 text-left" onSelect={() => void jump(heading.link)}>
                    {heading.title}
                  </GlassMenuItem>
                ))}
              </GlassMenuGroup>
            </>
          )}
        </GlassMenuContent>
      </GlassMenu>
    </nav>
  )
}
