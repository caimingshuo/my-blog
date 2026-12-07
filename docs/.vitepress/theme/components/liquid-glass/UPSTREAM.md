# Liquid Glass UI, as copied from upstream

The files in this folder are **Liquid Glass UI** by Bilal Abdullah Gürşen:
<https://liquidglass.onemorethink.dev> · <https://github.com/bilalgursen/liquid-glass>.
MIT licensed (see `LICENSE`).

- Copied byte for byte from commit `6dedc5d0e7f54b04740bf250d82dab23f9f0a72e` (2026-12-06).
- Only what this blog uses, and what that imports: `engine.ts`, `dom-snapshot.ts`,
  `glass-layer.tsx`, `glass-card.tsx`, `glass-button.tsx`, `glass-badge.tsx`,
  `glass-tabs.tsx`, `glass-lens.tsx`, `glass-search.tsx`, `glass-button-group.tsx`,
  `glass-popup.tsx`, `glass-menu.tsx`.
- The upstream `index.ts` is not here, because it also exports components this blog
  does not use; each component is imported from its own file instead.
- **Never edit these files here.** The look lives in exact constants, and upstream
  changes are compared against the original. Colours, sizes and positions go through
  the documented props and `className`s; see <https://liquidglass.onemorethink.dev/docs>.

To take a newer upstream version: copy the files over again, check with `git diff`
that only upstream changes came in, and update the commit hash above.

The kit needs React 19, Tailwind CSS v4 and UI SDK (`@ui-sdk/core`, `@ui-sdk/react`,
kept at the version the kit was built on). On this site, a Vue one, they are loaded
only for the glass islands: see `glass/glass.css` and `components/ReactIsland.vue`.
