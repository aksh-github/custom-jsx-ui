// End to end: HTML from the running server (with data from the API) + the browser bundle Vite
// built -> hydrate in jsdom. Usage: node tests/e2e-vite.mjs <serverPort> <path> <mockApiPort>
import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const [port, pagePath, mockPort] = [process.argv[2], process.argv[3], process.argv[4]];
const base = `http://localhost:${port}`;
const realFetch = globalThis.fetch;
const res = await realFetch(base + pagePath);
const status = res.status;
const html = await res.text();
const markup = html.replace(/<script>[\s\S]*?<\/script>/g, ""); // without the data payload, which repeats the content as JSON

const dom = new JSDOM(html, { url: base + pagePath, runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window;
// The browser bundle calls the real API URL; send it to the local mock and count the calls
const clientCalls = [];
globalThis.fetch = (u, o) => {
  clientCalls.push(String(u));
  return realFetch(String(u).replace("https://jsonplaceholder.typicode.com", `http://localhost:${mockPort}`), o);
};
Object.assign(globalThis, { window: w, document: w.document, Node: w.Node, DocumentFragment: w.DocumentFragment, history: w.history, MutationObserver: w.MutationObserver });
w.eval(html.match(/<script>(window\.__SSR_DATA__=[^<]*)<\/script>/)[1]); // data the server sent
globalThis.__SSR_DATA__ = w.__SSR_DATA__; // in a browser window === globalThis; here they are two objects

const warns = [];
console.warn = (...a) => { warns.push(a.join(" ")); if (process.env.DEBUG) process.stderr.write("WARN: " + a.join(" ") + "\n"); };
const root = w.document.getElementById("app");
const q = (s) => root.querySelector(s);
const qa = (s) => [...root.querySelectorAll(s)];
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
const fails = [];
const check = (n, c) => { if (!c) fails.push(n); };
const nodes = () => ({ like: q("#like"), main: q("main"), nav: q("nav a"), li: q("#posts li"), body: q(".body"), c: q("#comments li") });
const before = nodes();

// ----- what the server sent
check("server data in page", typeof w.__SSR_DATA__.renderedAt === "string");
if (pagePath === "/") {
  check("status 200", status === 200);
  check("10 posts in the server HTML", (markup.match(/<a [^>]*href="\/posts\/\d+"/g) || []).length === 10 && !markup.includes("Loading posts"));
}
if (pagePath === "/posts/1") {
  check("post and comments in the server HTML", markup.includes("post title 1") && (markup.match(/comment \d on post 1/g) || []).length === 5);
  check("API text escaped (not markup)", markup.includes("&lt;b&gt;markup&lt;/b&gt; &amp; an ampersand") && markup.includes("first line<br>second line"));
}
if (pagePath === "/posts/1") {
  const sent = JSON.stringify(w.__SSR_DATA__);
  check("the body is in the markup but not in the data sent to the browser", markup.includes("first line<br>second line with") && !sent.includes("bodyHtml") && !sent.includes("&lt;b&gt;") && sent.includes('"partial":true') && sent.includes("post title 1") && sent.includes("description"));
}
if (pagePath === "/posts/999") {
  check("unknown post gives 404", status === 404 && html.includes("No such post."));
}
if (pagePath === "/about") check("lazy page: fallback in server HTML", html.includes("Loading…") && !html.includes('id="about"'));

// ----- the head the server wrote
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
const titleOf = (h) => (h.match(/<title>([^<]*)<\/title>/) || [])[1];
const expectTitle = { "/": "All posts · Posts blog", "/posts/1": "post title 1 · Posts blog", "/posts/999": "Post not found · Posts blog", "/about": "About · Posts blog" }[pagePath];
check("one <title>, with the right text", (head.match(/<title>/g) || []).length === 1 && titleOf(head) === expectTitle);
check("default description present or overridden", /<meta name="description" content="[^"]+" data-head=/.test(head) || pagePath === "/posts/999");
if (pagePath === "/") check("canonical is absolute", head.includes(`<link rel="canonical" href="${base}/"`));
if (pagePath === "/posts/1") {
  check("post description, og and canonical", head.includes('content="first line second line with &lt;b&gt;markup&lt;/b&gt; &amp; an ampersand"') && head.includes(`<meta property="og:url" content="${base}/posts/1"`) && head.includes(`<link rel="canonical" href="${base}/posts/1"`) && head.includes('property="og:type" content="article"'));
  check("json-ld in head", /<script type="application\/ld\+json"[^>]*>\{"@context":"https:\/\/schema.org","@type":"BlogPosting","headline":"post title 1"/.test(head));
}
if (pagePath === "/posts/999") check("noindex for a missing post", head.includes('name="robots" content="noindex"'));
const headNodes = [...w.document.head.querySelectorAll("[data-head]")];

// ----- hydrate with the Vite-built bundle
const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), "../dist/client/assets");
const entry = fs.readdirSync(assets).find((f) => /^index-.*\.js$/.test(f));
await import(pathToFileURL(path.join(assets, entry)).href); // runs entry-client: hydrate()
const hydrationCalls = clientCalls.length;
check("no hydration warnings", warns.length === 0);
check("server nodes kept", Object.keys(before).every((k) => !before[k] || before[k] === nodes()[k]));
check("no data-hk left", !/data-hk/.test(root.innerHTML));
await tick();
check("head tags adopted, not duplicated", headNodes.length > 0 && headNodes.every((n) => n.isConnected) && w.document.head.querySelectorAll("[data-head]").length === headNodes.length && w.document.head.querySelectorAll("title").length === 1);
check("document.title unchanged by hydration", w.document.title === expectTitle);
await tick(30);
check("hydration made no API calls (data came with the page)", pagePath === "/about" || hydrationCalls === 0 && clientCalls.length === 0);
check("onMount ran", q("#js").textContent === "JS is on");
click(q("#like"));
await tick();
check("click works after hydration", q("#like").textContent === "Like 1");

// ----- client-side navigation: data did not come with the page, so it is loaded in the browser
if (pagePath === "/") {
  click(q('#posts a[href="/posts/3"]'));
  await tick(150);
  check("post loaded in the browser", q("h1")?.textContent === "post title 3" && qa("#comments li").length === 5);
  check("two API calls (post + comments)", clientCalls.length === 2);
  const h = w.document.head;
  check("head follows client-side navigation", w.document.title === "post title 3 · Posts blog" && h.querySelector('link[rel="canonical"]').href === `${base}/posts/3` && h.querySelectorAll('meta[name="description"]').length === 1 && h.querySelector('meta[name="description"]').content === "body of post 3 second line" && h.querySelector('meta[property="og:type"]')?.content === "article" && JSON.parse(h.querySelector('script[type="application/ld+json"]').textContent).headline === "post title 3");
}
if (pagePath === "/posts/1") {
  check("island kept", before.body === q(".body") && q(".body").innerHTML === "first line<br>second line with &lt;b&gt;markup&lt;/b&gt; &amp; an ampersand");
  check("5 comments hydrated", qa("#comments li").length === 5);
  click(q('nav a[href="/"]'));
  await tick(150);
  check("home loaded in the browser", qa("#posts li").length === 10 && clientCalls.length === 1);
  const h = w.document.head;
  check("post-only head tags removed on leaving the post", w.document.title === "All posts · Posts blog" && !h.querySelector('meta[property="og:type"]') && !h.querySelector('script[type="application/ld+json"]') && h.querySelector('link[rel="canonical"]').href === `${base}/` && h.querySelector('meta[name="description"]').content.startsWith("A demo blog"));
}
if (pagePath === "/about") check("lazy route loads on the client", q("#about")?.textContent === "About this blog.");
console.log(fails.length ? `FAIL e2e ${pagePath}: ${fails.join("; ")}` : `PASS e2e ${pagePath}`);
process.exit(fails.length ? 1 : 0);
