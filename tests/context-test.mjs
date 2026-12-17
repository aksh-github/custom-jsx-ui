// Context in the browser: hydration, reactivity, disposal, lazy routes, handlers, errors.
import { JSDOM } from "jsdom";
import fs from "node:fs";
const out = JSON.parse(fs.readFileSync(new URL("./context-out.json", import.meta.url)));
const dom = new JSDOM(`<!doctype html><div id="root">${out.alice.html}</div>`, { url: "http://localhost/", pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, { window: w, document: w.document, Node: w.Node, DocumentFragment: w.DocumentFragment, history: w.history });
globalThis.__SSR_DATA__ = { user: "alice" };
const warns = [];
console.warn = (...a) => warns.push(a.join(" "));
const m = await import("./build/context-client.mjs");
const root = w.document.getElementById("root");
const q = (s) => root.querySelector(s);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (n, c) => { if (!c) fails.push(n); };
const text = (id) => q("#" + id)?.textContent;

const ids = ["outside", "inside", "nested", "probe"];
const before = Object.fromEntries(ids.map((i) => [i, q("#" + i)]));
m.hydrate(root, m.render);
check("hydration kept the server nodes (a provider adds no DOM)", ids.every((i) => before[i] && before[i] === q("#" + i)));
await tick();
check("no hydration warnings", warns.length === 0);
const expected = { outside: "light", inside: "dark", nested: "blue", "after-nested": "dark", sib1: "one", sib2: "two", "two-contexts": "alice", reactive: "dark", "in-route": "r", probe: "scoped" };
for (const [id, v] of Object.entries(expected)) check(`${id} = ${v} (got ${text(id)})`, text(id) === v);
check("useContext works in onMount", m.handles.mountSaw === "scoped");
check("deferred reads (onMount) see their own provider, even for siblings under one owner", ["inside:dark", "nested:blue", "after-nested:dark", "sib1:one", "sib2:two", "outside:light"].every((p) => m.handles.mounted[p.split(":")[0]] === p.split(":")[1]));

m.handles.dark.val = "changed";
await tick();
check("a provided state is reactive", text("reactive") === "changed");
check("the effect inside the provider is running", m.handles.effectRuns >= 2);

const runs = m.handles.effectRuns;
m.handles.show.val = false;
await tick();
check("removing the provider's parent runs the cleanups inside it", m.handles.cleanups === 1 && !!q("#gone"));
m.handles.dark.val = "again";
await tick();
check("and stops its effects", m.handles.effectRuns === runs);
m.handles.show.val = true;
await tick();
check("coming back creates a fresh scope", text("probe") === "scoped" && m.handles.cleanups === 1);

q("#h").dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
check("in an event handler there is no scope: the default, or a clear error", m.handles.inHandlerTheme === "light" && /outside a render/.test(m.handles.inHandlerError ?? "") && /User/.test(m.handles.inHandlerError));

m.navigate("/lazy");
await tick(30);
check("a lazy route finds the provider above it", text("lazy-read") === "r");

// API edges
check("provide() form", m.provide(m.User, 5, () => m.useContext(m.User)) === 5);
let err;
try { m.createRoot(() => m.useContext(m.User)); } catch (e) { err = e; }
check("no provider and no default is an error that says so", /no Provider above/.test(err?.message ?? "") && !/outside a render/.test(err?.message));
err = undefined;
try { m.provide(m.User, 1, "not a function"); } catch (e) { err = e; }
check("a non-function child is rejected with advice", err instanceof TypeError && /must be a function/.test(err.message));
check("default value outside any provider", m.createRoot(() => m.useContext(m.Theme)) === "light");
console.log(fails.length ? `FAIL context (browser): ${fails.join("; ")}` : "PASS context (browser)");
process.exit(fails.length ? 1 : 0);
