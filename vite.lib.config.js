import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { readdir, readFile } from "node:fs/promises";

const libDir = new URL("./src/lib/", import.meta.url);
const typesDir = new URL("./types/", libDir);
const entry = (file) => fileURLToPath(new URL(file, libDir));

// Each subpath maps to its JS file and its hand-written declaration file.
// "types" must come first: TypeScript uses the first condition that matches.
const target = (js, dts = js) => ({
  types: `./types/${dts}.d.ts`,
  default: `./${js}.js`,
});

const packageJson = {
  name: "bungee",
  version: "0.3.0",
  type: "module",
  types: "./types/index.d.ts",
  exports: {
    ".": target("index"),
    "./router": target("router"),
    "./server": target("server"),
    "./jsx-runtime": target("jsx-runtime"),
    // jsxDEV is exported by jsx-runtime, so dev mode needs no separate file.
    "./jsx-dev-runtime": target("jsx-runtime"),
  },
  peerDependencies: { linkedom: "^0.18.15" },
  peerDependenciesMeta: { linkedom: { optional: true } },
};

// Adds package.json and the hand-written types to the bundle, so dist-lib is the
// package root. Emitting them as assets keeps this working with `vite build --watch`.
function packageFiles() {
  return {
    name: "bungee-package-files",
    async generateBundle() {
      for (const file of await readdir(typesDir)) {
        if (!file.endsWith(".d.ts")) continue;
        this.emitFile({
          type: "asset",
          fileName: `types/${file}`,
          source: await readFile(new URL(file, typesDir)),
        });
      }
      this.emitFile({
        type: "asset",
        fileName: "package.json",
        source: `${JSON.stringify(packageJson, null, 2)}\n`,
      });
    },
  };
}

export default defineConfig({
  publicDir: false,
  plugins: [packageFiles()],
  resolve: {
    alias: { "@dom-lib": entry("ui.js") },
  },
  build: {
    target: "es2022",
    outDir: "dist-lib",
    emptyOutDir: true,
    lib: {
      // ES only: the entries share one chunk that holds the reactive state, which a
      // UMD/IIFE build with several entries could not do.
      entry: {
        index: entry("index.js"),
        router: entry("router.js"),
        server: entry("server.js"),
        "jsx-runtime": entry("jsx-runtime.js"),
      },
      formats: ["es"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: ["linkedom"],
    },
  },
});
