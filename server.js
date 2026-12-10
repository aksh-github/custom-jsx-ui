// Dev server: Vite in middleware mode. Run with `node example/server.js`.
// Not run in this package's tests (they cover the library, not Vite wiring).
import express from "express";
import fs from "node:fs";
import { createServer as createVite } from "vite";

const app = express();
const vite = await createVite({
  server: { middlewareMode: true },
  appType: "custom",
});
app.use(vite.middlewares);
app.use(async (req, res) => {
  try {
    const url = req.originalUrl;
    const template = await vite.transformIndexHtml(
      url,
      fs.readFileSync("./index.html", "utf8"),
    );
    const { render } = await vite.ssrLoadModule(
      "./src/server/entry-server.jsx",
    );
    const { html, redirect, status, dataScript } = render(url, {
      /* initial data for getSSRData() */
    });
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
    vite.ssrFixStacktrace(err);
    res.status(500).end(String(err.stack));
  }
});
app.listen(3000, () => console.log("http://localhost:3000"));
// Production: `vite build` (client) + `vite build --ssr example/entry-server.jsx`, then import the
// built server entry here instead of using vite.ssrLoadModule.
