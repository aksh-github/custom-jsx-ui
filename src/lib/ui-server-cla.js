// Server entry: renders the app to an HTML string. Import it only on the server (it needs
// `linkedom`, a small DOM implementation; the browser never loads this file).
//
//   const { html, head, redirect, status } = renderToString(() => <App />, {
//     url: req.originalUrl,       // the request URL, path + query
//     data,                       // optional, readable with getSSRData() while rendering
//   });
//
// Rendering is synchronous. lazy() components and asyncState() are not resolved on the server:
// they render their loading state, and hydration renders the same, then they load on the client.
// Create state inside the render function (module-level state would be shared between
// requests). effect() runs on the server (it is also the binding primitive); onMount() and refs
// do not. Use isServer() to skip other browser-only work.
import { parseHTML } from "linkedom";
import { ssrPass } from "./ui-cla";
import { renderHead } from "./head-cla";

// ui-cla.js builds real DOM nodes through these globals
const { document, Node, DocumentFragment } = parseHTML(
  "<!doctype html><html><body></body></html>",
);
Object.assign(globalThis, { document, Node, DocumentFragment });

export function renderToString(render, { url = "/", data } = {}) {
  const ctx = { url, data, redirect: null, status: 200 };
  const container = document.createElement("div");
  const dispose = ssrPass(container, render, ctx);
  const html = container.innerHTML;
  const head = renderHead(ctx.head); // what <Head> collected: title, meta, link, JSON-LD
  dispose();
  return { html, head, redirect: ctx.redirect, status: ctx.redirect ? 302 : ctx.status };
}

export { serializeSSRData } from "./ui-cla";
