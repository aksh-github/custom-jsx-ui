# ui lib: guide for AI code generation

Size: about 17k tokens. Sections 4.4, 5, 6 and 8 are only needed for route data loaders, async data,
context/head/islands and server rendering, so a prompt for a client-only app can leave them out.

This file tells an AI model how to write applications with the Bungee UI package. It is meant to be
given to the model as context (system prompt, project knowledge, `AGENTS.md` / `CLAUDE.md`, or
pasted at the start of a chat).

**Instructions for the model reading this**

1. Use only the APIs documented here. If something you need is not listed, say so instead of
   inventing it. In particular there are no hooks, no virtual DOM, no portals, no error boundary
   component, no `dangerouslySetInnerHTML`.
2. This is not React and not Solid. Several React habits are wrong here (section 9). When in doubt,
   copy the shape of a recipe from section 7.
3. Every complete example in sections 7 and 8 is a real file that the test suite runs. Short
   snippets elsewhere describe behaviour that was checked against the library; blocks marked `text`
   are notes, not code.
4. Output JSX files with the `.jsx` extension and imports through the public entry points in
   section 2.

---

## 0. Cheat sheet

```jsx
import { state, derived, effect, For, onMount, onCleanup, createRoot, appendChild } from "bungee";

function Demo() {
  const count = state(0); // a value you read and write as .val
  const double = derived(() => count.val * 2); // cached, read-only, recomputed when count changes
  const items = state([{ id: 1, name: "a" }]);

  effect(() => console.log("count is", count.val)); // runs now, and again when count changes
  onMount(() => {
    const id = setInterval(() => count.val++, 1000); // browser only
    return () => clearInterval(id); // cleanup when the component is removed
  });

  return (
    <div>
      <p>{() => `Count ${count.val}, double ${double.val}`}</p> {/* reactive text: a FUNCTION */}
      <p class={() => (count.val > 5 ? "hot" : "")}>status</p> {/* reactive attribute: a FUNCTION */}
      <button onClick={() => count.val++}>+</button> {/* events: onClick, onInput, onSubmit, ... */}
      <input value={() => count.val} onInput={(e) => (count.val = Number(e.target.value))} />
      {() => count.val > 0 && <b>positive</b>} {/* conditional: a function that returns a node or false */}
      <For each={items} by={(item) => item.id}>
        {(item, index) => <li>{() => index()}: {item.name}</li>} {/* index is a function */}
      </For>
    </div>
  );
}

// client-only mount (for server rendering see section 8)
createRoot(() => appendChild(document.getElementById("app"), <Demo />));
```

The ten rules that prevent almost every bug:

1. **Components run once.** There is no re-render. Reactivity lives only in functions.
2. **`{count.val}` is read once; `{() => count.val}` stays up to date.** Same for attributes:
   `class={() => ...}`. Text, attributes, conditions, and anything else that must change goes in a
   function.
3. **State is `state(x)`; read and write `.val`.** Writing the same value (`Object.is`) does nothing.
   Mutating an object or array in place does nothing. Always replace: `todos.val = [...todos.val, t]`.
4. **Lists use `<For each by>`.** `each` takes a state, a getter or an array. A row is rebuilt only
   when its item object is replaced by a different object (same `by` key).
5. **Use `onInput` for text fields.** `onChange` is the native event and fires on blur.
6. **Props are plain values.** To pass something reactive to a child, pass the `state`/`derived`
   object (or a function) and read `.val` inside the child's functions.
7. **Create state, effects and lists inside components or `createRoot`.** Outside a scope their
   cleanups never run (the library warns).
8. **JSX builds children before their parent.** Anything that must be created inside a parent's scope
   (context providers) takes a function child: `<Ctx.Provider value={v}>{() => <Child />}</Ctx.Provider>`.
9. **Updates are applied in a microtask.** Use `flushSync()` when you need the DOM up to date at once
   (mostly in tests).
10. **Server rendering: no browser APIs while rendering.** Use `onMount` (never runs on the server)
    and pass the same JSON-safe data into the server and browser render functions so both sides start
    equal.

---

## 1. Mental model

- JSX creates **real DOM nodes immediately**. There is no virtual DOM and no re-rendering.
- A **component** is a plain function `(props) => node`. It runs once, when its JSX is evaluated. The
  node it returns can be an element, text, an array, a fragment (`<>...</>`), `null`, or a function
  (a reactive region).
- **Reactive bindings** are functions. When a function child or attribute runs, every `.val` it reads
  is recorded; when one of them changes, only that function runs again and only its DOM is updated.
- **Scopes (owners).** Effects, regions and cleanups belong to the scope that created them. When a
  region re-renders or a component is removed, its scope is disposed: effects stop and `onCleanup`
  callbacks run. `createRoot` makes a new top scope (you dispose it yourself).
- **Order of evaluation.** `<Parent><Child /></Parent>` runs `Child` first, then `Parent`, because JSX
  arguments are evaluated before the call. This is why scope-sensitive parents (`Provider`) want a
  function child, and why `For` and `AsyncView` take render functions.
- **Batching.** Writes only mark things dirty. A flush runs in a microtask (or immediately with
  `flushSync()`), so several writes cause one update. An effect that writes state it reads is
  re-run, and runaway loops are stopped after 100 runs in one flush.

---

## 2. Setup

The package exposes only these public entry points:

| Import path | Public APIs |
| --- | --- |
| `bungee` | `state`, `derived`, `effect`, `createRoot`, `onCleanup`, `onMount`, `untrack`, `lazy`, `For`, `list`, `hydrate`, `el`, `appendChild`, `flushSync`, `createContext`, `provide`, `useContext`, `asyncState`, `AsyncView`, `Head`, `StaticIsland` |
| `bungee/router` | `Routes`, `Link`, `navigate`, `setQuery`, `back`, `forward`, `go`, `router`, `configureRouter`, `matchPath`, `loadRouteData`, `href`, `isActive`, `parseQuery`, `stringifyQuery` |
| `bungee/server` | `renderToString`, `serializeSSRData`, `renderHead` |
| `bungee/jsx-runtime` | `Fragment`, `jsx`, `jsxs`, `jsxDEV` |

Do not import the individual `src/lib/*.js` files. The package's barrel files export only the
APIs intended for users.

Configure JSX to use Bungee's automatic runtime in the consuming Vite project:

```js
import { defineConfig } from "vite";

const jsx = {
  runtime: "automatic",
  importSource: "bungee",
  throwIfNamespace: false,
};

export default defineConfig({
  oxc: { jsx },
  optimizeDeps: {
    rolldownOptions: {
      transform: { jsx },
    },
  },
});
```

Restart Vite after changing this configuration. If the project uses
`@vitejs/plugin-react`, remove it or configure it to use Bungee; otherwise it may continue emitting
React JSX runtime imports.

Client code imports from `bungee` or `bungee/router`; server code imports from `bungee/server`.
Never import `bungee/server` from code that reaches the browser bundle. `linkedom` is an optional
peer dependency for browser-only users. Install it explicitly when using `bungee/server`.

The complete files in sections 7 and 8 are repository-local test examples. They intentionally use
the repository's `@dom-*` aliases, so translate those aliases to the public entry points above when
copying them into a package consumer.

Client-only apps (no server rendering) start with:

```jsx
import { createRoot, appendChild } from "bungee";
import { App } from "./App";

// Create the JSX inside the callback so everything it creates belongs to this root
createRoot(() => appendChild(document.getElementById("app"), <App />));
```

`createRoot(fn, { onError })` returns what `fn` returns; `fn` receives a `dispose` function.
`onError(err)` receives errors thrown in effects and reactive regions inside the root; without it
they are thrown (the first run) or reported with `reportError`/`console.error`.

---

## 3. Core API

### 3.1 State

| API | Behaviour |
|---|---|
| `state(initial)` | `{ val }`. Reading `.val` inside an effect, `derived`, or a reactive function subscribes it. Writing `.val` schedules the subscribers. Writing a value that is `Object.is`-equal does nothing. |
| `derived(fn)` | `{ val }`, read-only (assigning throws). Lazy: `fn` does not run until first read, the result is cached, and it is recomputed on the next read after a dependency changed. A derived that depends on itself throws `derived: circular dependency detected`. Keep `fn` pure. |
| `effect(fn)` | Runs `fn` immediately and again when state read inside it changes. Returns a `dispose` function. Inside `fn`, `onCleanup(cb)` registers a callback run before the next run and when the scope is disposed. Writing state inside an effect is allowed. Effects also run on the server. |
| `untrack(fn)` | Runs `fn` without subscribing to what it reads; returns its result. |
| `flushSync()` | Applies pending updates now. |

```jsx
import { state, derived, effect, untrack, flushSync, createRoot } from "bungee";

createRoot(() => {
  const a = state(1);
  const b = derived(() => a.val + 1);
  effect(() => {
    const doubled = b.val * 2; // subscribed to b (and so to a)
    const logged = untrack(() => a.val); // NOT subscribed to a through this read
    console.log(doubled, logged);
  });
  a.val = 2;
  flushSync(); // the effect has run again by now
});
```

Component bodies run untracked. Reading `.val` directly in a component body gives a one-time value.

### 3.2 Scopes and lifecycle

| API | Behaviour |
|---|---|
| `createRoot(fn, { onError }?)` | Runs `fn(dispose)` in a new top scope and returns `fn`'s result. Not disposed with its parent: call `dispose()`. |
| `onCleanup(fn)` | Runs `fn` when the current scope is disposed (or before an effect re-runs). Outside any scope it warns: `onCleanup/effect called outside an owner (...): this cleanup will never run.` |
| `onMount(fn)` | Runs `fn` after the component is in the page, in the browser only (never on the server). If `fn` returns a function it is run as cleanup. The owner is restored, so `useContext` works inside. |
| `getOwner()` / `runWithOwner(owner, fn)` | Capture the current scope and run code later inside it: use this for effects created in timers, event handlers or after `await`. |

```jsx
import { createRoot, getOwner, runWithOwner, effect, state } from "bungee";

createRoot(() => {
  const owner = getOwner();
  const n = state(0);
  setTimeout(() => {
    // no scope here: re-enter the captured one so the effect is owned (and cleaned up) properly
    runWithOwner(owner, () => effect(() => console.log(n.val)));
  }, 100);
});
```

### 3.3 Elements, props and children

JSX tags create elements. The props below are handled by the library; everything else becomes an
attribute (`data-*`, `aria-*`, `title`, `href`, ...).

| Prop | Behaviour |
|---|---|
| `class` / `className` | A **string**. Arrays and objects are not supported (`class={["a","b"]}` gives `class="a,b"`). Build the string: ``class={() => `btn ${active.val ? "on" : ""}`}``. |
| `style` | A string, or an object (`{ color: "red", fontSize: "12px", "--x": 1 }`). Either can be a function. |
| `htmlFor` / `for` | The `for` attribute of a label. `tabIndex`, `readOnly` and similar camelCase DOM names work. |
| `onClick`, `onInput`, `onSubmit`, `onKeyDown`, ... | Event listener on that element (native event object). The name after `on` is lower-cased: `onKeyDown` listens for `keydown`, `onMyThing` for `mything`. `onDoubleClick` maps to `dblclick`. Not delegated, no synthetic events. |
| any prop given a **function** (not an event) | Reactive: re-evaluated when its state changes. `disabled={() => !valid.val}`. |
| boolean attributes | `true` sets the attribute (`hidden=""`), `false`/`null`/`undefined` removes it. `aria-*` values become the strings `"true"`/`"false"`. |
| `value`, `checked`, `selected`, ... | Set as DOM properties. Controlled input: `value={() => text.val}` plus `onInput`. For a checkbox use `checked` plus `onChange`. For `<select>` set `value` on the select and render `<option>`s. |
| `ref` | A function `(el) => ...` or an object `{ current: null }`. Called once the element and its children exist (browser only, not on the server). |
| `key` | Ignored. Keys for lists go on `<For by>`. |
| `innerHTML`, `textContent` | **Not supported as props** (`innerHTML` would become a meaningless attribute). Use `<StaticIsland html=...>` (section 6.3) or set it from a `ref`. |
| `href` / `src` with `javascript:` | Blocked with a console warning. |
| SVG | `<svg>`, `<path>`, `<g>`, ... are created in the SVG namespace automatically; camelCase attributes (`strokeWidth`) are accepted. Tags shared with HTML (`a`, `title`, `style`, `script`) inside SVG need `xmlns="http://www.w3.org/2000/svg"`. |

Children can be: strings and numbers (`0` renders `0`), `null`/`undefined`/`true`/`false` (render
nothing), nodes, arrays (nested allowed), fragments (`<>...</>`), and **functions** (reactive
regions that may return any of the above).

```jsx
import { state } from "bungee";

function Counter() {
  const n = state(0);
  return (
    <div>
      {/* WRONG: read once, never updates */}
      <p>{n.val}</p>
      {/* RIGHT */}
      <p>{() => n.val}</p>
      {/* 0 renders as "0": compare explicitly */}
      {() => n.val > 0 && <p>positive</p>}
      <button onClick={() => n.val++}>+</button>
    </div>
  );
}
```

**Components** are functions of one `props` object. `props.children` is the single child, or an
array for several children, or `undefined`. Props are not reactive objects: `props.title` is whatever
was passed. To make something reactive, pass a state or a function and call it inside a reactive
spot.

```jsx
import { state } from "bungee";

function Badge({ label, count, children }) {
  // `label` is a plain string; `count` is a state object passed by the parent
  return (
    <span class="badge">
      {label}: {() => count.val} {children}
    </span>
  );
}

export function App() {
  const unread = state(3);
  return <Badge label="Inbox" count={unread}><em>new</em></Badge>;
}
```

A component may return an array, a fragment, `null`, or a function.

### 3.4 Lists

`<For each by fallback>{(item, index) => node}</For>`

| Prop | Meaning |
|---|---|
| `each` | A `state`/`derived`, a getter function, or a plain array. Pass the state itself, **not** `state.val`. |
| `by` | `(item) => key`. Keys must be unique and stable. Duplicate keys are ignored with a warning. |
| `fallback` | Optional function returning what to show when the list is empty. |
| children | A function `(item, index) => node`. **`index` is a function**: call `index()` inside a reactive spot. |

Row behaviour: rows are kept, moved and removed by key. A row's function runs again only when the
item at that key is a **different object**. Mutating an item in place does nothing. Update immutably:
`todos.val = todos.val.map((t) => (t.id === id ? { ...t, done: !t.done } : t))`. For something inside
a row that must change while the item stays the same object, give it its own state or read a state
inside a function.

`.map()` is fine for static arrays that never change (a nav menu). Do not use it for lists whose
data changes.

### 3.5 Conditional and dynamic content

```jsx
import { state } from "bungee";

export function Panel() {
  const tab = state("a");
  const loggedIn = state(false);
  return (
    <div>
      {/* either/or */}
      {() => (loggedIn.val ? <p>Welcome back</p> : <p>Please log in</p>)}
      {/* switch on a value */}
      {() => {
        switch (tab.val) {
          case "a": return <p>Tab A</p>;
          case "b": return <p>Tab B</p>;
          default: return null;
        }
      }}
    </div>
  );
}
```

A reactive function is re-run when anything it reads changes, and the content it returned before is
disposed first (its effects stop, its cleanups run). Keep expensive work out of the function or in a
`derived`. State read inside a nested function child does not subscribe the outer one.

### 3.6 Lazy components

```jsx
import { lazy } from "bungee";

const Settings = lazy(() => import("./Settings.jsx"), {
  fallback: () => <p>Loading settings…</p>, // use a function (a node can only be in one place)
  error: (err, retry) => <button onClick={retry}>Retry</button>, // optional
  delay: 200, // optional: ms to wait before showing the fallback, avoids flashes
  exportName: "default", // optional: which export is the component
});

export const view = <Settings userId={1} />; // props pass through once loaded
// Settings.preload() starts loading early (for example on link hover)
```

The module loads once and is shared. While loading, and on the server, instances show the fallback.

---

## 4. Router

Import from `bungee/router`. History mode is the default; use it for server rendering (hash mode is
not supported with SSR).

```jsx
import { configureRouter } from "bungee/router";

configureRouter({ mode: "history", base: "" }); // optional: only for a base path like "/app"
```

### 4.1 Routes

`<Routes routes fallback base>` renders the first match. `routes` is an object (pattern to route) or an
array of `{ path, ...route }`. A route is a **component**, or an object:

| Field | Meaning |
|---|---|
| `component` | `({ params, data }) => node`. `data` exists only when the route has `load`. May be a `lazy()` component. |
| `redirect` | A path to redirect to (no component). |
| `load` | Route data loader, section 4.4. |
| `dehydrate`, `keepPreviousData` | Options for loaders, section 4.4. |

Patterns: static `/about`, parameter `/users/:id`, optional parameter `/posts/:page?`, wildcard as the
last segment `/files/*path` (the rest of the path as `params.path`), and a bare `*` for "everything
below" (used with nested routes). The **most specific** matching pattern wins, whatever the order.
`params` values are decoded strings. `fallback` (a function or node) shows when nothing matches.
Redirect loops are stopped after a few redirects with an error in the console.

Nested routes: give the parent a pattern ending in `/*`, and render `<Routes base="/docs">` inside it
with patterns relative to that base. The parent stays mounted while the nested route changes.

<!--include docs/examples/nested-routes.jsx-->

### 4.2 Navigation

| API | Behaviour |
|---|---|
| `<Link href replace state scroll activeClass exact class onClick ref ...>` | An `<a>` that navigates without reloading. `replace` replaces the history entry; `state` and `scroll` are passed to `navigate`. Adds `activeClass` (and `aria-current="page"`) when it matches; `exact` requires the same path. External links are not intercepted and unsafe URLs are blocked. Other props go to the anchor. |
| `navigate(to, { replace, state, scroll })` | `to` is a string (`"/users/2"`, `"?page=2"`, `"#section"`, relative paths) or `{ path?, query?, hash? }`. `scroll` (default true) scrolls to the top when the path changes. |
| `setQuery(updates, options)` | Merges `updates` into the query string (a `null` value removes the key). Pass `{ replace: true }` for things like typing in a search box. |
| `router` | Reactive getters: `router.path`, `router.query` (frozen object; repeated keys become arrays), `router.hash`, `router.params` (innermost `<Routes>`), `router.state`, `router.mode`. **Read them inside functions** (`{() => router.query.q}`). Also `router.navigate`, `setQuery`, `back`, `forward`, `go`, `href`, `isActive`, `matchPath`. |
| `href(to)`, `isActive(to, { exact })`, `matchPath(pattern, path)` | Build a URL, test the current location, match a pattern (returns params or `null`). |
| `parseQuery(search)`, `stringifyQuery(obj)` | Query string helpers. |

The router scrolls to the top when the path changes, but it does not scroll to `#anchor` targets, manage
scroll restoration (the browser's default applies) or move focus on navigation. Add that yourself when you
need it.

### 4.3 A router app

<!--include docs/examples/router-app.jsx-->

### 4.4 Route data loaders

A route with `load` has its data loaded for it. The component receives `data`, a resource for
`<AsyncView>`.

```jsx
import { Routes } from "bungee/router";
import { AsyncView } from "bungee";

function Post({ params, data }) {
  return <AsyncView resource={data}>{(post) => <h1>{post.title}</h1>}</AsyncView>;
}

export const routes = {
  "/posts/:id": {
    component: Post,
    load: ({ params, query, search, signal }) =>
      fetch(`/api/posts/${params.id}`, { signal }).then((r) => r.json()),
  },
};

export const view = <Routes routes={routes} />;
```

- `load({ params, query, search, signal })` may return a value or a promise. `signal` aborts when the
  user leaves the route.
- The resource starts loading when the route matches (in parallel with a lazy component).
- A **change of the query string reloads** the data without re-mounting the route; a hash change does
  not. `keepPreviousData: true` on the route keeps the old data shown (`result.stale`) meanwhile.
- `data.refetch()` reloads on demand.
- On the server, `loadRouteData(routes, url)` runs the matching loader before rendering (section 8);
  the browser then hydrates from that data without loading it again.
- An error with a 4xx `status` property is sent with the page and becomes the response status:
  `throw Object.assign(new Error("Not found"), { status: 404 })`.
- `dehydrate: ({ bodyHtml, ...page }) => page` trims what is sent to the browser (use it only for
  content the markup already holds, such as an HTML body rendered into a `<StaticIsland>`).
  Keep every field a component reads while hydrating.

---

## 5. Async data: `asyncState` and `AsyncView`

`asyncState(loader, options)` returns `{ val, refetch }`. `val` is
`{ status: "pending" | "ready" | "error", data, error, done, stale }`.

- `loader(signal)` returns a promise or an `AsyncIterable` (streaming: `done` is false until the end).
- It runs now and again when state read **synchronously** (before the first `await`) changes.
- Options: `initialValue` (data while pending), `keepPreviousData` (show old data as
  `{ status: "ready", stale: true }` while reloading), `initial` (`{ data }` or `{ error }`: start
  from a result you already have, without loading).
- Call it inside a component or `createRoot`. It aborts the request when superseded or removed.
- On the server it never calls the loader (pending, or the `initial` result).

`<AsyncView resource pending failed stable delay>{(data, result) => node}</AsyncView>`

- `pending`: a function or node shown while pending. `failed(error, result)`: a function (or a string)
  shown on error; default is the error message.
- `delay`: milliseconds to wait before showing `pending` in browser-only renders. The server and
  hydration pass show it immediately so markup stays identical.
- By default the children function re-runs for every new result. With `stable`, it runs once per
  branch and receives read-only signals instead of values (`data.val`, `result.val`), which keeps DOM
  state, focus and scroll across streamed values and refetches.

<!--include docs/examples/fetch.jsx-->

---

## 6. Context, head and static HTML

### 6.1 Context (`bungee`)

For app-wide things (current user, theme, locale, a service) without module-level state. Each
provider has its own value, so two subtrees, two tests or two server requests never share one.

- `createContext(defaultValue?)`. Omit the default to make a provider required (using it without one
  throws a clear error). `Ctx.displayName = "Name"` improves messages.
- `<Ctx.Provider value>{() => ...}</Ctx.Provider>`: the child **must be a function**. `provide(ctx, value, fn)` is the
  same without JSX.
- `useContext(Ctx)` finds the nearest provider. Call it **while a component renders** (or in an
  effect or `onMount`). Event handlers and code after `await` have no scope: read the context during
  setup and use the result.
- `value` is read once and is not reactive. Provide a `state()` (or an object holding states) and read
  `.val` where it should update.

<!--include docs/examples/context.jsx-->

### 6.2 Document head (`bungee`)

`<Head title titleTemplate meta link jsonLd />` sets `<title>`, `<meta>`, `<link>` and JSON-LD. Every
prop may be a function. `<Head>` renders nothing and can be anywhere. Several can exist: for the same
tag, the one created last wins (a page overrides the app's defaults) and its tags disappear when it is
removed. `titleTemplate` uses `%s`. Meta/link entries are identified by `name`, `property`,
`http-equiv`, `itemprop` or `rel` (or a `key` field). Attribute values are escaped, event-handler
attributes and `javascript:` URLs are dropped.

<!--include docs/examples/head.jsx-->

### 6.3 Static HTML islands (`bungee`)

`<StaticIsland html tag class ref ... />` renders a string of **trusted** HTML as the content of one
element (default `div`): a markdown article, a CMS field. Props go to the element (`class`, `id`,
`onClick` as event delegation for what is inside). `html` may be a function for a reactive island. The
content has no bindings. During hydration the server's markup is kept as is. It is not URL-checked
and `<img onerror>` would run, so sanitize anything a visitor can write. This is the replacement for
`dangerouslySetInnerHTML`.

```jsx
import { StaticIsland } from "bungee";

export const post = <StaticIsland tag="article" class="prose" html="<p>Rendered <em>markdown</em></p>" />;
```

---

## 7. Recipes (tested)

Each recipe is a complete module that exports `App`. They are run by the test suite
(`docs/examples`, `tests/guide-test.mjs`).

### 7.1 Counter: state, derived, reactive text and attributes, events

<!--include docs/examples/counter.jsx-->

### 7.2 Todo list: `<For>`, controlled input, immutable updates, derived filters

<!--include docs/examples/todo.jsx-->

### 7.3 Form: controlled text, select and checkbox, validation, submit

<!--include docs/examples/form.jsx-->

### 7.4 Lifecycle: `onMount`, cleanup, refs, effects, conditional mounting

<!--include docs/examples/lifecycle.jsx-->

### 7.5 Data fetching, router, context and head

See section 5 (`fetch.jsx`), 4.3 (`router-app.jsx`), 6.1 (`context.jsx`) and 6.2 (`head.jsx`).

---

## 8. Server rendering and hydration

One-shot server rendering plus **one hydration step**. No streaming, no partial or lazy hydration.

**How it works.** The server runs your components against a small DOM (linkedom) and serializes it.
Each element gets a `data-hk` id (removed again during hydration) and reactive regions and lists are
bracketed by comment markers. In the browser, `hydrate()` runs the **same render function** against
that markup and claims the existing nodes instead of creating them, so nothing is replaced; only
listeners, refs and bindings are attached. If the markup does not match what the app renders, the
library warns (`hydrate(): the server markup does not match what the app renders; rendering from
scratch.`), clears the container and renders from scratch.

### 8.1 API

| API | Where | Behaviour |
|---|---|---|
| `renderToString(render, { url, data })` from `bungee/server` | server | Synchronous. Returns `{ html, head, redirect, status }`. `render` is a function returning your root JSX: `() => <App data={data} />`. `url` is the request URL (path and query). `data` is any JSON-safe object that the render function can close over. |
| `serializeSSRData(data)` | server | `<script>window.__SSR_DATA__=...</script>`, escaped so it cannot break out of the tag. Put it before your client script. |
| `hydrate(container, render, options?)` from `bungee` | browser | Attaches the app to the server's markup; returns a `dispose` function. Synchronous: listeners are attached when it returns. `options` go to `createRoot` (`onError`). |
| `loadRouteData(routes, url, { base, timeout, onError })` from `bungee/router` | server | Runs the loader of the route that `url` matches, before rendering, and returns `{ routes: { ... } }` to merge into `data`. Section 4.4. |

`renderToString` result: `redirect` is a URL when a route redirect (or `navigate()`) happened (answer with a
302); `status` is 200, 404 when no route matched or a loader error had a 4xx status, or what you set.

### 8.2 Minimal example

An app that reads server data, sets the head, and uses `onMount`. The three files are run by the
test suite: the server's HTML is hydrated with the client entry exactly as written here.

`app.jsx`

<!--include docs/examples/ssr/app.jsx-->

`entry-server.jsx` (server bundle)

<!--include docs/examples/ssr/entry-server.jsx-->

`entry-client.jsx` (browser bundle)

<!--include docs/examples/ssr/entry-client.jsx-->

### 8.3 A complete project (Vite + Express)

Layout:

```text
index.html               template with <!--ssrbungee-->, <!--ssr-outlet-->, <!--ssr-data-->
server.js                Express: Vite middleware in dev, dist/ in production
vite.config.js           (section 2)
package.json             scripts: dev, build, start
src/lib/                 the library
src/server/              the application
  entry-client.jsx       hydrate(...)
  entry-server.jsx       load(url) and render(url, data)
  routes.jsx             the route table (components + loaders), shared by App and entry-server
  App.jsx pages.jsx data.js site.js About.jsx
```

Rules that matter in this layout: script and asset paths in `index.html` start with `/`
(`/src/server/entry-client.jsx`), otherwise nested routes request `/posts/src/...` and 404; the server
entry exports `load` **and** `render`, and `render` returns `head`; `server.js` fills the template with
function replacers (a string replacement would expand `$&` and `$'` found in your content).

`index.html`

<!--include index.html-->

`server.js`

<!--include server.js-->

`package.json`

<!--include package.json-->

`src/server/entry-client.jsx`

<!--include src/server/entry-client.jsx-->

`src/server/entry-server.jsx`

<!--include src/server/entry-server.jsx-->

`src/server/routes.jsx` (the route table: components, loaders, a redirect, a lazy page)

<!--include src/server/routes.jsx-->

`src/server/App.jsx` (context provider, default head, router)

<!--include src/server/App.jsx-->

`src/server/pages.jsx` (loader-driven pages, head, static island)

<!--include src/server/pages.jsx-->

`src/server/data.js` and `src/server/site.js`

<!--include src/server/data.js-->

<!--include src/server/site.js-->

### 8.4 Rules for code that is rendered on the server

1. **No browser APIs during render.** `window`, `localStorage`, `matchMedia`, `navigator` and `Date.now()`
   based output do not exist or differ on the server. Put them in `onMount`.
   `effect()` also runs on the server (it is the binding primitive); `onMount` and `ref` do not.
2. **Both sides must start from the same state.** Pass the same JSON-safe data to both render
   functions, never derive it from the clock, randomness, window size, or storage. Change it
   afterwards in `onMount`.
3. **Create state inside components or the render function.** Module-level state is shared by every
   request on the server. Module-level JSX/elements (`const logo = <svg/>`) have no server
   counterpart and force the from-scratch render.
4. **The render function must be safe to run more than once** (the from-scratch fallback re-runs it).
5. **`lazy()` components and `asyncState` are not resolved on the server.** They render their fallback
   or pending state there, hydration renders the same, and they load in the browser afterwards. Content
   that must be in the HTML (for search engines) must not be lazy and must come from route loaders or
   the data passed to the render function. Put a lazy page's `<Head>` outside the lazy part.
6. **Static text is trusted during hydration**: a difference in plain text is not detected. Reactive
   text and attributes are corrected.
7. **Use history-mode routing** (a server never sees the `#hash`). Write `<tbody>` explicitly in
   tables (browsers insert it, which would differ from the server's markup).
8. **Page data is JSON inside the HTML.** It must survive `JSON.stringify`, must contain no secrets,
   and repeats what the HTML shows: send only what the first render needs (`dehydrate`, or select
   fields in the loader).
9. Loaders in a **nested `<Routes>`** run in the browser only (their pages are pending in the server
   HTML). Put pages that need server data in the top-level route table.
10. Hydration warnings (`hydrate(): the server markup does not match ...`) mean the browser rendered
    something different from the server: check rules 1 to 3 first.

---

## 9. Coming from React: translation table and pitfalls

| React | This library |
|---|---|
| `useState(x)` | `state(x)`; read and write `.val` inside functions |
| `useMemo(fn, deps)` | `derived(() => ...)` (dependencies are automatic) |
| `useEffect(fn, deps)` | `effect(() => ...)` (automatic dependencies, no array). Browser-only work: `onMount` |
| effect cleanup `return () => ...` | `onCleanup(fn)` inside an effect or component; or return a function from `onMount` |
| `useRef` | `{ current: null }` passed as `ref`, or a callback ref |
| `useCallback`, `React.memo` | Not needed: components run once |
| `{cond && <X />}` | `{() => cond.val && <X />}` |
| `{items.map(...)}` with `key` | `<For each={items} by={(i) => i.id}>{(item) => ...}</For>` |
| `onChange` on a text input | `onInput` (native `change` fires on blur) |
| controlled input `value` + `onChange` | `value={() => s.val}` + `onInput` |
| `className`, `style={{...}}` | `class` (or `className`) as a string; `style` object or string |
| `dangerouslySetInnerHTML` | `<StaticIsland html={...} />` |
| `createContext`/`useContext`/`<Ctx.Provider>` | same names; the provider child must be a function |
| `<Suspense>`, `React.lazy` | `lazy()` with `fallback`; `<AsyncView pending>` for data |
| error boundary | none; `createRoot(fn, { onError })` receives effect/region errors |
| portals | none |
| `react-router` | `bungee/router`: `<Routes>`, `<Link>`, `navigate`, `router` |
| React Query / `use(promise)` | `asyncState` + `<AsyncView>`, or route `load` |
| `react-helmet` | `<Head>` |
| props change, child re-renders | Props are plain values. Pass states or functions for reactive data |

Pitfalls that produce wrong code most often:

- Writing `{state.val}` or `class={cond ? "a" : "b"}` where it must change: wrap it in `() => ...`.
- Passing `state.val` to `<For each>`: pass the state (or a getter).
- Mutating `todos.val.push(x)` or `item.done = true`: nothing updates. Assign a new array/object.
- Using `onChange` for typing, or a `value` without `onInput`: the field will not track state.
- `{() => n.val && <X />}` when `n.val` can be `0`: it renders `0`. Use `n.val > 0 &&`.
- Creating `effect`/`derived`/`state` inside an event handler or `setTimeout`: no scope, never cleaned
  up (warning). Create them in the component, or use `runWithOwner(owner, ...)`.
- Calling `useContext` inside an event handler: no scope. Call it in the component body.
- Providing context with a non-function child.
- Reading `router.query` / `router.params` in a component body instead of inside a function.
- Expecting `class` to accept arrays/objects, or `innerHTML` as a prop.
- Giving `asyncState` a loader that reads state after the first `await` (not tracked).
- Using `window`/`document` while rendering an app that is server rendered.

---

## 10. Errors and warnings

| Message (start) | Cause | Fix |
|---|---|---|
| `onCleanup/effect called outside an owner ...: this cleanup will never run.` | An effect/derived/cleanup was created with no scope (event handler, timer, module level). | Create it in a component or `createRoot`; or capture `getOwner()` and use `runWithOwner`. |
| `derived: circular dependency detected` | A `derived` reads itself, directly or through another. | Break the cycle; compute from state, not from the derived. |
| `<For>: children must be a function (item, index) => node` | Children of `For` is not a function. | `<For each by>{(item) => <li>...</li>}</For>` |
| ``<For>: `each` must be an array, a state, or a getter function, got ...`` | `each` is `undefined`, `null` or a non-list. | Pass the state, a getter, or an array. |
| `list(): duplicate key "..." ignored` | `by` returned the same key twice. | Use a unique id. |
| `<a href>: blocked script URL ...` | A `javascript:` URL in `href`/`src`. | Use an event handler. |
| `<path> inside <svg> was created as an HTML element. Use xmlns="http://www.w3.org/2000/svg" ...` | A tag shared with HTML used inside SVG. | Add the SVG namespace string as `xmlns`. |
| `lazy(): module has no component export "default"` | The loaded module lacks the export. | Export default, or set `exportName`. |
| `Context.Provider: the child must be a function ...` (or `<displayName>.Provider: ...`) | A context provider got non-function children. | `{() => <Child />}` |
| `useContext(X): no Provider above this component and no default value.` | No provider for a context created without a default (or called outside a render, then the message adds why). | Add the provider; read the context while rendering. |
| `asyncState(): loader must be a function` / `... must return a promise or AsyncIterable` | Wrong loader. | Pass `async (signal) => ...`. |
| `AsyncView: children must be a render function` | Missing `(data) => node`. | Pass a function child. |
| `<Routes>: redirect from "..." leads to the same URL` / `more than N redirects in a row` | Redirect loop in the route table. | Fix the `redirect` targets. |
| `Route "...": wildcard must be the last segment` | Pattern like `/a/*/b`. | Put the wildcard last. |
| `configureRouter: unknown mode "..."` | Mode is not `history` or `hash`. | Use one of them. |
| `Link: blocked unsafe URL ...` | A `javascript:`-style `href`. | Use a normal path or URL. |
| `hydrate(): the server markup does not match what the app renders; rendering from scratch.` | The first browser render differs from the server's. | Check section 8.4 rules 1 to 3 (clock, randomness, storage, window, module-level state). |
| `flushSync: an effect re-ran more than 100 times in one update and was paused. ...` | An effect (or one it triggers) keeps writing state that it reads. The effect is paused for the rest of that update and the error is reported once. | Break the loop (read with `untrack`, or guard the write). |

---

## 11. Testing apps

Tests can run in Node with `jsdom` (or a browser runner). The recipes in section 7 are tested exactly
this way (`tests/guide-test.mjs`).

- Create the DOM and set the globals **before** importing the app: `document`, `window`, `Node`,
  `DocumentFragment`, `history`. The router reads `window.location` at import time, so the URL given to
  jsdom is the starting route, and its state is global: use a fresh process (or reset) per test file.
- Mount like the app does: `createRoot(() => appendChild(container, <App />))`.
- **Updates are applied in a microtask.** After dispatching an event call `flushSync()` (or
  `await Promise.resolve()`), then assert. Events dispatched from a script do not get a microtask
  checkpoint between them as real user events do, so flush after each simulated event: for example
  after setting an input's value and dispatching `input`, flush before dispatching `submit`.
- Simulate typing with `el.value = "x"; el.dispatchEvent(new Event("input", { bubbles: true }))`, a
  checkbox with `el.checked = true` plus a `change` event, a click with `dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }))` (the router's `Link` needs the full mouse event).
- Mock `fetch` on `globalThis` before the code under test runs; remember loaders get an `AbortSignal`.
- Wait for async data with a short `setTimeout` or by awaiting your mock's promises.
- For server rendering: build a server bundle, call `renderToString`, load `html` and `head` into
  jsdom, set `window.__SSR_DATA__`, then call `hydrate` and assert that the nodes are the same objects
  and that there are no console warnings.

```js
import { JSDOM } from "jsdom";

const dom = new JSDOM(`<!doctype html><body><div id="root"></div></body>`, { url: "http://localhost/" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Node: dom.window.Node,
  DocumentFragment: dom.window.DocumentFragment,
  history: dom.window.history,
});
const lib = await import("./build/app-bundle.mjs"); // exports createRoot, appendChild, flushSync, App
const root = document.getElementById("root");
lib.createRoot(() => lib.appendChild(root, lib.App({})));

root.querySelector("#inc").dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
lib.flushSync();
console.log(root.querySelector("#label").textContent);
```

---

## 12. Checklist before you answer

- [ ] Every value that changes on screen is inside a function (`{() => ...}`, `attr={() => ...}`).
- [ ] State is replaced, not mutated; `For` gets the state, with a unique `by`.
- [ ] Text inputs use `value` + `onInput`.
- [ ] Imports use the public entry points (`bungee`, `bungee/router`, `bungee/server`).
- [ ] Effects, derived and states are created inside components or `createRoot`.
- [ ] Context providers have a function child; `useContext` runs during render.
- [ ] Browser-only code is in `onMount`; nothing reads `window`/`localStorage` while rendering.
- [ ] Server-rendered apps: initial state comes from the same JSON-safe data passed to both render functions; content for search engines is not lazy.
- [ ] Client entry uses `hydrate(...)` with the same render function as the server; `index.html` paths start with `/`.
- [ ] You used only APIs from this document.

## 13. Not available (do not generate code that assumes these)

Hooks, a virtual DOM, error boundary components, portals, transitions/animations, a devtools
extension, scroll-to-anchor and scroll restoration, focus management on navigation, hash-mode server
rendering, server prefetch of loaders in nested `<Routes>`, streaming or partial hydration, a
data cache shared between routes, and HMR that preserves component state.
