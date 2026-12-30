// Usage: node client-test.mjs <url> [hydrate|tamper]
// Loads the server's HTML for <url> into jsdom, hydrates it and checks behavior. Exit code 1 on failure.
import { JSDOM } from "jsdom";
import fs from "node:fs";
const url = process.argv[2];
const mode = process.argv[3] || "hydrate";
const out = JSON.parse(fs.readFileSync(new URL("./out.json", import.meta.url)));
const dom = new JSDOM(`<!doctype html><body><div id="root">${out[url].html}</div></body>`, { url: "http://localhost" + url, pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, { window: w, document: w.document, Node: w.Node, DocumentFragment: w.DocumentFragment, history: w.history });
const warns = [];
const origWarn = console.warn;
console.warn = (...a) => warns.push(a.join(" "));
const m = await import("./build/client.mjs");
const root = w.document.getElementById("root");
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (name, cond) => { if (!cond) fails.push(name); };
const nodes = () => ({ btn: root.querySelector("button"), h1: root.querySelector("h1"), row: root.querySelector("li.row"), inp: root.querySelector("#in"), path: root.querySelector("path"), main: root.querySelector("main"), pend: root.querySelector("#pend"), lzfb: root.querySelector("#lzfb") });
const before = nodes();
if (mode === "tamper") root.querySelector("h1").setAttribute("data-hk", "999"); // corrupt the markup
m.hydrate(root, m.render);
const unexpected = warns.filter((x) => !x.includes("blocked script URL"));

if (mode === "tamper") {
  check("fallback warning", unexpected.length === 1 && unexpected[0].includes("rendering from scratch"));
  root.querySelector("#inc").dispatchEvent(new w.Event("click", { bubbles: true }));
  await tick();
  check("app works after fallback render", root.querySelector("h1").textContent.includes("Count: 1"));
} else {
  const after = nodes();
  check("no hydration warnings", unexpected.length === 0);
  check("server nodes are kept", !!before.btn && Object.keys(before).every((k) => !before[k] || before[k] === after[k]));
  check("no data-hk left", !/data-hk/.test(root.innerHTML));
  check("marker ids cleared", !/<!--[\[\]]\d+-->/.test(root.innerHTML));
  check("pending view hydrated", !!root.querySelector("#pend"));
  await tick(40);
  check("asyncState loaded on the client, once", m.calls.loader === 1 && root.querySelector("#adata")?.textContent === "pq" && root.querySelector("#adata2")?.textContent === "pq");
  m.handles.res.refetch();
  await tick(10);
  check("delayed pending is hidden before the delay", !root.querySelector("#pend") && root.querySelector("#async2").textContent !== "wait");
  await tick(20);
  check("delayed pending appears after the delay", !!root.querySelector("#pend") && root.querySelector("#async2").textContent === "wait");
  await tick(30);
  check("delayed pending clears when the request resolves", m.calls.loader === 2 && !root.querySelector("#pend") && root.querySelector("#adata")?.textContent === "pq" && root.querySelector("#adata2")?.textContent === "pq");
  check("lazy component loaded on the client", url !== "/lazy" || (!!root.querySelector("#lz") && !root.querySelector("#lzfb")));
  check("onMount ran", root.querySelector("#m").textContent === "mounted");
  const h1 = root.querySelector("h1");
  root.querySelector("#inc").dispatchEvent(new w.Event("click", { bubbles: true }));
  await tick();
  check("click updates reactive text in place", h1.textContent === "Count: 1 / x2 = 2" && h1 === root.querySelector("h1"));
  m.handles.items.val = [{ id: 3, t: "c" }, { id: 1, t: "a" }, { id: 4, t: "d" }];
  m.handles.show.val = false;
  m.handles.text.val = "yo";
  await tick();
  check("list reorder/add/remove", [...root.querySelectorAll("li.row")].map((l) => l.textContent).join() === "0:c,1:a,2:d");
  check("text rows", root.querySelector("#txt").textContent === "cad");
  check("fragment/array rows", root.querySelector("#frag").textContent === "cad" && root.querySelector("#arr").textContent === "ccaadd");
  check("conditional region", root.querySelector("em")?.textContent === "no" && !root.querySelector("#sec"));
  check("reactive input value", root.querySelector("#in").value === "yo");
  root.querySelector('a[href="/users/7"]').dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  await tick();
  check("client-side navigation", root.querySelector("main").textContent === "User 7" && w.location.pathname === "/users/7");
}
console.warn = origWarn;
console.log(fails.length ? `FAIL ${mode} ${url}: ${fails.join("; ")}` : `PASS ${mode} ${url}`);
process.exit(fails.length ? 1 : 0);
