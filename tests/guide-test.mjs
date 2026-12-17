// Runs one of the guide's examples (docs/examples) in jsdom and checks that it does what the guide says.
// Usage: node tests/guide-test.mjs <counter|todo|form|lifecycle|fetch|router|context|head|ssr>
import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const name = process.argv[2];
const here = path.dirname(fileURLToPath(import.meta.url));
const ssr = name === "ssr" ? JSON.parse(fs.readFileSync(path.join(here, "guide-ssr-out.json"))) : null;
const page = ssr
  ? `<!doctype html><html><head>${ssr.head}</head><body><div id="app">${ssr.html}</div>${ssr.dataScript}</body></html>`
  : `<!doctype html><html><head></head><body><div id="root"></div></body></html>`;
const dom = new JSDOM(page, { url: "http://localhost/", runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, { window: w, document: w.document, Node: w.Node, DocumentFragment: w.DocumentFragment, history: w.history, MutationObserver: w.MutationObserver });
if (ssr) {
  w.eval(ssr.dataScript.replace(/<\/?script>/g, ""));
  globalThis.__SSR_DATA__ = w.__SSR_DATA__;
}
const warns = [];
console.warn = (...a) => warns.push(a.join(" "));

const fails = [];
const check = (n, c) => { if (!c) fails.push(n); };
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const root = w.document.getElementById(ssr ? "app" : "root");
const q = (s) => root.querySelector(s);
const qa = (s) => [...root.querySelectorAll(s)];
const text = (s) => q(s)?.textContent;
const click = (el) => (typeof el === "string" ? q(el) : el).dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
// A real user event is followed by a microtask checkpoint (the lib applies updates there); an event
// dispatched from a script is not, so flush after each one to behave like the browser
const typeInto = (sel, value) => { const el = q(sel); el.value = value; el.dispatchEvent(new w.Event("input", { bubbles: true })); m.flushSync(); };
const change = (sel, props) => { const el = q(sel); Object.assign(el, props); el.dispatchEvent(new w.Event("change", { bubbles: true })); m.flushSync(); };
const submit = (sel) => q(sel).dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));

// ---- example specific set-up that must happen before the bundle loads
const intervals = [];
const cleared = [];
const fetchCalls = [];
if (name === "lifecycle") {
  // Only the example's 1000 ms timer is faked (jsdom has its own animation-frame timer)
  const realSet = globalThis.setInterval, realClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, ms, ...a) => (ms === 1000 ? (intervals.push(fn), intervals.length) : realSet(fn, ms, ...a));
  globalThis.clearInterval = (id) => (typeof id === "number" ? cleared.push(id) : realClear(id));
}
if (name === "fetch") {
  const users = { 1: "Ada", 2: "Grace" };
  globalThis.fetch = (url, { signal } = {}) => {
    const call = { url, signal };
    fetchCalls.push(call);
    const id = Number(url.split("/").pop());
    return new Promise((resolve) =>
      setTimeout(() => resolve(users[id] ? { ok: true, status: 200, json: async () => ({ name: users[id] }) } : { ok: false, status: 500 }), 15),
    );
  };
}

const pre = ssr ? { h1: root.querySelector("h1"), btn: root.querySelector("#inc"), js: root.querySelector("#js").textContent } : null;
const bundle = "build/" + (ssr ? "guide-ssr-client.mjs" : "guide-client.mjs");
const m = await import(pathToFileURL(path.join(here, bundle)).href);
// The mount pattern the guide teaches
const mount = (App) => m.createRoot(() => m.appendChild(root, App({})));

const tests = {
  async counter() {
    mount(m.counter.App);
    check("initial text", text("#label") === "Count: 0 (doubled: 0)");
    check("decrement disabled at 0", q("#dec").disabled === true);
    click("#inc"); m.flushSync();
    check("reactive text updates", text("#label") === "Count: 1 (doubled: 2)");
    check("disabled attribute follows state", q("#dec").disabled === false);
    click("#inc"); click("#inc");
    await Promise.resolve(); // updates are applied in a microtask without flushSync()
    check("batched update applied after a microtask", text("#label") === "Count: 3 (doubled: 6)");
    check("reactive class and text", q("#size").className === "big" && text("#size") === "big");
  },

  async todo() {
    mount(m.todo.App);
    check("starts empty with a fallback", !!q(".empty") && text("#count") === "0 open");
    const add = (t) => { typeInto("#new", t); submit("#add"); m.flushSync(); };
    add("Buy milk");
    add("Walk dog");
    check("two rows, input cleared", qa("#list li:not(.empty)").length === 2 && q("#new").value === "" && !q(".empty") && text("#count") === "2 open");
    const first = q("#list li input[type=checkbox]");
    first.checked = true; first.dispatchEvent(new w.Event("change", { bubbles: true })); m.flushSync();
    check("toggle replaces the item: row re-rendered as done", q("#list li").className === "done" && text("#count") === "1 open");
    const filterBtn = (f) => qa("nav button").find((b) => b.textContent === f);
    click(filterBtn("done")); m.flushSync();
    check("filter: done", qa("#list li:not(.empty)").length === 1 && text("#list li span") === "Buy milk");
    click(filterBtn("open")); m.flushSync();
    check("filter: open", qa("#list li:not(.empty)").length === 1 && text("#list li span") === "Walk dog");
    click(filterBtn("all")); m.flushSync();
    click(q("#list li .remove")); m.flushSync();
    check("remove", qa("#list li:not(.empty)").length === 1 && text("#list li span") === "Walk dog");
    click(q("#list li .remove")); m.flushSync();
    check("empty again shows the fallback", !!q(".empty"));
  },

  async form() {
    mount(m.form.App);
    check("invalid at first", q("button[type=submit]").disabled === true && text("#name-error") === "Name needs at least 2 characters" && text("#agree-error") === "You must accept the terms");
    typeInto("#name", "Al"); m.flushSync();
    check("name error clears", text("#name-error") === "");
    change("#agree", { checked: true }); m.flushSync();
    check("valid: submit enabled, no errors", q("button[type=submit]").disabled === false && text("#agree-error") === "");
    change("#plan", { value: "pro" }); m.flushSync();
    check("select is controlled", q("#plan").value === "pro");
    submit("#signup"); m.flushSync();
    check("submit result shown", text("#done") === "Welcome Al (pro)");
  },

  async lifecycle() {
    mount(m.lifecycle.App);
    await tick();
    check("onMount ran after mount: focus and one interval", w.document.activeElement?.placeholder === "focused on mount" && intervals.length === 1);
    check("effect ran", w.document.title === "ticks: 0");
    intervals[0](); m.flushSync();
    check("state updates from a timer", text("#ticks") === "1" && w.document.title === "ticks: 1");
    click("#toggle"); m.flushSync();
    check("removed: element gone and the interval cleared by onMount's cleanup", !q("#ticker") && cleared.length === 1);
    click("#toggle"); m.flushSync(); await tick();
    check("shown again: fresh interval", !!q("#ticker") && intervals.length === 2);
  },

  async fetch() {
    mount(m.fetchEx.App);
    check("pending first", !!q("#pending"));
    await tick(40);
    check("loaded", text("#user") === "Ada" && q("#user").className === "");
    click("#next"); m.flushSync();
    check("keepPreviousData: old data shown as stale while loading", text("#user") === "Ada" && q("#user").className === "stale");
    await tick(40);
    check("new data", text("#user") === "Grace" && q("#user").className === "");
    click("#next"); m.flushSync();
    click("#next"); m.flushSync();
    check("a superseded request is aborted", fetchCalls[2].signal.aborted === true && fetchCalls[2].url.endsWith("/3"));
    await tick(40);
    check("failure shown", text("#failed") === "Failed: HTTP 500");
    const n = fetchCalls.length;
    click("#reload"); m.flushSync();
    check("refetch loads again", fetchCalls.length === n + 1);
  },

  async router() {
    mount(m.routerApp.App);
    check("home route", text("#home") === "Home");
    click('a[href="/users/1"]');
    await tick(20);
    const ada = q('a[href="/users/1"]');
    check("route with a loader and params", text("#user") === "Ada (#1)" && w.location.pathname === "/users/1");
    check("Link activeClass and aria-current", ada.classList.contains("active") && ada.getAttribute("aria-current") === "page" && !q('a[href="/"]').classList.contains("active"));
    click("#go");
    await tick(20);
    check("programmatic navigate", text("#user") === "Grace (#2)" && w.location.pathname === "/users/2");
    m.navigate("/users/9");
    await tick(20);
    check("a 404 from the loader reaches AsyncView failed", text("#user-error") === "No such user");
    m.navigate("/search");
    await tick();
    typeInto("#q", "cats"); await tick();
    check("query string is reactive", text("#results") === "Searching for: cats" && w.location.search === "?q=cats");
    m.navigate("/nope");
    await tick();
    check("fallback", text("#nf") === "Not found");
    m.navigate("/old-home");
    await tick();
    check("redirect route", text("#home") === "Home" && w.location.pathname === "/");
  },

  async nested() {
    mount(m.nested.App);
    check("outer route", text("#home") === "Home");
    m.navigate("/docs"); await tick();
    check("nested index route", text("#intro") === "Intro" && m.nested.mounts() === 1);
    const nav = q("#docs nav");
    m.navigate("/docs/install"); await tick();
    check("nested :param route; the parent layout was not re-created", text("#page") === "Page install" && q("#docs nav") === nav && m.nested.mounts() === 1);
    m.navigate("/docs/new"); await tick();
    check("the most specific pattern wins, whatever the order", text("#new-page") === "What is new" && !q("#page"));
    m.navigate("/elsewhere"); await tick();
    check("outer fallback", text("#nf") === "Not found");
  },

  async context() {
    mount(m.context.App);
    check("child reads the provided value", q("#page").className === "page light" && text("#toggle") === "Mode: light");
    click("#toggle"); m.flushSync();
    check("provided state is reactive", q("#page").className === "page dark" && text("#toggle") === "Mode: dark");
  },

  async head() {
    mount(m.head.App);
    await tick();
    const meta = (n) => w.document.head.querySelector(`meta[name="${n}"]`)?.content;
    check("defaults", w.document.title === "Site · My site" && meta("description") === "Default description");
    click("#toggle"); await tick();
    check("a mounted <Head> wins", w.document.title === "A post · My site" && meta("description") === "About the post" && w.document.head.querySelector('link[rel="canonical"]')?.href === "https://example.com/post");
    click("#toggle"); await tick();
    check("and the defaults come back when it goes away", w.document.title === "Site · My site" && meta("description") === "Default description" && !w.document.head.querySelector('link[rel="canonical"]'));
  },

  async ssr() {
    check("server html and head", /Hello alice/.test(ssr.html) && /no JS yet/.test(ssr.html) && ssr.head.includes("<title>Hello alice</title>") && ssr.dataScript.includes('{"user":"alice"}') && ssr.status === 200);
    check("the page said \"no JS yet\" before the script ran", pre.js === "no JS yet");
    // docs/examples/ssr/entry-client.jsx ran when the bundle loaded: it hydrated #app
    check("hydration kept the server's nodes", q("h1") === pre.h1 && q("#inc") === pre.btn && !/data-hk/.test(root.innerHTML));
    check("no hydration warnings", warns.length === 0);
    await tick();
    check("onMount ran in the browser only", text("#js") === "JS is on");
    click("#inc"); m.flushSync?.();
    await tick();
    check("event handlers work", text("#inc") === "Clicked 1 times");
  },
};

if (!tests[name]) { console.log("unknown example " + name); process.exit(2); }
await tests[name]();
console.log(fails.length ? `FAIL guide ${name}: ${fails.join("; ")}` : `PASS guide ${name}`);
process.exit(fails.length ? 1 : 0);
