// Document head: <title>, <meta>, <link> and JSON-LD, declared from any component.
//
//   <Head
//     titleTemplate="%s · My blog"
//     title="Hello"                                            // or () => post.val.title
//     meta={[{ name: "description", content: "..." }, { property: "og:type", content: "article" }]}
//     link={[{ rel: "canonical", href: "https://example.com/hello" }]}
//     jsonLd={{ "@context": "https://schema.org", "@type": "BlogPosting", headline: "Hello" }}
//   />
//
// Every prop may be a function, which makes it reactive. Several <Head>s can be on the page: for
// the same tag the one created last wins (a page overrides the app's defaults) and its tags go
// away when it is removed, so the defaults come back. `titleTemplate` applies to the winning title.
//
// Server: tags are collected during the render and renderToString() returns them as `head`, to be
// placed in the template (keep <title> out of the template). Browser: the tags the server wrote are
// adopted, not duplicated, and updated in place when the page changes.
//
// A tag is identified by its key: `meta:name:description`, `link:canonical`, ... derived from its
// attributes, or set with a `key` field. A meta/link with nothing to derive a key from needs `key`.
// `<Head>` renders nothing, so it can go anywhere in a component.
import { effect, onCleanup, getSSRContext } from "./ui-cla";
import { isScriptUrl } from "./url-cla";

const ATTR_NAME = /^[a-z_:][-a-z0-9_:.]*$/;
const value = (v) => (typeof v === "function" ? v() : v);

const escapeText = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s) => escapeText(s).replace(/"/g, "&quot;");

function deriveKey(tag, a) {
  if (tag === "meta") {
    if (a.charset !== undefined) return "charset";
    for (const k of ["name", "property", "http-equiv", "itemprop"])
      if (a[k]) return `${k}:${a[k]}`;
  } else if (a.rel) {
    return [a.rel, a.hreflang, a.media].filter(Boolean).join(":");
  }
  return null;
}

function makeTag(tag, input) {
  if (!input || typeof input !== "object") return null;
  const attrs = {};
  for (const [name, v] of Object.entries(input)) {
    const k = name.toLowerCase();
    if (k === "key" || v == null || v === false) continue;
    // Attribute names come from data: only plain names, and never event handlers
    if (!ATTR_NAME.test(k) || k.startsWith("on")) continue;
    if ((k === "href" || k === "src") && isScriptUrl(v)) continue;
    attrs[k] = v === true ? "" : String(v);
  }
  const key = input.key ?? deriveKey(tag, attrs);
  return key ? { key: `${tag}:${key}`, tag, attrs } : null;
}

// JSON that is safe inside <script>: no "</script>", no line separators
const safeJson = (data) =>
  JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

// One <Head>'s props as plain data
function resolve(props) {
  const tags = [];
  for (const m of value(props.meta) ?? []) tags.push(makeTag("meta", m));
  for (const l of value(props.link) ?? []) tags.push(makeTag("link", l));
  const ld = value(props.jsonLd);
  if (ld != null)
    tags.push({
      key: "script:jsonld",
      tag: "script",
      attrs: { type: "application/ld+json" },
      text: safeJson(ld),
    });
  return {
    title: value(props.title),
    titleTemplate: value(props.titleTemplate),
    tags: tags.filter(Boolean),
  };
}

// Entries in creation order -> the final title and tags (a later entry wins for the same key)
function merge(entries) {
  let title;
  let template;
  const tags = new Map();
  for (const e of entries) {
    if (e.title != null) title = String(e.title);
    if (e.titleTemplate != null) template = String(e.titleTemplate);
    for (const t of e.tags) tags.set(t.key, t);
  }
  if (title !== undefined && template) {
    const plain = title;
    title = template.replace("%s", () => plain);
  }
  return { title, tags };
}

// Server: the head markup for what the render collected (ui-server-cla.js calls this)
export function renderHead(entries = []) {
  const { title, tags } = merge(entries);
  let out = title === undefined ? "" : `<title>${escapeText(title)}</title>`;
  for (const t of tags.values()) {
    const attrs = Object.entries(t.attrs)
      .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
      .join("");
    const key = ` data-head="${escapeAttr(t.key)}"`;
    out +=
      t.tag === "script"
        ? `<script${attrs}${key}>${t.text}</script>`
        : `<${t.tag}${attrs}${key}>`;
  }
  return out;
}

// Browser: make document.head match, reusing the tags that are already there
function apply({ title, tags }) {
  if (title !== undefined && document.title !== title) document.title = title;
  const existing = new Map();
  for (const node of document.head.querySelectorAll("[data-head]"))
    existing.set(node.getAttribute("data-head"), node);
  for (const [key, t] of tags) {
    let node = existing.get(key);
    if (node && node.localName !== t.tag) {
      node.remove();
      node = undefined;
    }
    if (!node) {
      node = document.createElement(t.tag);
      node.setAttribute("data-head", key);
      document.head.append(node);
    }
    existing.delete(key);
    for (const a of [...node.attributes])
      if (a.name !== "data-head" && !(a.name in t.attrs))
        node.removeAttribute(a.name);
    for (const [k, v] of Object.entries(t.attrs))
      if (node.getAttribute(k) !== v) node.setAttribute(k, v);
    if (t.text !== undefined && node.textContent !== t.text)
      node.textContent = t.text;
  }
  for (const node of existing.values()) node.remove(); // tags whose <Head> is gone
}

const active = []; // browser: live entries in creation order
let queued = false;
const queue = () => {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    apply(merge(active));
  });
};

export function Head(props) {
  const entry = { title: undefined, titleTemplate: undefined, tags: [] };
  const ssr = getSSRContext();
  if (ssr) (ssr.head ??= []).push(entry);
  else {
    active.push(entry);
    onCleanup(() => {
      active.splice(active.indexOf(entry), 1);
      queue();
    });
  }
  effect(() => {
    Object.assign(entry, resolve(props));
    if (!ssr) queue();
  });
  return null;
}
