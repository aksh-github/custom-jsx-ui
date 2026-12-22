import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const jsxRuntime = fileURLToPath(
  new URL("./src/lib/ui-jsx.js", import.meta.url), // change alias too
);
// throwIfNamespace: false allows SVG namespaced names like <svg:title> and xlink:href
const jsx = {
  runtime: "automatic",
  importSource: "ui",
  throwIfNamespace: false,
};

export default defineConfig({
  oxc: { jsx },
  // The dependency scanner has its own JSX settings (defaults to React)
  optimizeDeps: { rolldownOptions: { transform: { jsx } } },
  resolve: {
    alias: {
      "ui/jsx-runtime": jsxRuntime,
      "ui/jsx-dev-runtime": jsxRuntime,
      "@dom-lib": "/src/lib/ui.js", // change new URL too
      "@dom-router": "/src/lib/router.js",
      "@dom-async": "/src/lib/async-state.js",
      "@dom-head": "/src/lib/head.js",
      "@dom-context": "/src/lib/context.js",
      "@dom-html": "/src/lib/html.js",
      "@dom-server": "/src/lib/ui-server.js", // server entry only, never import it from client code
    },
  },
});
