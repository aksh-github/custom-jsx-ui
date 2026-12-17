import { renderToString } from "../src/lib/ui-server-cla";
import { loadRouteData } from "../src/lib/router-cla";
import { App, routes, calls } from "./routes-app.jsx";
import fs from "node:fs";

const out = {};
for (const url of ["/", "/items/7?page=3", "/items/404", "/items/500", "/slow", "/list?page=1", "/old", "/missing", "/doc/intro"]) {
  calls.length = 0;
  const loaded = await loadRouteData(routes, url, { onError: () => {} });
  const loadCalls = calls.length;
  const r = renderToString(() => <App />, { url, data: loaded });
  out[url] = { html: r.html, head: r.head, status: r.status, redirect: r.redirect, data: loaded, loadCalls, renderCalls: calls.length - loadCalls };
}
// `base`, as on <Routes base>
const based = await loadRouteData(routes, "/docs/items/3", { base: "/docs" });
out.__base = based;
out.__outside = await loadRouteData(routes, "/other/items/3", { base: "/docs" });
fs.writeFileSync("tests/routes-out.json", JSON.stringify(out));
