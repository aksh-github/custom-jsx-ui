// Html island: client-only render, server render, and hydration. Exit code 1 on failure.
import { JSDOM } from "jsdom";
import fs from "node:fs";
const out = JSON.parse(fs.readFileSync(new URL("./html-out.json", import.meta.url)));
const mode = process.argv[2]; // "client" | "hydrate"
const dom = new JSDOM(`<!doctype html><div id="root">${mode === "hydrate" ? out.html : ""}</div>`, { url: "http://localhost/", pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, { window: w, document: w.document, Node: w.Node, DocumentFragment: w.DocumentFragment, history: w.history });
const warns = [];
console.warn = (...a) => warns.push(a.join(" "));
const m = await import("./build/html-client.mjs");
const root = w.document.getElementById("root");
const tick = () => new Promise((r) => setTimeout(r, 0));
const fails = [];
const check = (n, c) => { if (!c) fails.push(n); };
const q = (s) => root.querySelector(s);
const before = { h1: q("#post h1"), pre: q("#post pre"), path: q("#post path"), post: q("#post") };

// Count every look the hydration index takes at an element inside the island
let visited = 0;
if (mode === "hydrate") {
  for (const e of root.querySelectorAll("#post *")) {
    const get = e.getAttribute.bind(e);
    e.getAttribute = (n) => (visited++, get(n));
  }
}
if (mode === "hydrate") m.hydrate(root, m.render);
else m.createRoot(() => m.appendChild(root, m.render()));

check("no warnings", warns.length === 0);
check("island content present", q("#post h1")?.textContent === "Title" && q("#post pre code")?.textContent.includes("1 < 2"));
check("html entities decoded once", q("#post p").textContent === "Hello & world <3 link");
check("svg kept its namespace", q("#post path")?.namespaceURI === "http://www.w3.org/2000/svg");
check("island children carry no ids", !q("#post [data-hk]:not(.trap)"));
if (mode === "hydrate") check("hydration did not visit island nodes", visited === 0);
check("island marker attribute removed", !q("#post").hasAttribute("data-html"));
check("ref saw the content", m.handles.refChildren > 0);
if (mode === "hydrate") check("island nodes were not re-created", Object.keys(before).every((k) => before[k] === q({ h1: "#post h1", pre: "#post pre", path: "#post path", post: "#post" }[k])));
check("reactive island shows value", q("#live").innerHTML === "<p>first</p>");
check("empty island is empty", q("#empty").innerHTML === "");

q("#post h1").dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
check("onClick on the island sees clicks inside (delegation)", m.handles.islandClicks === 1);
q("#b").dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
await tick();
check("sibling reactivity works", q("footer").textContent === "1");
const post = q("#post");
m.handles.body.val = "<p>second</p><ul><li>x</li></ul>";
await tick();
check("reactive island replaced", q("#live").innerHTML === "<p>second</p><ul><li>x</li></ul>");
check("static island untouched by updates", q("#post") === post && q("#post h1") !== null);
fs.writeFileSync(new URL(`./html-dom-${mode}.txt`, import.meta.url), q("#post").innerHTML);
console.log(fails.length ? `FAIL html ${mode}: ${fails.join("; ")}` : `PASS html ${mode}`);
process.exit(fails.length ? 1 : 0);
