// Route loaders in the browser: hydrate from the server's data, navigate, abort, reload on query.
// Usage: node tests/routes-test.mjs <url>. Exit code 1 on failure.
import { JSDOM } from "jsdom";
import fs from "node:fs";
const url = process.argv[2];
const mode = process.argv[3] || "hydrate"; // "hydrate" | "tamper" (corrupt the markup: forces the from-scratch render)
const out = JSON.parse(fs.readFileSync(new URL("./routes-out.json", import.meta.url)));
const dom = new JSDOM(`<!doctype html><html><head>${out[url].head ?? ""}</head><body><div id="root">${out[url].html}</div></body></html>`, { url: "http://localhost" + url, pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, { window: w, document: w.document, Node: w.Node, DocumentFragment: w.DocumentFragment, history: w.history });
globalThis.__SSR_DATA__ = structuredClone(out[url].data); // what serializeSSRData puts on window
const warns = [];
console.warn = (...a) => warns.push(a.join(" "));
const m = await import("./build/routes-client.mjs");
const root = w.document.getElementById("root");
const q = (s) => root.querySelector(s);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (n, c) => { if (!c) fails.push(n); };
const calls = m.calls;

if (mode === "tamper") root.querySelector("[data-hk]").setAttribute("data-hk", "9999");
const ids = () => ({ body: q("#doc-body"), item: q("#item"), h1: q("h1"), home: q("#home"), err: q("#err"), pend: q("#pend"), list: q("#list") });
const before = ids();
m.hydrate(root, m.render);
const kept = Object.entries(before).every(([k, v]) => !v || v === ids()[k]); // right after hydrate, before anything loads
await tick();
if (mode === "hydrate") check("no hydration warnings", warns.length === 0);
if (mode === "hydrate") check("server nodes kept", kept && Object.values(before).some(Boolean));

if (url === "/") check("no loader for a route without one", calls.length === 0 && !!q("#home"));

if (url === "/items/7?page=3") {
  check("hydrated without loading", calls.length === 0 && q("h1").textContent === "item 7" && q("#page").textContent === "3");
  m.handles.item.refetch();
  await tick(5);
  check("refetch loads again", calls.length === 1 && calls[0].params.id === "7" && q("h1").textContent === "item 7");
  const mounts = m.handles.mounts;
  m.navigate("?page=4");
  await tick(10);
  check("query change reloads the loader without re-mounting", calls.length === 2 && calls[1].query.page === "4" && q("#page").textContent === "4" && m.handles.mounts === mounts);
  m.navigate("#section");
  await tick(10);
  check("hash change does not reload", calls.length === 2);
  m.navigate("/items/9");
  await tick(10);
  check("param change loads the new item (route re-mounted)", calls.length === 3 && calls[2].params.id === "9" && q("h1").textContent === "item 9" && m.handles.mounts === mounts + 1);
  m.navigate("/slow");
  await tick(5);
  const slow = calls[calls.length - 1];
  check("slow route is pending", !!q("#slow") === false && slow.name === "slow" && !slow.signal.aborted);
  m.navigate("/");
  await tick(5);
  check("leaving the route aborts its request", slow.signal.aborted === true && !!q("#home"));
  const n = calls.length;
  m.navigate("/items/7?page=3");
  await tick(10);
  check("coming back loads fresh data (sent data is used once)", calls.length === n + 1 && calls[n].params.id === "7");
}
if (url === "/items/404") {
  check("sent error shown without loading", calls.length === 0 && q("#err")?.textContent === "404: no such item");
}
if (url === "/items/500") {
  check("server sent nothing: the page was pending", !!before.pend);
  check("browser retried and shows the failure", calls.length === 1 && q("#err")?.textContent === "-: boom");
}
if (url === "/list?page=1") {
  check("hydrated list", calls.length === 0 && q("#list").textContent === "page 1" && q("#list").className === "fresh");
  m.navigate("?page=2");
  await tick(2);
  check("keepPreviousData: old data shown as stale while reloading", q("#list").textContent === "page 1" && q("#list").className === "stale");
  await tick(40);
  check("then the new data", q("#list").textContent === "page 2" && q("#list").className === "fresh");
}
if (url === "/doc/intro" && mode === "hydrate") {
  const desc = () => w.document.head.querySelector('meta[name="description"]')?.content;
  check("hydrated from the trimmed data without loading", calls.length === 0 && q("#doc h1").textContent === "Doc intro");
  check("the body is the server's, kept as is (the data did not have it)", q("#body-p")?.textContent === "body of intro" && before.body === q("#doc-body"));
  check("fields the page still uses were kept: the head's description is not overwritten", desc() === "About intro" && w.document.title === "Doc intro");
  m.handles.doc.refetch();
  await tick(5);
  check("later renders load all of the data", calls.length === 1 && q("#body-p")?.textContent === "body of intro" && q("#doc-body").children.length > 100);
}
if (url === "/doc/intro" && mode === "tamper") {
  await tick(20);
  check("from-scratch render after a mismatch warns", warns.some((x) => /rendering from scratch/.test(x)));
  check("and loads the whole data instead of trusting the trimmed copy", calls.length === 1 && q("#body-p")?.textContent === "body of intro");
}
console.log(fails.length ? `FAIL routes ${url}: ${fails.join("; ")}` : `PASS routes ${url}`);
process.exit(fails.length ? 1 : 0);
