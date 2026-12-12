Here are some ideas, nothing implemented. I'll cover the docs site first, since it will decide most of the rest.

## A docs site built with the lib

A documentation site is the right dogfooding project. It's mostly static content, so it exercises exactly what you've built: server rendering, hydration, the router, `Head`, and the static island for page bodies.

- **Markdown pipeline at build time.** Markdown files with frontmatter (title, description, section, order) are converted to HTML, syntax-highlighted, and rendered into a static island. The sidebar, previous/next links and table of contents are generated from the file tree and the headings. The browser never parses markdown or loads a highlighter.
- **Prerender every page.** Loop over the routes, write one HTML file per page, and generate a sitemap, a 404 page, and redirect rules from your router's redirects. It then hosts on any static host.
- **Client-side navigation.** The first load comes from the server HTML. Later pages are fetched as small per-page data (HTML plus table of contents plus meta) through `asyncState`. That's the same pattern the jsonplaceholder demo uses.
- **Live examples as the centerpiece.** Each example is real lib code running in the page next to its own source. You can import the source as raw text so the displayed code can't drift from what runs. Heavy examples load lazily, and you could add an "open in playground" link.
- **API reference generated from the JSDoc comments** already in your lib files, so the reference stays in step with the code.
- **Docs as tests.** Run every example in jsdom in CI, so a lib change that breaks an example fails the build.

## What the docs site will make you add

These are probably worth doing regardless of the docs.

- **Route-level data loaders.** Right now `loadForUrl` is a hand-written switch and each component does the "page data or fetch" dance. If a route declared its own loader, the server and client navigation would use it uniformly, and the head could be declared per route too.
- **Error boundary.** A broken example shouldn't take down the whole page. `createRoot` already has an error hook, so a component with a fallback and a reset is a small step.
- **Context** for theme and other shared settings. Your owner tree already supports it.
- **Portal** for modals, tooltips and the search dialog.
- **In-page anchors.** Links to `#heading`, scroll to it after navigation, plus a scrollspy for the table of contents.
- **Dark mode without a flash.** The server can't know the preference, so a tiny inline script in the head sets it before first paint, and the state syncs in `onMount` so hydration doesn't mismatch.
- **Search.** Build the index at build time and load it lazily the first time the search opens.
- **Route-change accessibility:** announce the new page and move focus to the content, plus a skip link.

## Other extensions

- **Dev-mode hydration diagnostics.** Today a mismatch gives one generic warning. Naming the element and the route would make problems much faster to find. A dev-only check of static text would catch things like timestamps.
- **Types.** Generate `.d.ts` files from JSDoc, or check with `tsc --checkJs`. For a library that's often the biggest day-to-day improvement.
- **Vite HMR** that keeps component state when you edit a component.
- **Transitions:** enter and leave animations for lists and routes, possibly using the browser's View Transitions API.
- **Link prefetching** on hover or when visible, using the `lazy` preload you already have.
- **A keyed cache for `asyncState`** with invalidation, so repeated visits don't refetch.
- **Schema-driven forms.** I noticed `form.json` and `form2.json` in your `public` folder. If you're exploring forms generated from JSON, that would make an excellent showcase in the docs.
- **A benchmarks and bundle-size page.** Publish size per feature (core, router, SSR) and a js-framework-benchmark style comparison.

## A sensible order

1. Route loaders plus the prerender script, which together unlock the docs.
2. Error boundary, context and portal, which the docs UI needs.
3. Dev hydration diagnostics and types.
4. Search, transitions, then everything else.

## One caution

Bugs in the lib will break the docs, so keep the docs usable with JavaScript off. Server-rendered content gives you that for free, and it also gives the site the best search ranking. And as we discussed earlier, if the extra markers and ids in the HTML ever matter for page size, the options we looked at are still available.
