import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const jsxRuntime = fileURLToPath(
  new URL("./src/lib/ui-jsx-cla.js", import.meta.url), // change alias too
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
    // alias: {
    //   "ui/jsx-runtime": jsxRuntime,
    //   "ui/jsx-dev-runtime": jsxRuntime,
    //   "@dom-lib": "/src/lib/ui-cla.js", // change new URL too
    // },
    alias: {
      "ui/jsx-runtime": jsxRuntime,
      "ui/jsx-dev-runtime": jsxRuntime,
      "@dom-lib": "/src/lib/ui-cla.js", // change new URL too
      "@dom-router": "/src/lib/router-cla.js",
      "@dom-async": "/src/lib/async-state-cla.js",
      "@dom-head": "/src/lib/head-cla.js",
      "@dom-html": "/src/lib/html-cla.js",
      "@dom-server": "/src/lib/ui-server-cla.js", // server entry only, never import it from client code
    },
  },
});
