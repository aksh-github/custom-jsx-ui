// <Head>: adoption of server tags, reactive updates, restore on removal. Exit code 1 on failure.
import { JSDOM } from "jsdom";
import fs from "node:fs";
const out = JSON.parse(fs.readFileSync(new URL("./head-out.json", import.meta.url)));
const dom = new JSDOM(`<!doctype html><html><head><meta charset="utf-8">${out.head}</head><body><div id="root">${out.html}</div></body></html>`, { url: "http://localhost/", pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, { window: w, document: w.document, Node: w.Node, DocumentFragment: w.DocumentFragment, history: w.history });
const warns = [];
console.warn = (...a) => warns.push(a.join(" "));
const m = await import("./build/head-client.mjs");
const fails = [];
const check = (n, c) => { if (!c) fails.push(n); };
const tick = () => new Promise((r) => setTimeout(r, 0));
const meta = (sel) => w.document.head.querySelector(sel);
const count = (sel) => w.document.head.querySelectorAll(sel).length;
const snapshot = () => [...w.document.head.querySelectorAll("[data-head]")].map((n) => n.getAttribute("data-head")).sort().join("|");

const serverTags = snapshot();
const serverNodes = [...w.document.head.querySelectorAll("[data-head]")];
check("server wrote tags", serverTags.length > 0);
m.hydrate(w.document.getElementById("root"), m.render);
await tick();
check("no hydration warnings", warns.length === 0);
check("hydration adopted the server tags (same nodes, no duplicates)", snapshot() === serverTags && serverNodes.every((n) => n.isConnected));
check("title with template", w.document.title === "Reactive | Site" && count("title") === 1);
check("page overrides app description", count('meta[name="description"]') === 1 && meta('meta[name="description"]').content === 'Say "hi" & <b>bye</b>');
check("app tags kept", meta('meta[property="og:type"]').content === "website");

m.handles.t.val = "Changed";
await tick();
check("reactive title", w.document.title === "Changed | Site");

m.handles.showPage.val = false;
await tick();
check("removing the page restores the app defaults", w.document.title === "Default | Site" && meta('meta[name="description"]').content === "Default desc" && meta('link[rel="canonical"]').href === "https://x.test/");
check("page-only tags are gone", !meta('meta[property="og:title"]') && !meta('script[type="application/ld+json"]'));
check("still one description tag", count('meta[name="description"]') === 1);

m.handles.showPage.val = true;
await tick();
check("page tags come back", w.document.title === "Reactive | Site" || w.document.title === "Changed | Site");
check("json-ld back", !!meta('script[type="application/ld+json"]'));
console.log(fails.length ? `FAIL head: ${fails.join("; ")}` : "PASS head (browser)");
process.exit(fails.length ? 1 : 0);
