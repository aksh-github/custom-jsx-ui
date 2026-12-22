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
│  │  ├─ async-state.js
│  │  ├─ head.js
│  │  ├─ html.js
│  │  ├─ router.js
│  │  ├─ ui.js
│  │  ├─ ui-jsx.js
│  │  ├─ ui-server.js
│  │  └─ url.js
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

### Public entry points

The package exposes only these public entry points:

| Import path          | Public APIs                                                                                                                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bungee`             | `state`, `derived`, `effect`, `createRoot`, `onCleanup`, `onMount`, `untrack`, `lazy`, `For`, `list`, `hydrate`, `el`, `appendChild`, `flushSync`, `createContext`, `provide`, `useContext`, `asyncState`, `AsyncView`, `Head`, `StaticIsland` |
| `bungee/router`      | `Routes`, `Link`, `navigate`, `setQuery`, `back`, `forward`, `go`, `router`, `configureRouter`, `matchPath`, `loadRouteData`, `href`, `isActive`, `parseQuery`, `stringifyQuery`                                                               |
| `bungee/server`      | `renderToString`, `serializeSSRData`, `renderHead`                                                                                                                                                                                             |
| `bungee/jsx-runtime` | `Fragment`, `jsx`, `jsxs`, `jsxDEV`                                                                                                                                                                                                            |

The package intentionally does not expose the individual `src/lib/*.js` files.
The barrel files export only APIs intended for users.

### Usage

Client code:

```js
import { state } from "bungee";
import { Routes, Link, navigate } from "bungee/router";
```

Server code:

```js
import { renderToString } from "bungee/server";
```

Configure the JSX transform with `bungee` as its import source. It resolves
`bungee/jsx-runtime` automatically and `bungee/jsx-dev-runtime` in development.

### Building the package

Run the library build:

```bash
npm run build:lib
```

The build writes the package bundle to `dist-lib`. The root `package.json` remains
unchanged. The build also creates `dist-lib/package.json`, which names the package
`bungee` and maps its public entry points:

```json
{
  "name": "bungee",
  "version": "0.1.0",
  "type": "module",
  "peerDependencies": {
    "linkedom": "^0.18.15"
  },
  "peerDependenciesMeta": {
    "linkedom": {
      "optional": true
    }
  },
  "exports": {
    ".": "./index.js",
    "./router": "./router.js",
    "./server": "./server.js",
    "./jsx-runtime": "./jsx-runtime.js",
    "./jsx-dev-runtime": "./jsx-runtime.js"
  }
}
```

The generated package folder has this shape:

```text
dist-lib/
  package.json
  index.js
  router.js
  server.js
  jsx-runtime.js
  async-state-*.js
  head-*.js
  ui-*.js
```

The `*-*.js` files are shared chunks referenced by the public entry files.

### Installing the package

From another Vite project, install the generated folder directly:

```bash
npm install ../path/to/custom-jsx-ui/dist-lib
```

Or create an npm tarball and install it:

```bash
npm pack ./dist-lib
npm install ./bungee-0.1.0.tgz
```

The generated `dist-lib/package.json` makes `"bungee"` an npm package specifier.
The root project package remains named `"jsx"` and does not need to be changed.

### Configuring JSX in the target project

The target Vite project must configure JSX to use Bungee as its automatic runtime.
Otherwise, Vite may compile JSX with React defaults and try to resolve
`react/jsx-dev-runtime`.

Add this to the target project's `vite.config.js`:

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

Restart the Vite development server after changing the configuration.

If the target project uses `@vitejs/plugin-react`, remove that plugin or configure
it to use Bungee instead. Otherwise, it may continue generating React JSX runtime
imports.

`linkedom` is an optional peer dependency. Browser-only users do not need to install
it. If you use `bungee/server`, install it explicitly in the consuming project:

```bash
npm install linkedom
```

### Typescript support

tsconfig.json: set `"jsx": "react-jsx"`, `"jsxImportSource": "bungee"` and `"moduleResolution": "bundler"`. "node16" or "nodenext" also works, but the old "node" setting can't read the exports map.
vite.config.js: set `esbuild: { jsx: "automatic", jsxImportSource: "bungee" }`.
