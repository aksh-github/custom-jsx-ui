import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const libDir = new URL("./src/lib/", import.meta.url);
const entry = (file) => fileURLToPath(new URL(file, libDir));

export default defineConfig({
  publicDir: false,
  resolve: {
    alias: {
      "@dom-lib": entry("ui-cla.js"),
    },
  },
  build: {
    lib: {
      name: "bungee",
      entry: {
        "async-state-cla": entry("async-state-cla.js"),
        "context-cla": entry("context-cla.js"),
        "head-cla": entry("head-cla.js"),
        "html-cla": entry("html-cla.js"),
        "router-cla": entry("router-cla.js"),
        "ui-cla": entry("ui-cla.js"),
        "ui-jsx-cla": entry("ui-jsx-cla.js"),
        "ui-server-cla": entry("ui-server-cla.js"),
        "url-cla": entry("url-cla.js"),
      },
      formats: ["es"],
      fileName: (_, entryName) => `${entryName}.js`,
    },
    outDir: "dist-lib",
    rollupOptions: {
      external: ["linkedom"],
    },
  },
});
