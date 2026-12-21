import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";

const libDir = new URL("./src/lib/", import.meta.url);
const entry = (file) => fileURLToPath(new URL(file, libDir));

const packageJson = {
  name: "bungee",
  version: "0.1.1",
  type: "module",
  peerDependencies: {
    linkedom: "^0.18.15",
  },
  peerDependenciesMeta: {
    linkedom: {
      optional: true,
    },
  },
  exports: {
    ".": "./index.js",
    "./router": "./router.js",
    "./server": "./server.js",
    "./jsx-runtime": "./jsx-runtime.js",
    "./jsx-dev-runtime": "./jsx-runtime.js",
  },
};

function packageManifest() {
  return {
    name: "bungee-package-manifest",
    closeBundle: async () => {
      await writeFile(
        fileURLToPath(new URL("./dist-lib/package.json", import.meta.url)),
        `${JSON.stringify(packageJson, null, 2)}\n`,
      );
    },
  };
}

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
        index: entry("index.js"),
        router: entry("router.js"),
        server: entry("server.js"),
        "jsx-runtime": entry("jsx-runtime.js"),
      },
      formats: ["es"],
      fileName: (_, entryName) => `${entryName}.js`,
    },
    outDir: "dist-lib",
    rollupOptions: {
      external: ["linkedom"],
      plugins: [packageManifest()],
    },
  },
});
