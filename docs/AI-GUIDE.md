# ui lib: guide for AI code generation

Sections 4.4, 5, 6 and 8 are only needed for route data loaders, async data,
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
import {
  state,
  derived,
  effect,
  For,
  onMount,
  onCleanup,
  createRoot,
  appendChild,
} from "bungee";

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
      <p>{() => `Count ${count.val}, double ${double.val}`}</p>{" "}
      {/* reactive text: a FUNCTION */}
      <p class={() => (count.val > 5 ? "hot" : "")}>status</p>{" "}
      {/* reactive attribute: a FUNCTION */}
      <button onClick={() => count.val++}>+</button>{" "}
      {/* events: onClick, onInput, onSubmit, ... */}
      <input
        value={() => count.val}
        onInput={(e) => (count.val = Number(e.target.value))}
      />
      {() => count.val > 0 && <b>positive</b>}{" "}
      {/* conditional: a function that returns a node or false */}
      <For each={items} by={(item) => item.id}>
        {(item, index) => (
          <li>
            {() => index()}: {item.name}
          </li>
        )}{" "}
        {/* index is a function */}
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

| Import path          | Public APIs                                                                                                                                                                                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bungee`             | `state`, `derived`, `effect`, `createRoot`, `getOwner`, `runWithOwner`, `onCleanup`, `onMount`, `untrack`, `lazy`, `For`, `list`, `hydrate`, `el`, `appendChild`, `flushSync`, `createContext`, `provide`, `useContext`, `asyncState`, `AsyncView`, `Head`, `StaticIsland`, `getSSRData`, `isServer` |
| `bungee/router`      | `Routes`, `Link`, `navigate`, `setQuery`, `back`, `forward`, `go`, `router`, `configureRouter`, `matchPath`, `loadRouteData`, `href`, `isActive`, `parseQuery`, `stringifyQuery`                                                                                                                     |
| `bungee/server`      | `renderToString`, `serializeSSRData`, `renderHead`                                                                                                                                                                                                                                                   |
| `bungee/jsx-runtime` | `Fragment`, `jsx`, `jsxs`, `jsxDEV`                                                                                                                                                                                                                                                                  |

Do not import the individual `src/lib/*-cla.js` files. The package's barrel files export only the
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
Importing `bungee/server` installs linkedom's `document`, `Node` and `DocumentFragment` on
`globalThis`. Do not import it in a process that already has a real DOM (jsdom tests or browser
code), or from code that reaches the browser bundle. `linkedom` is an optional peer dependency for
browser-only users. Install it explicitly when using `bungee/server`.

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

`createRoot(fn, { onError })` passes `dispose` to `fn` and returns what `fn` returns.
`onError(err)` receives errors from effects, reactive regions, list rows, `onMount` and `fn` itself. The part that threw is left empty and the rest keeps working. If `fn` itself throws and `onError` handles it, the root is disposed and `createRoot` returns `undefined`. A nested root's handler wins. A handler that throws passes its error to the next one up. Without a handler, errors are thrown on the first run or reported with `reportError`/`console.error`.

---

## 3. Core API

### 3.1 State

| API              | Behaviour                                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state(initial)` | `{ val }`. Reading `.val` inside an effect, `derived`, or a reactive function subscribes it. Writing `.val` schedules the subscribers. Writing a value that is `Object.is`-equal does nothing.                                                                                        |
| `derived(fn)`    | `{ val }`, read-only (assigning throws). Lazy: `fn` does not run until first read, the result is cached, and it is recomputed on the next read after a dependency changed. A derived that depends on itself throws `derived: circular dependency detected`. Keep `fn` pure.           |
| `effect(fn)`     | Runs `fn` immediately and again when state read inside it changes. Returns a `dispose` function. Inside `fn`, `onCleanup(cb)` registers a callback run before the next run and when the scope is disposed. Writing state inside an effect is allowed. Effects also run on the server. |
| `untrack(fn)`    | Runs `fn` without subscribing to what it reads; returns its result.                                                                                                                                                                                                                   |
| `flushSync()`    | Applies pending updates now. Inside an effect it does nothing; the running flush picks up the changes.                                                                                                                                                                                |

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

| API                                      | Behaviour                                                                                                                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createRoot(fn, { onError }?)`           | Runs `fn(dispose)` in a new top scope and returns `fn`'s result. Not disposed with its parent: call `dispose()`.                                                                               |
| `onCleanup(fn)`                          | Runs `fn` when the current scope is disposed (or before an effect re-runs). Outside any scope it warns: `onCleanup/effect called outside an owner (...): this cleanup will never run.`         |
| `onMount(fn)`                            | Runs `fn` after the component is in the page, in the browser only (never on the server). If `fn` returns a function it is run as cleanup. The owner is restored, so `useContext` works inside. |
| `getOwner()` / `runWithOwner(owner, fn)` | Capture the current scope and run code later inside it: use this for effects created in timers, event handlers or after `await`.                                                               |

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

| Prop                                               | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `class` / `className`                              | A **string**. Arrays and objects are not supported (`class={["a","b"]}` gives `class="a,b"`). Build the string: ``class={() => `btn ${active.val ? "on" : ""}`}``.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `style`                                            | A string, or an object (`{ color: "red", "--x": 1 }`). Either can be a function. Numbers are written as is, with no `px` added. `null` or `false` removes a property.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `htmlFor` / `for`                                  | The `for` attribute of a label. `tabIndex`, `readOnly` and similar camelCase DOM names work.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `onClick`, `onInput`, `onSubmit`, `onKeyDown`, ... | Any function under a prop named `on` plus a letter is an event listener (native event object). The name after `on` is lower-cased: `onKeyDown` listens for `keydown`, `onMyThing` for `mything`. `onDoubleClick` maps to `dblclick`. Not delegated, no synthetic events. A reactive attribute whose name starts with `on` cannot be used.                                                                                                                                                                                                                                                                                                                 |
| any prop given a **function** (not an event)       | Reactive: re-evaluated when its state changes. `disabled={() => !valid.val}`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| boolean attributes                                 | `true` sets the attribute (`hidden=""`); `false`, `null` and `undefined` remove it. `aria-*`, `draggable`, `spellcheck` and `contenteditable` get the strings `"true"`/`"false"`, because absence means something different for them.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `value`, `checked`, `selected`, ...                | Set as DOM properties: `value`, `checked`, `selected`, `indeterminate`, `muted`, `defaultValue`, `defaultChecked`. A controlled input is `value={() => text.val}` plus `onInput`; a checkbox uses `checked` plus `onChange`. For `<select>` set `value` on the select and render `<option>`s. A reactive `value` or `checked` is restored to the state's value after handled `input`/`change` events (and `click` for `checked`), so a rejected edit cannot leave the field out of sync. Without a handler the binding is one-way and the user can still type. It is not rewritten during IME composition or while a number input holds unparseable text. |
| `ref`                                              | A function `(el) => ...` or an object `{ current: null }`. Called once the element and its children exist (browser only, not on the server).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `key`                                              | Ignored. Keys for lists go on `<For by>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `innerHTML`, `textContent`                         | **Not supported as props** (`innerHTML` would become a meaningless attribute). Use `<StaticIsland html=...>` (section 6.3) or set it from a `ref`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| URL attributes                                     | `href`, `xlink:href`, `src`, `action`, `formaction`, `data`, `poster`, `cite` and `background` block `javascript:` and `vbscript:` URLs with a console warning. Whitespace and control characters inside the scheme are ignored; other schemes pass through.                                                                                                                                                                                                                                                                                                                                                                                              |
| SVG                                                | `<svg>`, `<path>`, `<g>`, ... are created in the SVG namespace automatically; camelCase attributes (`strokeWidth`) are accepted. Tags shared with HTML (`a`, `title`, `style`, `script`) inside SVG need `xmlns="http://www.w3.org/2000/svg"`.                                                                                                                                                                                                                                                                                                                                                                                                            |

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
  return (
    <Badge label="Inbox" count={unread}>
      <em>new</em>
    </Badge>
  );
}
```

A component may return an array, a fragment, `null`, or a function.

### 3.4 Lists

`<For each by fallback>{(item, index) => node}</For>`

| Prop       | Meaning                                                                                                                                                                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `each`     | A `state`/`derived`, a getter function, or a plain array. An array is rendered once and never updates. Pass the state itself, **not** `state.val`. A state holding `null`, `undefined` or a non-array renders an empty list; other invalid values throw. |
| `by`       | `(item, index) => key`; it defaults to the item itself. Keys must be unique and stable. Duplicate keys are ignored with a warning.                                                                                                                       |
| `fallback` | A function, node or text shown when the list is empty. A function is called each time the list becomes empty, so its JSX is built only when needed.                                                                                                      |
| children   | A function `(item, index) => node`. **`index` is a function**: call `index()` inside a reactive spot.                                                                                                                                                    |

Row behaviour: rows are kept, moved and removed by key. A row's function runs again only when the
item at that key is a **different object**. Mutating an item in place does nothing. Update immutably:
`todos.val = todos.val.map((t) => (t.id === id ? { ...t, done: !t.done } : t))`. For something inside
a row that must change while the item stays the same object, give it its own state or read a state
inside a function.

If a row render function throws, that row is skipped and retried on the next update. Other rows are still placed, and the first error is reported.

`list(itemsState, keyFn, renderItem)` is the function behind `<For>`. `itemsState` must be state-like (`{ val }`), not a getter or array. `keyFn(item, index)` returns the key, and `renderItem(item, index)` receives `index` as a function. It returns a fragment; use `<For>` in JSX.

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
          case "a":
            return <p>Tab A</p>;
          case "b":
            return <p>Tab B</p>;
          default:
            return null;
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

The module loads once and is shared. While loading, and on the server, instances show the fallback. A function `fallback` receives the props passed to the component. Without an `error` option, a failed load renders nothing and the error is reported. `preload()` resolves to `null` on failure. If the loaded module is itself a function, it is used as the component.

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

| Field                           | Meaning                                                                                                                                                                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `component`                     | `({ params, data }) => node`. `data` exists only when the route has `load`. May be a `lazy()` component.                                                                                                                                       |
| `redirect`                      | A path string, `{ path, query, hash }`, or `(params) => target`. Current `?query` and `#hash` are kept unless the target provides its own. Nested `<Routes base>` prefixes its base onto targets starting with `/`. External URLs are allowed. |
| `load`                          | Route data loader, section 4.4.                                                                                                                                                                                                                |
| `dehydrate`, `keepPreviousData` | Options for loaders, section 4.4.                                                                                                                                                                                                              |
| `keepQuery`                     | Redirect option: `false` drops the current query and hash; default is `true`.                                                                                                                                                                  |

Patterns: static `/about`, parameter `/users/:id`, optional parameter `/posts/:page?`, wildcard as the
last segment `/files/*path` (the rest of the path as `params.path`), and a bare `*` for "everything
below" (used with nested routes). The **most specific** matching pattern wins, whatever the order.
`params` values are decoded strings. `fallback` (a function or node) shows when nothing matches.
A pattern that ends exactly beats one that continues with an optional or wildcard segment (`/users` beats `/users/*`); ties keep declaration order. A route component is re-mounted when the matched route or its params change. Query and hash changes do not re-mount it, so read `router.query` inside functions. A URL outside the configured `base` matches no route, so the fallback shows; `/a/` and `/a` are the same location. Redirects stop after 10 in a row, or when one leads to the same URL; the fallback shows and an error is logged.

Nested routes: give the parent a pattern ending in `/*`, and render `<Routes base="/docs">` inside it
with patterns relative to that base. The parent stays mounted while the nested route changes.

```jsx
import { Routes, Link } from "@dom-router";

let docsMounts = 0;
export const mounts = () => docsMounts; // only so the test can check the layout is not re-created

// The parent route ends with /*: it matches every path below /docs, so this layout stays mounted
function Docs() {
  docsMounts++;
  return (
    <section id="docs">
      <nav>
        <Link href="/docs" exact>
          Intro
        </Link>{" "}
        <Link href="/docs/install">Install</Link>
      </nav>
      {/* Nested <Routes>: base is the path the parent matched; patterns below are relative to it */}
      <Routes
        base="/docs"
        routes={{
          "/": () => <h2 id="intro">Intro</h2>,
          "/:page": ({ params }) => <h2 id="page">Page {params.page}</h2>,
          "/new": () => <h2 id="new-page">What is new</h2>, // declared after /:page, still wins for /docs/new
        }}
      />
    </section>
  );
}

export function App() {
  return (
    <Routes
      routes={{ "/": () => <h1 id="home">Home</h1>, "/docs/*": Docs }}
      fallback={() => <p id="nf">Not found</p>}
    />
  );
}
```

### 4.2 Navigation

| API                                                                        | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<Link href replace state scroll activeClass exact class onClick ref ...>` | An `<a>` that navigates without reloading. `href` may be a string, `{ path, query, hash }`, or a reactive function returning either. `class` and `className` may be functions. `replace` replaces the history entry; `state` and `scroll` are passed to `navigate`. Adds `activeClass` (and `aria-current="page"`) when it matches; `exact` requires the same path. Other props go to the anchor. External URLs, modified clicks (meta, ctrl, shift, alt, non-left button), non-`_self` targets, `download` and already-prevented events are not intercepted. Allowed schemes are relative, `http(s)`, `mailto`, `tel` and `sms`; others are dropped with a console warning. `//host` and `\\host` count as external. |
| `navigate(to, { replace, state, scroll })`                                 | `to` is a string (`"/users/2"`, `"?page=2"`, `"#section"`, relative paths) or `{ path?, query?, hash? }`. `scroll` (default true) scrolls to the top when the path changes. A same-path target with only `query` keeps the current hash; a new path starts without one. External URLs do a real browser navigation (`replace` uses `location.replace`). Navigating to the current location with the same `state` does nothing. During server rendering it records a redirect instead. Unsafe schemes throw a `TypeError`; `href()` does too.                                                                                                                                                                          |
| `setQuery(updates, options)`                                               | Merges `updates` into the query string. `null`, `undefined` and `false` remove a key; arrays repeat the key. It passes `scroll: false` by default. Pass `{ replace: true }` for things like typing in a search box.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `router`                                                                   | Reactive getters: `router.path`, `router.query` (frozen object; repeated keys become arrays), `router.hash`, `router.params` (innermost `<Routes>`), `router.state`, `router.mode`. **Read them inside functions** (`{() => router.query.q}`). Also `router.navigate`, `setQuery`, `back`, `forward`, `go`, `href`, `isActive`, `matchPath`.                                                                                                                                                                                                                                                                                                                                                                          |
| `href(to)`, `isActive(to, { exact })`, `matchPath(pattern, path)`          | Build a URL, test the current location, match a pattern (returns params or `null`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `parseQuery(search)`, `stringifyQuery(obj)`                                | Query string helpers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The router scrolls to the top when the path changes, but it does not scroll to `#anchor` targets, manage
scroll restoration (the browser's default applies) or move focus on navigation. Add that yourself when you
need it.

### 4.3 A router app

```jsx
import { Routes, Link, navigate, setQuery, router } from "@dom-router";
import { AsyncView } from "@dom-async";

const users = { 1: { name: "Ada" }, 2: { name: "Grace" } };

function Home() {
  return <h1 id="home">Home</h1>;
}

// A route with `load` gets `data`, a resource for <AsyncView>
function User({ params, data }) {
  return (
    <AsyncView
      resource={data}
      failed={(e) => <p id="user-error">{e.message}</p>}
    >
      {(user) => (
        <h1 id="user">
          {user.name} (#{params.id})
        </h1>
      )}
    </AsyncView>
  );
}

function Search() {
  // router.query is reactive: read it inside a function
  return (
    <div>
      <input
        id="q"
        value={() => router.query.q ?? ""}
        onInput={(e) =>
          setQuery({ q: e.target.value || null }, { replace: true })
        }
      />
      <p id="results">
        {() => `Searching for: ${router.query.q ?? "nothing"}`}
      </p>
    </div>
  );
}

export const routes = {
  "/": Home,
  "/users/:id": {
    component: User,
    load: async ({ params }) => {
      const user = users[params.id];
      if (!user)
        throw Object.assign(new Error("No such user"), { status: 404 });
      return user;
    },
  },
  "/search": Search,
  "/old-home": { redirect: "/" },
};

export function App() {
  return (
    <div>
      <nav>
        <Link href="/" exact activeClass="active">
          Home
        </Link>{" "}
        <Link href="/users/1" activeClass="active">
          Ada
        </Link>{" "}
        <Link href="/users/2" activeClass="active">
          Grace
        </Link>{" "}
        <Link href="/search" activeClass="active">
          Search
        </Link>
      </nav>
      <main>
        <Routes routes={routes} fallback={() => <p id="nf">Not found</p>} />
      </main>
      <button id="go" onClick={() => navigate("/users/2")}>
        Go to Grace
      </button>
    </div>
  );
}
```

### 4.4 Route data loaders

A route with `load` has its data loaded for it. The component receives `data`, a resource for
`<AsyncView>`.

```jsx
import { Routes } from "bungee/router";
import { AsyncView } from "bungee";

function Post({ params, data }) {
  return (
    <AsyncView resource={data}>{(post) => <h1>{post.title}</h1>}</AsyncView>
  );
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

- `load({ params, query, search, signal })` must return a promise (use `async`) or an `AsyncIterable`. A plain value works in server-side `loadRouteData` but fails in the browser with `asyncState(): loader must return a promise or AsyncIterable`; an `AsyncIterable` works only in the browser because `loadRouteData` does not stream. `signal` aborts when the
  user leaves the route.
- The resource starts loading when the route matches (in parallel with a lazy component).
- A **change of the query string reloads** the data without re-mounting the route; a hash change does
  not. `keepPreviousData: true` on the route keeps the old data shown (`result.stale`) meanwhile.
- `data.refetch()` reloads on demand.
- On the server, `loadRouteData(routes, url)` runs the matching loader before rendering (section 8);
  the browser uses that data only for the first render. Coming back to the page later loads fresh data.
- An error with a 4xx `status` property is sent with the page and becomes the response status:
  `throw Object.assign(new Error("Not found"), { status: 404 })`.
- `dehydrate: ({ bodyHtml, ...page }) => page` trims what is sent to the browser (use it only for
  content the markup already holds, such as an HTML body rendered into a `<StaticIsland>`). Keep every field a component reads while hydrating. This trimming applies only to the hydration render; another render, such as a from-scratch retry after a mismatch, loads the route data again.
- `loadRouteData(routes, url, { base, timeout, onError })` runs only the first matching route loader. `timeout` is milliseconds (default 5000) and aborts the loader signal. A 4xx failure is sent to the page as an error result; other failures go to `onError` (default `console.error`) and the browser loads the data itself. A route with `redirect` or without `load` yields no data.
- For nested `<Routes base="/docs">`, call `loadRouteData(nestedRoutes, url, { base: "/docs" })` and merge its `routes` into page data. Do not spread two results over each other, because the second `routes` key replaces the first.

---

## 5. Async data: `asyncState` and `AsyncView`

`asyncState(loader, options)` returns `{ val, refetch }`. `val` is
`{ status: "pending" | "ready" | "error", data, error, done, stale }`.

- `loader(signal)` returns a promise or an `AsyncIterable` (streaming: `done` is false until the end). `refetch()` aborts the active request and starts another; it does nothing after disposal. A stream that ends without yielding becomes `ready` with `initialValue`. On error, `data` holds the last streamed value, the previous data when `keepPreviousData` is on, or otherwise `initialValue`.
- It runs now and again when state read **synchronously** (before the first `await`) changes.
- Options: `initialValue` (data while pending), `keepPreviousData` (show old data as
  `{ status: "ready", stale: true }` while reloading), `initial` (`{ data }` or `{ error }`: start
  from a result you already have, without loading).
- Call it inside a component or `createRoot`. It aborts the request when superseded or removed.
- On the server it never calls the loader (pending, or the `initial` result).

`<AsyncView resource pending failed stable>{(data, result) => node}</AsyncView>`

- `pending`: a function or node shown while pending.
- `failed(error, result)`: a function, node or string shown on error; default is the error message. With `stable`, it receives read-only signals (`error.val`, `result.val`), and a new error rebuilds the failed view. The rule is: `stable` gives signals, otherwise plain values.
- By default the children function re-runs for every new result. With `stable`, it runs once per
  branch and receives read-only signals instead of values (`data.val`, `result.val`), which keeps DOM
  state, focus and scroll across streamed values and refetches. Prefer function values for `pending`
  and `failed`, since a single Node can only be in one place. With `stable`, `data` is state-like and
  works directly as `<For each={data}>`.

```jsx
import { state } from "@dom-lib";
import { asyncState, AsyncView } from "@dom-async";

export function App() {
  const userId = state(1);

  // The loader re-runs when state it reads SYNCHRONOUSLY changes: read before the first await.
  // `signal` aborts the request when it is superseded or the component goes away.
  const user = asyncState(
    async (signal) => {
      const id = userId.val;
      const res = await fetch(`/api/users/${id}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    { keepPreviousData: true }, // show the old data (result.stale) while the next loads
  );

  return (
    <section>
      <button id="next" onClick={() => userId.val++}>
        Next user
      </button>
      <button id="reload" onClick={() => user.refetch()}>
        Reload
      </button>
      <AsyncView
        resource={user}
        pending={() => <p id="pending">Loading…</p>}
        failed={(err) => <p id="failed">Failed: {err.message}</p>}
      >
        {(data, result) => (
          <p id="user" class={result.stale ? "stale" : ""}>
            {data.name}
          </p>
        )}
      </AsyncView>
    </section>
  );
}
```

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
  `.val` where it should update. The nearest provider wins; sibling providers of one context are independent. A provider adds no DOM and does not take part in hydration. `createContext(undefined)` counts as having a default; call it with no arguments to require a provider. On the server, build the value inside the render function for each request and derive it from `getSSRData()` so the browser starts from the same value.

```jsx
import { state } from "@dom-lib";
import { createContext, useContext } from "@dom-context";

const Theme = createContext(); // no default: using it without a provider is an error
Theme.displayName = "Theme";

// The child of a provider must be a function, so it is created inside the provider
function ThemeProvider({ children }) {
  const mode = state("light");
  const theme = {
    mode,
    toggle: () => (mode.val = mode.val === "light" ? "dark" : "light"),
  };
  return <Theme.Provider value={theme}>{children}</Theme.Provider>;
}

function ToggleButton() {
  const theme = useContext(Theme); // read while rendering, then use it in handlers
  return (
    <button id="toggle" onClick={theme.toggle}>
      {() => `Mode: ${theme.mode.val}`}
    </button>
  );
}

function Page() {
  const theme = useContext(Theme);
  return (
    <div id="page" class={() => `page ${theme.mode.val}`}>
      <ToggleButton />
    </div>
  );
}

export function App() {
  return <ThemeProvider>{() => <Page />}</ThemeProvider>;
}
```

### 6.2 Document head (`bungee`)

`<Head title titleTemplate meta link jsonLd />` sets `<title>`, `<meta>`, `<link>` and JSON-LD. Every prop may be a function. `<Head>` renders nothing and can be anywhere. Several can exist: for the same tag, the one created last wins (a page overrides the app's defaults) and its tags disappear when it is removed. `titleTemplate` replaces the first `%s` in the winning title. Meta/link tags are identified by a key derived from their attributes: for `meta`, `charset`, `name`, `property`, `http-equiv` or `itemprop`; for `link`, `rel` plus `hreflang` and `media`. A `key` can also be set manually. A meta or link with no derivable key is silently dropped. `jsonLd` is one slot, so the last `<Head>` wins; `<` is escaped inside the script. Attribute values of `null`, `undefined` and `false` are skipped; `true` writes an empty attribute. Tags carry `data-head` attributes. In the browser the server tags are adopted and updated in a microtask. Attribute values are escaped, event-handler attributes and `javascript:` URLs are dropped.

```jsx
import { state } from "@dom-lib";
import { Head } from "@dom-head";

export function App() {
  const page = state("home");
  return (
    <div>
      {/* Defaults for every page */}
      <Head
        titleTemplate="%s · My site"
        title="Site"
        meta={[{ name: "description", content: "Default description" }]}
      />
      <button
        id="toggle"
        onClick={() => (page.val = page.val === "home" ? "post" : "home")}
      >
        toggle
      </button>
      {/* While this is mounted, its tags win; when it goes away the defaults come back */}
      {() =>
        page.val === "post" && (
          <Head
            title="A post"
            meta={[{ name: "description", content: "About the post" }]}
            link={[{ rel: "canonical", href: "https://example.com/post" }]}
          />
        )
      }
    </div>
  );
}
```

### 6.3 Static HTML islands (`bungee`)

`<StaticIsland html tag class ref ... />` renders a string of **trusted** HTML as the content of one element (default `div`): a markdown article, a CMS field. Props go to the element (`class`, `id`, `onClick` as event delegation for what is inside). `html` may be a function for a reactive island. The content has no bindings and `children` are ignored. `ref` runs after the content is in place (browser only), so it can post-process the HTML. During hydration the content is neither visited nor compared, so a change between build and load is not detected; the next reactive change replaces it. It is not URL-checked and `<img onerror>` would run, so sanitize anything a visitor can write. This is the replacement for `dangerouslySetInnerHTML`.

```jsx
import { StaticIsland } from "bungee";

export const post = (
  <StaticIsland
    tag="article"
    class="prose"
    html="<p>Rendered <em>markdown</em></p>"
  />
);
```

---

## 7. Recipes (tested)

Each recipe is a complete module that exports `App`. They are run by the test suite
(`docs/examples`, `tests/guide-test.mjs`).

### 7.1 Counter: state, derived, reactive text and attributes, events

```jsx
import { state, derived } from "@dom-lib";

export function App() {
  const count = state(0); // read and write with .val
  const doubled = derived(() => count.val * 2); // cached, recomputed when count changes

  return (
    <div>
      {/* Reactive text: a function child. {count.val} without () => would be read once. */}
      <p id="label">
        Count: {() => count.val} (doubled: {() => doubled.val})
      </p>
      {/* Reactive attributes: a function value. Events: onClick, onInput, ... */}
      <button
        id="dec"
        disabled={() => count.val <= 0}
        onClick={() => count.val--}
      >
        -
      </button>
      <button id="inc" onClick={() => count.val++}>
        +
      </button>
      <p id="size" class={() => (count.val > 2 ? "big" : "small")}>
        {() => (count.val > 2 ? "big" : "small")}
      </p>
    </div>
  );
}
```

### 7.2 Todo list: `<For>`, controlled input, immutable updates, derived filters

```jsx
import { state, derived, For } from "@dom-lib";

export function App() {
  const todos = state([]); // always replace the array, never mutate it
  const text = state("");
  const filter = state("all"); // "all" | "open" | "done"
  let nextId = 1; // plain variables are fine for things that never show on screen

  const visible = derived(() =>
    todos.val.filter(
      (t) => filter.val === "all" || (filter.val === "done") === t.done,
    ),
  );
  const openCount = derived(() => todos.val.filter((t) => !t.done).length);

  const add = (e) => {
    e.preventDefault();
    const title = text.val.trim();
    if (!title) return;
    todos.val = [...todos.val, { id: nextId++, title, done: false }];
    text.val = "";
  };
  const toggle = (id) =>
    (todos.val = todos.val.map((t) =>
      t.id === id ? { ...t, done: !t.done } : t,
    ));
  const remove = (id) => (todos.val = todos.val.filter((t) => t.id !== id));

  return (
    <main>
      <form id="add" onSubmit={add}>
        {/* Controlled input: reactive value + onInput (not onChange: that fires on blur) */}
        <input
          id="new"
          value={() => text.val}
          onInput={(e) => (text.val = e.target.value)}
          placeholder="What needs doing?"
        />
        <button type="submit">Add</button>
      </form>
      <p id="count">{() => `${openCount.val} open`}</p>
      <ul id="list">
        {/* by = stable key. A row is rebuilt only when its item object is replaced. */}
        <For
          each={visible}
          by={(t) => t.id}
          fallback={() => <li class="empty">Nothing here</li>}
        >
          {(t) => (
            <li class={t.done ? "done" : ""}>
              <input
                type="checkbox"
                checked={t.done}
                onChange={() => toggle(t.id)}
              />
              <span>{t.title}</span>
              <button class="remove" onClick={() => remove(t.id)}>
                x
              </button>
            </li>
          )}
        </For>
      </ul>
      <nav>
        {["all", "open", "done"].map((f) => (
          <button
            class={() => (filter.val === f ? "on" : "")}
            onClick={() => (filter.val = f)}
          >
            {f}
          </button>
        ))}
      </nav>
    </main>
  );
}
```

### 7.3 Form: controlled text, select and checkbox, validation, submit

```jsx
import { state, derived } from "@dom-lib";

export function App() {
  const name = state("");
  const plan = state("free");
  const agree = state(false);
  const submitted = state(null);

  const errors = derived(() => {
    const e = {};
    if (name.val.trim().length < 2) e.name = "Name needs at least 2 characters";
    if (!agree.val) e.agree = "You must accept the terms";
    return e;
  });
  const valid = derived(() => Object.keys(errors.val).length === 0);

  const submit = (e) => {
    e.preventDefault();
    if (valid.val) submitted.val = { name: name.val.trim(), plan: plan.val };
  };

  return (
    <form id="signup" onSubmit={submit}>
      <label htmlFor="name">Name</label>
      <input
        id="name"
        value={() => name.val}
        onInput={(e) => (name.val = e.target.value)}
      />
      <small class="err" id="name-error">
        {() => errors.val.name ?? ""}
      </small>

      <select
        id="plan"
        value={() => plan.val}
        onChange={(e) => (plan.val = e.target.value)}
      >
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>

      <label>
        <input
          id="agree"
          type="checkbox"
          checked={() => agree.val}
          onChange={(e) => (agree.val = e.target.checked)}
        />{" "}
        I agree
      </label>
      <small class="err" id="agree-error">
        {() => errors.val.agree ?? ""}
      </small>

      <button type="submit" disabled={() => !valid.val}>
        Sign up
      </button>
      {/* A function child may return a node, text, an array, or null/false for nothing */}
      {() =>
        submitted.val && (
          <p id="done">
            Welcome {submitted.val.name} ({submitted.val.plan})
          </p>
        )
      }
    </form>
  );
}
```

### 7.4 Lifecycle: `onMount`, cleanup, refs, effects, conditional mounting

```jsx
import { state, effect, onMount } from "@dom-lib";

function Ticker() {
  const ticks = state(0);
  const input = { current: null }; // a ref object; a callback ref also works: ref={(el) => ...}

  // Browser only (never runs on the server). Runs after the component is in the page.
  onMount(() => {
    input.current.focus();
    const id = setInterval(() => ticks.val++, 1000);
    const disposeTitle = effect(() => {
      document.title = `ticks: ${ticks.val}`;
    });
    return () => {
      clearInterval(id);
      disposeTitle();
    }; // cleanup: runs when the component is removed
  });

  return (
    <div id="ticker">
      <input ref={input} placeholder="focused on mount" />
      <span id="ticks">{() => ticks.val}</span>
    </div>
  );
}

export function App() {
  const show = state(true);
  return (
    <div>
      <button id="toggle" onClick={() => (show.val = !show.val)}>
        toggle
      </button>
      {() => show.val && <Ticker />}
    </div>
  );
}
```

### 7.5 Data fetching, router, context and head

See section 5 (`fetch.jsx`), 4.3 (`router-app.jsx`), 6.1 (`context.jsx`) and 6.2 (`head.jsx`).

---

## 8. Server rendering and hydration

One-shot server rendering plus **one hydration step**. No streaming, no partial or lazy hydration.

**How it works.** The server runs your components against a small DOM (linkedom) and serializes it.
Each element gets a `data-hk` id (removed again during hydration) and reactive regions and lists are bracketed by comment markers. In the browser, `hydrate()` runs the **same render function** against that markup and claims the existing nodes instead of creating them, so nothing is replaced; only listeners, refs and bindings are attached. If the markup does not match what the app renders, the library warns (`hydrate(): the server markup does not match what the app renders; rendering from scratch.`), clears the container and renders from scratch.

### 8.1 API

| API                                                                           | Where   | Behaviour                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderToString(render, { url, data })` from `bungee/server`                  | server  | Synchronous. Returns `{ html, head, redirect, status }`. `render` is a function returning your root JSX: `() => <App data={data} />`. `url` is the request URL (path and query). `data` is any JSON-safe object that the render function can close over and read during rendering with `getSSRData()`. In the browser, `getSSRData()` returns `window.__SSR_DATA__`. |
| `serializeSSRData(data)`                                                      | server  | Pass the same `data` object given to `renderToString`. Route `dehydrate` works through `toJSON`, so cloning first loses the trimmed form. Output escapes `<` and U+2028/U+2029. Put it before your client script.                                                                                                                                                    |
| `hydrate(container, render, options?)` from `bungee`                          | browser | Attaches the app to the server's markup; returns a `dispose` function. Synchronous: listeners are attached when it returns. `options` go to `createRoot` (`onError`).                                                                                                                                                                                                |
| `loadRouteData(routes, url, { base, timeout, onError })` from `bungee/router` | server  | Runs the loader of the route that `url` matches, before rendering, and returns `{ routes: { ... } }` to merge into `data`. Section 4.4.                                                                                                                                                                                                                              |

`renderToString` result: `redirect` is a URL when a route redirect or `navigate()` happened; in that case `status` is 302. Otherwise `status` is 200, 404 when no route matched, or a loader's 4xx status. App code cannot set it.

### 8.2 Minimal example

An app that reads server data, sets the head, and uses `onMount`. The three files are run by the
test suite: the server's HTML is hydrated with the client entry exactly as written here.

`app.jsx`

```jsx
import { state, onMount } from "@dom-lib";
import { Head } from "@dom-head";

export function App({ data }) {
  const count = state(0);
  const ready = state(false);
  const user = data?.user ?? "guest"; // the same object on the server and in the browser
  onMount(() => (ready.val = true)); // browser only

  return (
    <main>
      <Head
        title={`Hello ${user}`}
        meta={[{ name: "description", content: "SSR example" }]}
      />
      <h1>Hello {user}</h1>
      <button id="inc" onClick={() => count.val++}>
        Clicked {() => count.val} times
      </button>
      <p id="js">{() => (ready.val ? "JS is on" : "no JS yet")}</p>
    </main>
  );
}
```

`entry-server.jsx` (server bundle)

```jsx
import { renderToString, serializeSSRData } from "@dom-server";
import { App } from "./app";

export function render(url, data) {
  const { html, head, redirect, status } = renderToString(
    () => <App data={data} />,
    { url, data },
  );
  return { html, head, redirect, status, dataScript: serializeSSRData(data) };
}
```

`entry-client.jsx` (browser bundle)

```jsx
import { hydrate } from "@dom-lib";
import { App } from "./app";

// Same render function as the server. Synchronous: listeners are attached when it returns.
const data = window.__SSR_DATA__ ?? {};
hydrate(document.getElementById("app"), () => <App data={data} />);
```

### 8.3 A complete project (Vite + Express)

Layout:

```text
index.html               template with <!--ssr-head-->, <!--ssr-outlet-->, <!--ssr-data-->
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

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link
      rel="stylesheet"
      href="https://cdn.jsdelivr.net/npm/@picocss/pico@2/css/pico.min.css"
    />
    <!--ssr-head-->
  </head>
  <body>
    <!-- for index.js -->
    <div id="app"><!--ssr-outlet--></div>
    <!--ssr-data-->
    <!-- <script type="module" src="src/main.jsx"></script> -->
    <script type="module" src="/src/server/entry-client.jsx"></script>
  </body>
</html>
```

`server.js`

```js
// Express server for dev and production.
//   dev:   node server.js                       (Vite in middleware mode, rendering from source)
//   prod:  npm run build && npm start           (serves dist/client, renders with dist/server)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const root = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT) || 5173;

const app = express();
let vite;
if (isProd) {
  app.use(express.static(path.join(root, "dist/client"), { index: false }));
} else {
  const { createServer } = await import("vite");
  vite = await createServer({
    root,
    server: { middlewareMode: true },
    appType: "custom",
  });
  app.use(vite.middlewares);
}

const prodTemplate = isProd
  ? fs.readFileSync(path.join(root, "dist/client/index.html"), "utf8")
  : "";
const prodEntry = isProd ? await import("./dist/server/entry-server.js") : null;

app.use(async (req, res) => {
  const url = req.originalUrl;
  try {
    let template, entry;
    if (isProd) {
      template = prodTemplate;
      entry = prodEntry;
    } else {
      template = await vite.transformIndexHtml(
        url,
        fs.readFileSync(path.join(root, "index.html"), "utf8"),
      );
      entry = await vite.ssrLoadModule("/src/server/entry-server.jsx");
    }
    // Fetch what the page needs before rendering (rendering itself is synchronous). `data` is
    // passed to render(), read in components with getSSRData(), and sent to the browser in the page,
    // so hydration starts from the same values. Keep it JSON-safe and free of secrets.
    // `origin` builds absolute URLs (canonical, og:url); set SITE_URL, or trust the proxy headers
    const origin =
      process.env.SITE_URL ?? `${req.protocol}://${req.get("host")}`;
    const data = {
      ...(await entry.load(url)),
      renderedAt: new Date().toISOString(),
      origin,
    };
    const { html, head, redirect, status, dataScript } = entry.render(
      url,
      data,
    );
    if (head === undefined) {
      console.warn(
        "render() returned no `head`: return it from entry-server.jsx (renderToString gives it) and use the current ui-server-cla.js",
      );
    }
    if (redirect) return res.redirect(302, redirect);
    res
      .status(status)
      .set("Content-Type", "text/html")
      .send(
        // Function replacements: with a plain string, "$&", "$'" and friends in the content (a post
        // title, a price) would be expanded by replace(). `?? ""` keeps a missing piece from
        // being written into the page as the text "undefined".
        template
          .replace("<!--ssr-head-->", () => head ?? "") // title, meta, link, JSON-LD from <Head>
          .replace("<!--ssr-outlet-->", () => html ?? "")
          .replace("<!--ssr-data-->", () => dataScript ?? ""),
      );
  } catch (err) {
    vite?.ssrFixStacktrace(err);
    console.error(err);
    res.status(500).end(isProd ? "Server error" : String(err.stack));
  }
});

app.listen(port, () =>
  console.log(`http://localhost:${port} (${isProd ? "production" : "dev"})`),
);
```

`package.json`

```json
{
  "name": "jsx",
  "version": "1.0.0",
  "description": "",
  "main": "index.js",
  "type": "module",
  "scripts": {
    "dev": "vite --host",
    "build": "vite build",
    "preview": "vite preview",
    "build:lib": "vite build --config vite.lib.config.js",
    "NOOP": "",
    "NOOP2": "",
    "ssr": "node server.js",
    "build:ssr": "npm run build:client && npm run build:server",
    "build:client": "vite build --outDir dist/client",
    "build:server": "vite build --ssr src/server/entry-server.jsx --outDir dist/server",
    "start": "NODE_ENV=production node server.js",
    "test": "bash tests/run.sh",
    "test:e2e": "bash tests/e2e.sh"
  },
  "author": "Akshay B",
  "license": "ISC",
  "dependencies": {
    "express": "^5.3.0",
    "linkedom": "^0.18.15"
  },
  "devDependencies": {
    "esbuild": "^0.28.2",
    "jsdom": "^31.0.1",
    "vite": "^8.3.6"
  }
}
```

`src/server/entry-client.jsx`

```jsx
import { hydrate } from "@dom-lib";
import { App } from "./App";

// Same render function as the server. Synchronous: listeners are attached when it returns.
hydrate(document.getElementById("app"), () => <App />);
```

`src/server/entry-server.jsx`

```jsx
import { renderToString, serializeSSRData } from "@dom-server";
import { loadRouteData } from "@dom-router";
import { App } from "./App";
import { routes } from "./routes";

// Called by server.js before render(): runs the loader of the route that `url` matches. The result
// ({ routes: { ... } }) is merged into the page data, so <Routes> renders with it and the browser
// hydrates from it without loading it again.
export const load = (url) => loadRouteData(routes, url);

export function render(url, data) {
  const { html, head, redirect, status } = renderToString(() => <App />, {
    url,
    data,
  });
  return { html, head, redirect, status, dataScript: serializeSSRData(data) };
}
```

`src/server/routes.jsx` (the route table: components, loaders, a redirect, a lazy page)

```jsx
import { lazy } from "@dom-lib";
import { Head } from "@dom-head";
import { Home, Post } from "./pages";
import { fetchPosts, fetchPost, summary, toHtml } from "./data";

const About = lazy(() => import("./About.jsx"), {
  fallback: () => <p>Loading…</p>,
});

// The route table is shared: <Routes> in App.jsx renders it, and entry-server.jsx runs the same
// loaders before rendering (loadRouteData). `load` gets { params, query, search, signal } and its
// result reaches the component as `data`.
export const routes = {
  // "/": { component: Home, load: ({ signal }) => fetchPosts(signal) },
  "/": {
    component: Home,
    load: async ({ signal }) =>
      // Dont send body etc, for list id and title are enough
      (await fetchPosts(signal)).map(({ id, title }) => ({ id, title })),
  },
  "/posts/:id": {
    component: Post,
    // Everything the page needs, ready to render: the body as HTML for the island, the summary for <Head>
    load: async ({ params, signal }) => {
      const { post, comments } = await fetchPost(params.id, signal);
      return {
        id: post.id,
        title: post.title,
        description: summary(post.body),
        bodyHtml: toHtml(post.body),
        comments,
      };
    },
    // The body is already in the page (inside the island), so it is not sent a second time. Keep
    // whatever else the components read while hydrating: the head, the comments, the title.
    dehydrate: ({ bodyHtml, ...page }) => page,
  },
  // The head is set outside the lazy part, so the server HTML already has the right title
  "/about": () => (
    <>
      <Head title="About" />
      <About />
    </>
  ),
  "/old-about": { redirect: "/about" },
};
```

`src/server/App.jsx` (context provider, default head, router)

```jsx
import { state, onMount } from "@dom-lib";
import { Routes, Link } from "@dom-router";
import { Head } from "@dom-head";
import { Site } from "./site";
import { pageData } from "./data";
import { routes } from "./routes";

export function App() {
  const likes = state(0);
  const ready = state(false);
  const data = pageData();
  // The origin builds absolute URLs (canonical, og:url): sent by the server, else the browser's
  const site = {
    name: "Posts blog",
    origin:
      data.origin ?? (typeof location === "undefined" ? "" : location.origin),
  };
  onMount(() => (ready.val = true));

  return (
    <Site.Provider value={site}>
      {() => (
        <div>
          {/* Defaults for every page; a page's own <Head> overrides them */}
          <Head
            titleTemplate={`%s · ${site.name}`}
            title={site.name}
            meta={[
              {
                name: "description",
                content:
                  "A demo blog rendered on the server and hydrated in the browser.",
              },
              { property: "og:site_name", content: site.name },
            ]}
          />
          <nav>
            <Link href="/" exact>
              Home
            </Link>{" "}
            · <Link href="/about">About</Link>
          </nav>
          <main>
            <Routes routes={routes} fallback={() => <p>Page not found.</p>} />
          </main>
          <footer>
            <button id="like" onClick={() => likes.val++}>
              Like {() => likes.val}
            </button>{" "}
            <span id="js">{() => (ready.val ? "JS is on" : "no JS yet")}</span>
            {data.renderedAt && (
              <small id="at"> · server render: {data.renderedAt}</small>
            )}
          </footer>
        </div>
      )}
    </Site.Provider>
  );
}
```

`src/server/pages.jsx` (loader-driven pages, head, static island)

```jsx
import { For } from "@dom-lib";
import { Link } from "@dom-router";
import { StaticIsland } from "@dom-html";
import { Head } from "@dom-head";
import { AsyncView } from "@dom-async";
import { useContext } from "@dom-context";
import { Site } from "./site";

// A route with `load` gets its data as `data`: a resource for <AsyncView>. On the first load the
// server already has it, so there is no pending state (and no request) while hydrating.
export function Home({ data }) {
  const site = useContext(Site); // set by the provider in App.jsx, no props needed
  return (
    <section>
      <Head
        title="All posts"
        link={[{ rel: "canonical", href: `${site.origin}/` }]}
      />
      <h1>Posts</h1>
      <AsyncView
        resource={data}
        pending={() => <p id="loading">Loading posts…</p>}
        failed={(error) => (
          <p id="failed">Could not load posts: {error.message}</p>
        )}
      >
        {(list) => (
          <ul id="posts">
            <For each={list} by={(p) => p.id}>
              {(p) => (
                <li>
                  <Link href={`/posts/${p.id}`}>{p.title}</Link>
                </li>
              )}
            </For>
          </ul>
        )}
      </AsyncView>
    </section>
  );
}

const NoSuchPost = () => (
  <>
    <Head
      title="Post not found"
      meta={[{ name: "robots", content: "noindex" }]}
    />
    <p id="missing">No such post.</p>
  </>
);

export function Post({ data }) {
  const site = useContext(Site); // read while the component renders; the callbacks below use it
  return (
    <AsyncView
      resource={data}
      pending={() => <p id="loading">Loading post…</p>}
      // A 404 from the loader is sent with the page, and the server answers 404 too
      failed={(error) =>
        error.status === 404 ? (
          <NoSuchPost />
        ) : (
          <p id="failed">Could not load the post: {error.message}</p>
        )
      }
    >
      {(page) => (
        <article>
          <Head
            title={page.title}
            meta={[
              { name: "description", content: page.description },
              { property: "og:type", content: "article" },
              { property: "og:title", content: page.title },
              {
                property: "og:url",
                content: `${site.origin}/posts/${page.id}`,
              },
            ]}
            link={[
              { rel: "canonical", href: `${site.origin}/posts/${page.id}` },
            ]}
            jsonLd={{
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: page.title,
              url: `${site.origin}/posts/${page.id}`,
              commentCount: page.comments.length,
            }}
          />
          <h1>{page.title}</h1>
          {/* bodyHtml is not in the data the browser got: the island keeps the server's markup */}
          <StaticIsland class="body" html={page.bodyHtml} />
          <h2>Comments ({page.comments.length})</h2>
          <ul id="comments">
            <For each={page.comments} by={(c) => c.id}>
              {(c) => (
                <li>
                  <strong>{c.name}</strong> <em>{c.email}</em>
                  <p>{c.body}</p>
                </li>
              )}
            </For>
          </ul>
        </article>
      )}
    </AsyncView>
  );
}
```

`src/server/data.js` and `src/server/site.js`

```js
// Data access for the demo blog (https://jsonplaceholder.typicode.com). The route table
// (routes.jsx) says which loader each page uses; nothing here knows about URLs.
import { getSSRData } from "@dom-lib";

// `API_URL` overrides the base on the server (tests, a local mirror); the browser uses the default
const API =
  globalThis.process?.env?.API_URL ?? "https://jsonplaceholder.typicode.com";

async function getJson(path, signal) {
  const res = await fetch(API + path, { signal });
  if (!res.ok)
    throw Object.assign(new Error(`${res.status} ${path}`), {
      status: res.status,
    });
  return res.json();
}

export const fetchPosts = (signal) => getJson("/posts?_limit=10", signal);

export const fetchPost = async (id, signal) => {
  const [post, comments] = await Promise.all([
    getJson(`/posts/${id}`, signal),
    getJson(`/posts/${id}/comments`, signal),
  ]);
  return { post, comments };
};

// The data the server sent with the page (see server.js): origin, renderedAt, route data
export const pageData = () => getSSRData() ?? {};

// A one-line summary of a text for <meta name="description">
export const summary = (text, max = 160) =>
  String(text).replace(/\s+/g, " ").trim().slice(0, max);

// API text is untrusted: escape it before it goes through <StaticIsland>
export const toHtml = (text) =>
  String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\n/g, "<br>");
```

```js
import { createContext } from "@dom-context";

// Site-wide settings for the pages below the provider in App.jsx: { name, origin }. No default: a
// page rendered without the provider is a bug, and useContext() says so.
export const Site = createContext();
Site.displayName = "Site";
```

### 8.4 Rules for code that is rendered on the server

1. **No browser APIs during render.** `window`, `localStorage`, `matchMedia`, `navigator` and `Date.now()`
   based output do not exist or differ on the server. Put them in `onMount`.
   `effect()` also runs on the server (it is the binding primitive); `onMount` and `ref` do not.
   `isServer()` is true only while `renderToString` runs. It is false during hydration and in the
   browser. Use it to skip browser-only work, never to render different output.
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
9. Loaders in nested `<Routes>` run in the browser only unless you prefetch them: call
   `loadRouteData(nestedRoutes, url, { base })` and merge the result into page data (see 4.4).
10. Hydration warnings (`hydrate(): the server markup does not match ...`) mean the browser rendered
    something different from the server: check rules 1 to 3 first.

---

## 9. Coming from React: translation table and pitfalls

| React                                         | This library                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------ |
| `useState(x)`                                 | `state(x)`; read and write `.val` inside functions                                   |
| `useMemo(fn, deps)`                           | `derived(() => ...)` (dependencies are automatic)                                    |
| `useEffect(fn, deps)`                         | `effect(() => ...)` (automatic dependencies, no array). Browser-only work: `onMount` |
| effect cleanup `return () => ...`             | `onCleanup(fn)` inside an effect or component; or return a function from `onMount`   |
| `useRef`                                      | `{ current: null }` passed as `ref`, or a callback ref                               |
| `useCallback`, `React.memo`                   | Not needed: components run once                                                      |
| `{cond && <X />}`                             | `{() => cond.val && <X />}`                                                          |
| `{items.map(...)}` with `key`                 | `<For each={items} by={(i) => i.id}>{(item) => ...}</For>`                           |
| `onChange` on a text input                    | `onInput` (native `change` fires on blur)                                            |
| controlled input `value` + `onChange`         | `value={() => s.val}` + `onInput`                                                    |
| `className`, `style={{...}}`                  | `class` (or `className`) as a string; `style` object or string                       |
| `dangerouslySetInnerHTML`                     | `<StaticIsland html={...} />`                                                        |
| `createContext`/`useContext`/`<Ctx.Provider>` | same names; the provider child must be a function                                    |
| `<Suspense>`, `React.lazy`                    | `lazy()` with `fallback`; `<AsyncView pending>` for data                             |
| error boundary                                | none; `createRoot(fn, { onError })` receives effect/region errors                    |
| portals                                       | none                                                                                 |
| `react-router`                                | `bungee/router`: `<Routes>`, `<Link>`, `navigate`, `router`                          |
| React Query / `use(promise)`                  | `asyncState` + `<AsyncView>`, or route `load`                                        |
| `react-helmet`                                | `<Head>`                                                                             |
| props change, child re-renders                | Props are plain values. Pass states or functions for reactive data                   |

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

| Message (start)                                                                                     | Cause                                                                                                                                              | Fix                                                                                       |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `onCleanup/effect called outside an owner ...: this cleanup will never run.`                        | An effect/derived/cleanup was created with no scope (event handler, timer, module level).                                                          | Create it in a component or `createRoot`; or capture `getOwner()` and use `runWithOwner`. |
| `derived: circular dependency detected`                                                             | A `derived` reads itself, directly or through another.                                                                                             | Break the cycle; compute from state, not from the derived.                                |
| `<For>: children must be a function (item, index) => node`                                          | Children of `For` is not a function.                                                                                                               | `<For each by>{(item) => <li>...</li>}</For>`                                             |
| ``<For>: `each` must be an array, a state, or a getter function, got ...``                          | `each` is `undefined`, `null` or a non-list.                                                                                                       | Pass the state, a getter, or an array.                                                    |
| `list(): duplicate key "..." ignored`                                                               | `by` returned the same key twice.                                                                                                                  | Use a unique id.                                                                          |
| `<a href>: blocked script URL ...`                                                                  | A `javascript:` URL in `href`/`src`.                                                                                                               | Use an event handler.                                                                     |
| `<path> inside <svg> was created as an HTML element. Use xmlns={SVG_NS} to create the SVG version.` | A tag shared with HTML used inside SVG.                                                                                                            | Add `xmlns="http://www.w3.org/2000/svg"`. `SVG_NS` is not public.                         |
| `lazy(): module has no component export "default"`                                                  | The loaded module lacks the export.                                                                                                                | Export default, or set `exportName`.                                                      |
| `Context.Provider: the child must be a function ...` (or `<displayName>.Provider: ...`)             | A context provider got non-function children.                                                                                                      | `{() => <Child />}`                                                                       |
| `useContext(X): no Provider above this component and no default value.`                             | No provider for a context created without a default (or called outside a render, then the message adds why).                                       | Add the provider; read the context while rendering.                                       |
| `asyncState(): loader must be a function` / `... must return a promise or AsyncIterable`            | Wrong loader.                                                                                                                                      | Pass `async (signal) => ...`.                                                             |
| `AsyncView: children must be a render function`                                                     | Missing `(data) => node`.                                                                                                                          | Pass a function child.                                                                    |
| `<Routes>: redirect from "..." leads to the same URL` / `more than N redirects in a row`            | Redirect loop in the route table.                                                                                                                  | Fix the `redirect` targets.                                                               |
| `Route "...": wildcard must be the last segment`                                                    | Pattern like `/a/*/b`.                                                                                                                             | Put the wildcard last.                                                                    |
| `configureRouter: unknown mode "..."`                                                               | Mode is not `history` or `hash`.                                                                                                                   | Use one of them.                                                                          |
| `Link: blocked unsafe URL ...`                                                                      | A `javascript:`-style `href`.                                                                                                                      | Use a normal path or URL.                                                                 |
| `navigate: blocked unsafe URL ...` or `href: blocked unsafe URL ...` (`TypeError`)                  | A `javascript:`-style or other disallowed scheme.                                                                                                  | Use a relative path or `http(s)`, `mailto`, `tel` or `sms` URL.                           |
| `hydrate(): the server markup does not match what the app renders; rendering from scratch.`         | The first browser render differs from the server's.                                                                                                | Check section 8.4 rules 1 to 3 (clock, randomness, storage, window, module-level state).  |
| `flushSync: an effect re-ran more than 100 times in one update and was paused. ...`                 | An effect (or one it triggers) keeps writing state that it reads. The effect is paused for the rest of that update and the error is reported once. | Break the loop (read with `untrack`, or guard the write).                                 |
| `flushSync: update loop did not settle; remaining updates were dropped`                             | Updates keep creating new updates, each under the per-effect limit.                                                                                | Find the effect or list that keeps writing state.                                         |

---

## 11. Testing apps

Tests can run in Node with `jsdom` (or a browser runner). The recipes in section 7 are tested exactly
this way (`tests/guide-test.mjs`).

- Create the DOM and set the globals **before** importing the app: `document`, `window`, `Node`,
  `DocumentFragment`, `history`. Do not import `bungee/server` in a test process that sets up jsdom globals: it replaces `document`, `Node` and `DocumentFragment` with linkedom's. Render on the server in a separate process or bundle. The router reads `window.location` at import time, so the URL given to jsdom is the starting route, and its state is global: use a fresh process (or reset) per test file.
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

const dom = new JSDOM(`<!doctype html><body><div id="root"></div></body>`, {
  url: "http://localhost/",
});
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

root
  .querySelector("#inc")
  .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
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
rendering, automatic server prefetch of loaders in nested `<Routes>` (call `loadRouteData` with
`base` yourself; see 4.4), streaming or partial hydration, a data cache shared between routes, and HMR that preserves component state.
