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
    const data = {
      ...(await entry.load(url)),
      renderedAt: new Date().toISOString(),
    };
    const { html, redirect, status, dataScript } = entry.render(url, data);
    if (redirect) return res.redirect(302, redirect);
    res
      .status(status)
      .set("Content-Type", "text/html")
      .send(
        template
          .replace("<!--ssr-outlet-->", html)
          .replace("<!--ssr-data-->", dataScript),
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
