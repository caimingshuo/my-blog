// A few line icons, drawn inline: the kit ships none and sizes them itself.
// 24 by 24, a 2 px stroke, round ends: the shape of the icons in its own examples.

export type IconName = 'search' | 'menu' | 'arrow-up' | 'arrow-right' | 'file' | 'text' | 'page' | 'pin'

const paths: Record<IconName, string> = {
  search: 'M21 21l-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  'arrow-up': 'M12 19V5M5 12l7-7 7 7',
  'arrow-right': 'M5 12h14M12 5l7 7-7 7',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5 M9 13h6 M9 17h6',
  text: 'M4 7V5h16v2 M12 5v14 M9 19h6',
  page: 'M4 4h16v16H4z M8 9h8 M8 13h8 M8 17h5',
  pin: 'M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z M14.5 11a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
}

/** An icon. It says nothing (aria-hidden): a button that is only an icon is named by its own aria-label. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
