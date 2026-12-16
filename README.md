# Bungee

Signal based, No VDOM UI Library

### Overall structure

```
custom-jsx-ui
├─ README.md
├─ index.html
├─ package-lock.json
├─ package.json
├─ public
│  ├─ form.json
│  ├─ form2.json
│  ├─ form2.pug
├─ server.js
├─ src
│  ├─ lib
│  │  ├─ async-state-cla.js
│  │  ├─ head-cla.js
│  │  ├─ html-cla.js
│  │  ├─ router-cla.js
│  │  ├─ ui-cla.js
│  │  ├─ ui-jsx-cla.js
│  │  ├─ ui-server-cla.js
│  │  └─ url-cla.js
│  ├─ main.jsx
│  └─ server
│     ├─ About.jsx
│     ├─ App.jsx
│     ├─ app-old.jsx
│     ├─ data.js
│     ├─ entry-client.jsx
│     ├─ entry-server.jsx
│     └─ posts.js
└─ vite.config.js

```

### Lib / Module Exports

Assuming your package `exports` map exposes these subpaths, imports could look like this:

| Lib name                                    | Imports used by code                                                                                                                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bungee` (`ui-cla.js`)                      | `state`, `derived`, `effect`, `createRoot`, `onCleanup`, `onMount`, `untrack`, `lazy`, `For`, `list`, `hydrate`, `el`, `appendChild`, `flushSync`, and SSR helpers               |
| `bungee/router` (`router-cla.js`)           | `Routes`, `Link`, `navigate`, `setQuery`, `back`, `forward`, `go`, `router`, `configureRouter`, `matchPath`, `loadRouteData`, `href`, `isActive`, `parseQuery`, `stringifyQuery` |
| `bungee/async-state` (`async-state-cla.js`) | `asyncState`, `AsyncView`                                                                                                                                                        |
| `bungee/context` (`context-cla.js`)         | `createContext`, `provide`, `useContext`                                                                                                                                         |
| `bungee/head` (`head-cla.js`)               | `Head`, `renderHead`                                                                                                                                                             |
| `bungee/html` (`html-cla.js`)               | `StaticIsland`                                                                                                                                                                   |
| `bungee/server` (`ui-server-cla.js`)        | `renderToString`, `serializeSSRData`                                                                                                                                             |
| `bungee/url` (`url-cla.js`)                 | `normalizeUrl`, `urlScheme`, `isScriptUrl`                                                                                                                                       |
| `bungee/jsx-runtime` (`ui-jsx-cla.js`)      | `Fragment`, `jsx`, `jsxs`, `jsxDEV` — typically imported automatically by the JSX transform                                                                                      |

### Usage

To use it like:

```js
import { state } from "bungee";
import { Routes, Link, navigate } from "bungee/router";
```

A folder becomes an importable package when it has a `package.json` that names the package and maps import paths to the built files. Vite’s `lib.name` setting doesn’t do that; it’s separate from the npm package name.

For example, arrange the copied bundle like this:

```text
bungee/
  package.json
  dist-lib/
    ui-cla.js
    router-cla.js
    ui-jsx-cla.js
    ...
```

Create `bungee/package.json` with the package name and exports:

```json
{
  "name": "bungee",
  "version": "0.1.0",
  "type": "module",
  "files": ["dist-lib"],
  "exports": {
    ".": "./dist-lib/ui-cla.js",
    "./router": "./dist-lib/router-cla.js",
    "./async-state": "./dist-lib/async-state-cla.js",
    "./jsx-runtime": "./dist-lib/ui-jsx-cla.js",
    "./jsx-dev-runtime": "./dist-lib/ui-jsx-cla.js"
  }
}
```

Then, from your other Vite project (target project), install that folder:

```bash
npm install ../path/to/bungee
```

Now you can write:

```js
import { state } from "bungee";
import { Routes, Link } from "bungee/router";
```

For JSX in that project, configure its JSX import source as `bungee`; the two JSX runtime exports above let the compiler resolve it. Your current `package.json` is named `"jsx"`, so you’d need to rename it to `"bungee"` if you use this repository itself as the package folder. The bundle files are produced by `vite.lib.config.js`.

### Typescript support

Check documentation in typescript-support folder.
