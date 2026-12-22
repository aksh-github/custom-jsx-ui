// src/lib/ui-server.js
import { parseHTML } from "linkedom";

// src/lib/url.js
var SCRIPT_SCHEMES = /* @__PURE__ */ new Set(["javascript:", "vbscript:"]);
function normalizeUrl(value2) {
  return String(value2).replace(/[\u0000-\u0020]/g, "").replace(/\\/g, "/");
}
function urlScheme(value2) {
  const match = /^[a-z][a-z\d+.-]*:/i.exec(normalizeUrl(value2));
  return match ? match[0].toLowerCase() : null;
}
function isScriptUrl(value2) {
  return SCRIPT_SCHEMES.has(urlScheme(value2));
}

// src/lib/ui.js
var activeEffect = null;
var activeOwner = null;
var isFlushScheduled = false;
var isFlushing = false;
var pendingEffects = /* @__PURE__ */ new Set();
var MAX_RUNS_PER_FLUSH = 100;
var MAX_FLUSH_BATCHES = 1e4;
function reportError(err) {
  if (typeof globalThis.reportError === "function") globalThis.reportError(err);
  else console.error(err);
}
function createOwner(parent) {
  return {
    // A Set so a child disposed early (e.g. an effect's own dispose()) can unregister itself
    cleanups: /* @__PURE__ */ new Set(),
    disposed: false,
    depth: parent ? parent.depth + 1 : 0,
    // Used only to find an error handler (createRoot's onError); disposal does not follow it
    parent: parent ?? null,
    onError: null
  };
}
function handleError(err, owner) {
  for (let o = owner; o; o = o.parent) {
    if (!o.onError || o.disposed) continue;
    try {
      untrack(() => o.onError(err));
      return true;
    } catch (next) {
      err = next;
    }
  }
  return false;
}
function disposeOwner(owner) {
  if (owner.disposed) return;
  owner.disposed = true;
  const prevEffect = activeEffect;
  activeEffect = null;
  const cleanups = [...owner.cleanups];
  owner.cleanups.clear();
  try {
    for (let i = cleanups.length - 1; i >= 0; i--) {
      try {
        cleanups[i]();
      } catch (err) {
        reportError(err);
      }
    }
  } finally {
    activeEffect = prevEffect;
  }
}
function scheduleFlush() {
  if (isFlushScheduled || isFlushing) return;
  isFlushScheduled = true;
  queueMicrotask(flushSync);
}
function flushSync() {
  isFlushScheduled = false;
  if (isFlushing) return;
  isFlushing = true;
  const runCounts = /* @__PURE__ */ new Map();
  let batches = 0;
  try {
    while (pendingEffects.size > 0) {
      if (++batches > MAX_FLUSH_BATCHES) {
        pendingEffects.clear();
        reportError(
          new Error(
            "flushSync: update loop did not settle; remaining updates were dropped"
          )
        );
        break;
      }
      const batch = [...pendingEffects].sort((a, b) => a.depth - b.depth);
      for (const runner of batch) {
        if (!pendingEffects.delete(runner) || runner.disposed) continue;
        const runs = (runCounts.get(runner) ?? 0) + 1;
        if (runs > MAX_RUNS_PER_FLUSH) {
          if (runs === MAX_RUNS_PER_FLUSH + 1) {
            runCounts.set(runner, runs);
            reportLoop(runner);
          }
          continue;
        }
        runCounts.set(runner, runs);
        try {
          runner();
        } catch (err) {
          reportError(err);
        }
      }
    }
  } finally {
    isFlushing = false;
  }
}
function reportLoop(runner) {
  const err = new Error(
    `flushSync: an effect re-ran more than ${MAX_RUNS_PER_FLUSH} times in one update and was paused. It, or an effect it triggers, keeps writing state that it reads.`
  );
  if (!handleError(err, runner.owner)) reportError(err);
}
function untrack(fn) {
  const prevEffect = activeEffect;
  activeEffect = null;
  try {
    return fn();
  } finally {
    activeEffect = prevEffect;
  }
}
function createRoot(fn, { onError } = {}) {
  const owner = createOwner(activeOwner);
  if (typeof onError === "function") owner.onError = onError;
  const dispose = () => disposeOwner(owner);
  const prevOwner = activeOwner;
  const prevEffect = activeEffect;
  activeOwner = owner;
  activeEffect = null;
  try {
    return fn(dispose);
  } catch (err) {
    const handled = owner.onError ? handleError(err, owner) : false;
    dispose();
    if (!handled) throw err;
  } finally {
    activeOwner = prevOwner;
    activeEffect = prevEffect;
  }
}
var warnedNoOwner = false;
function onCleanup(fn) {
  if (!activeOwner) {
    if (!warnedNoOwner) {
      warnedNoOwner = true;
      console.warn(
        "onCleanup/effect called outside an owner (createRoot(), a component, or runWithOwner(getOwner(), ...) in async callbacks): this cleanup will never run."
      );
    }
    return;
  }
  if (activeOwner.disposed) {
    try {
      fn();
    } catch (err) {
      reportError(err);
    }
    return;
  }
  activeOwner.cleanups.add(fn);
}
function cleanupEffect(runner) {
  for (const subSet of runner.deps) subSet.delete(runner);
  runner.deps.clear();
  if (runner.owner) {
    disposeOwner(runner.owner);
    runner.owner = null;
  }
}
function effect(fn) {
  const parentOwner = activeOwner;
  const run = () => {
    if (run.disposed) return;
    cleanupEffect(run);
    run.owner = createOwner(parentOwner);
    const prevEffect = activeEffect;
    const prevOwner = activeOwner;
    activeEffect = run;
    activeOwner = run.owner;
    try {
      fn();
    } catch (err) {
      if (!handleError(err, run.owner)) throw err;
    } finally {
      activeEffect = prevEffect;
      activeOwner = prevOwner;
    }
  };
  run.deps = /* @__PURE__ */ new Set();
  run.owner = null;
  run.disposed = false;
  run.depth = parentOwner ? parentOwner.depth + 1 : 0;
  const dispose = () => {
    if (run.disposed) return;
    run.disposed = true;
    pendingEffects.delete(run);
    cleanupEffect(run);
    parentOwner?.cleanups.delete(dispose);
  };
  onCleanup(dispose);
  run();
  return dispose;
}
function state(initialValue) {
  let value2 = initialValue;
  const subscribers = /* @__PURE__ */ new Set();
  return {
    get val() {
      if (activeEffect && !activeEffect.disposed) {
        subscribers.add(activeEffect);
        activeEffect.deps.add(subscribers);
      }
      return value2;
    },
    set val(newValue) {
      if (Object.is(value2, newValue)) return;
      value2 = newValue;
      if (subscribers.size > 0) {
        for (const runner of subscribers) {
          if (runner.onDirty) runner.onDirty();
          pendingEffects.add(runner);
        }
        scheduleFlush();
      }
    }
  };
}
var hk = null;
var HK_ATTR = "data-hk";
var isServer = () => hk !== null && hk.mode === "ssr";
var isHydrating = () => hk !== null && hk.mode === "hydrate";
function listen(element, name, fn) {
  if (!isServer()) element.addEventListener(name, fn);
}
function toNodes(value2) {
  if (value2 == null || value2 === false || value2 === true) return [];
  if (typeof value2 === "function") {
    const fragment = document.createDocumentFragment();
    mountReactiveChild(fragment, value2);
    return [...fragment.childNodes];
  }
  if (Array.isArray(value2)) return value2.flatMap(toNodes);
  if (value2 instanceof DocumentFragment) return [...value2.childNodes];
  if (value2 instanceof Node) return [value2];
  return [document.createTextNode(String(value2))];
}
function collectRange(nodes) {
  if (nodes.length < 2) return nodes;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (!first.parentNode || first.parentNode !== last.parentNode) return nodes;
  const out = [];
  for (let n = first; n; n = n.nextSibling) {
    out.push(n);
    if (n === last) return out;
  }
  return nodes;
}
function bounds(nodes) {
  return nodes.length > 2 ? [nodes[0], nodes[nodes.length - 1]] : nodes;
}
function removeNodes(nodes) {
  const range = collectRange(nodes);
  for (const node of range) node.remove();
  if (range !== nodes) for (const node of nodes) node.remove();
}
function isTextValue(value2) {
  const type = typeof value2;
  return type === "string" || type === "number" || type === "bigint";
}
function nodesBetween(start, end) {
  const out = [];
  let n = start.nextSibling;
  while (n && n !== end) {
    out.push(n);
    n = n.nextSibling;
  }
  if (!n && hk) hk.mismatch = true;
  return out;
}
function createMarkers(parent) {
  if (hk === null) {
    const anchor2 = document.createComment("");
    const end2 = document.createComment("");
    parent.append(anchor2, end2);
    return { anchor: anchor2, end: end2, adopted: false };
  }
  const id = hk.id++;
  if (isHydrating()) {
    const anchor2 = hk.index.get("[" + id);
    const end2 = hk.index.get("]" + id);
    if (anchor2 && end2) {
      claimMarker("[" + id);
      claimMarker("]" + id);
      return { anchor: anchor2, end: end2, adopted: true };
    }
    hk.mismatch = true;
  }
  const anchor = document.createComment("[" + id);
  const end = document.createComment("]" + id);
  if (!isHydrating()) parent.append(anchor, end);
  return { anchor, end, adopted: false };
}
function mountReactiveChild(parent, fn) {
  const { anchor, end, adopted } = createMarkers(parent);
  let adopting = adopted;
  let currentNodes = [];
  let ownText = null;
  effect(() => {
    let value2;
    let nextNodes;
    try {
      value2 = fn();
      if (!(isTextValue(value2) && ownText)) nextNodes = toNodes(value2);
    } catch (err) {
      removeNodes(currentNodes);
      currentNodes = [];
      ownText = null;
      throw err;
    }
    const isText = isTextValue(value2);
    if (adopting) {
      adopting = false;
      currentNodes = nodesBetween(anchor, end);
      if (nextNodes.some((n) => n.nodeType === 1 && !n.parentNode))
        hk.mismatch = true;
      if (isText) {
        const text = String(value2);
        const only = currentNodes.length === 1 && currentNodes[0].nodeType === 3 ? currentNodes[0] : null;
        if (only) {
          if (only.data !== text) only.data = text;
          ownText = only;
        } else if (text !== "" || currentNodes.length) hk.mismatch = true;
      }
      currentNodes = bounds(currentNodes);
      return;
    }
    if (isText && ownText) {
      const text = String(value2);
      if (ownText.data !== text) ownText.data = text;
      return;
    }
    if (anchor.parentNode) {
      for (const node of nextNodes)
        warnIfWrongNamespace(anchor.parentNode, node);
    }
    removeNodes(currentNodes);
    anchor.after(...nextNodes);
    currentNodes = bounds(nextNodes);
    ownText = isText ? nextNodes[0] : null;
  });
  onCleanup(() => {
    removeNodes(currentNodes);
    currentNodes = [];
    ownText = null;
    anchor.remove();
    end.remove();
  });
}
var EVENT_ALIASES = { doubleclick: "dblclick" };
var PROPERTY_KEYS = /* @__PURE__ */ new Set([
  "value",
  "checked",
  "selected",
  "indeterminate",
  "muted",
  "defaultValue",
  "defaultChecked"
]);
function isEventKey(key) {
  return /^on[a-z]/i.test(key);
}
function appendChild(parent, child) {
  if (child == null || child === false || child === true) return;
  if (typeof child === "function") {
    mountReactiveChild(parent, child);
  } else if (Array.isArray(child)) {
    for (const c of child) appendChild(parent, c);
  } else if (child instanceof Node) {
    if (isHydrating()) {
      if (child.nodeType === 1 && !child.parentNode) hk.mismatch = true;
      return;
    }
    warnIfWrongNamespace(parent, child);
    parent.append(child);
  } else {
    if (isHydrating()) return;
    parent.append(document.createTextNode(String(child)));
  }
}
var SVG_NS = "http://www.w3.org/2000/svg";
var ATTR_NS = {
  xlink: "http://www.w3.org/1999/xlink",
  xml: "http://www.w3.org/XML/1998/namespace",
  xmlns: "http://www.w3.org/2000/xmlns/"
};
var SVG_TAGS = new Set(
  "svg animate animateMotion animateTransform circle clipPath defs desc ellipse feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence filter foreignObject g image line linearGradient marker mask metadata mpath path pattern polygon polyline radialGradient rect set stop switch symbol text textPath tspan use view".split(" ")
);
var SVG_AMBIGUOUS_TAGS = /* @__PURE__ */ new Set(["a", "script", "style", "title"]);
var SVG_ATTR_ALIASES = /* @__PURE__ */ new Map([
  ["xlinkActuate", "xlink:actuate"],
  ["xlinkArcrole", "xlink:arcrole"],
  ["xlinkHref", "xlink:href"],
  ["xlinkRole", "xlink:role"],
  ["xlinkShow", "xlink:show"],
  ["xlinkTitle", "xlink:title"],
  ["xlinkType", "xlink:type"],
  ["xmlBase", "xml:base"],
  ["xmlLang", "xml:lang"],
  ["xmlSpace", "xml:space"],
  ["xmlnsXlink", "xmlns:xlink"]
]);
for (const name of "alignment-baseline baseline-shift clip-path clip-rule color-interpolation color-interpolation-filters color-profile color-rendering dominant-baseline enable-background fill-opacity fill-rule flood-color flood-opacity font-family font-size font-size-adjust font-stretch font-style font-variant font-weight glyph-orientation-horizontal glyph-orientation-vertical image-rendering letter-spacing lighting-color marker-end marker-mid marker-start paint-order pointer-events shape-rendering stop-color stop-opacity stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-anchor text-decoration text-rendering transform-origin unicode-bidi vector-effect word-spacing writing-mode".split(" ")) {
  SVG_ATTR_ALIASES.set(
    name.replace(/-([a-z])/g, (_, c) => c.toUpperCase()),
    name
  );
}
function warnIfWrongNamespace(parent, node) {
  if (node.nodeType === 1 && parent.namespaceURI === SVG_NS && parent.localName !== "foreignObject" && node.namespaceURI !== SVG_NS && SVG_AMBIGUOUS_TAGS.has(node.localName)) {
    console.warn(
      `<${node.localName}> inside <${parent.localName}> was created as an HTML element. Use xmlns={SVG_NS} to create the SVG version.`
    );
  }
}
var RESYNC_EVENTS = {
  value: ["input", "change"],
  checked: ["input", "change", "click"]
};
function bindAttr(element, key, val, handled) {
  if (typeof val !== "function") {
    setAttr(element, key, val);
    return;
  }
  let prev;
  effect(() => {
    const next = val();
    if (Object.is(next, prev)) return;
    setAttr(element, key, next, prev);
    prev = next;
  });
  const events = handled && RESYNC_EVENTS[key];
  if (!events) return;
  for (const evt of events) {
    if (!handled.has(evt)) continue;
    listen(element, evt, (e) => {
      if (e.isComposing || element.validity?.badInput) return;
      const want = untrack(val);
      let matches;
      if (key !== "value") matches = element.checked === !!want;
      else if (element.type === "number" && want !== "" && want != null) {
        matches = Number(element.value) === Number(want);
      } else matches = element.value === String(want ?? "");
      if (matches) return;
      setAttr(element, key, want, prev);
      prev = want;
    });
  }
}
function el(tag, props) {
  const { children, ref, key: _key, xmlns, ...attrs } = props ?? {};
  const hid = hk ? hk.id++ : -1;
  let element = null;
  if (isHydrating()) {
    element = claimElement(hid, tag);
    if (!element) hk.mismatch = true;
  }
  if (!element) {
    if (typeof xmlns === "string")
      element = document.createElementNS(xmlns, tag);
    else if (SVG_TAGS.has(tag)) element = document.createElementNS(SVG_NS, tag);
    else element = document.createElement(tag);
  }
  if (isServer()) element.setAttribute(HK_ATTR, String(hid));
  const deferred = [];
  const handled = /* @__PURE__ */ new Set();
  for (const [key, val] of Object.entries(attrs)) {
    if (typeof val === "function" && isEventKey(key)) {
      const evt = key.slice(2).toLowerCase();
      const name = EVENT_ALIASES[evt] ?? evt;
      listen(element, name, val);
      handled.add(name);
    } else if (PROPERTY_KEYS.has(key) && (isServer() || key in element)) {
      deferred.push(key, val);
    } else {
      bindAttr(element, key, val);
    }
  }
  appendChild(element, children);
  for (let i = 0; i < deferred.length; i += 2) {
    bindAttr(element, deferred[i], deferred[i + 1], handled);
  }
  if (!isServer()) {
    if (typeof ref === "function") ref(element);
    else if (ref && typeof ref === "object") ref.current = element;
  }
  return element;
}
function setStyleProp(style, name, value2) {
  if (name.startsWith("--")) {
    if (value2 == null || value2 === false) style.removeProperty(name);
    else style.setProperty(name, String(value2));
  } else {
    style[name] = value2 == null || value2 === false ? "" : value2;
  }
}
function resolveAttrName(element, key) {
  if (key === "className") return [null, "class"];
  if (key === "htmlFor") return [null, "for"];
  const name = element.namespaceURI === SVG_NS ? SVG_ATTR_ALIASES.get(key) ?? key : key;
  const colon = name.indexOf(":");
  const ns = colon > 0 ? ATTR_NS[name.slice(0, colon)] : void 0;
  return [ns ?? null, name];
}
var STRING_BOOLEAN_ATTRS = /* @__PURE__ */ new Set([
  "draggable",
  "spellcheck",
  "contenteditable"
]);
function isStringBooleanAttr(name) {
  return name.startsWith("aria-") || STRING_BOOLEAN_ATTRS.has(name.toLowerCase());
}
var URL_ATTRS = /* @__PURE__ */ new Set([
  "href",
  "xlink:href",
  "src",
  "action",
  "formaction",
  "data",
  "poster",
  "cite",
  "background"
]);
function setServerProperty(element, key, val) {
  if (key === "value" || key === "defaultValue") {
    const text = val == null ? "" : String(val);
    if (element.localName === "textarea") element.textContent = text;
    else if (element.localName === "select") {
      for (const option of element.querySelectorAll("option")) {
        const v = option.hasAttribute("value") ? option.getAttribute("value") : option.textContent;
        if (v === text) option.setAttribute("selected", "");
        else option.removeAttribute("selected");
      }
    } else element.setAttribute("value", text);
  } else if (key !== "indeterminate") {
    const name = key === "defaultChecked" ? "checked" : key;
    if (val) element.setAttribute(name, "");
    else element.removeAttribute(name);
  }
}
function setAttr(element, key, val, prev) {
  const [attrNs, attrName] = resolveAttrName(element, key);
  if (val != null && typeof val !== "boolean" && URL_ATTRS.has(attrName.toLowerCase()) && isScriptUrl(val)) {
    console.warn(
      `<${element.localName} ${attrName}>: blocked script URL ${JSON.stringify(String(val))}. Use an event handler instead.`
    );
    val = null;
  }
  if (key === "style" && val && typeof val === "object") {
    if (prev && typeof prev === "object") {
      for (const name of Object.keys(prev)) {
        if (!(name in val)) setStyleProp(element.style, name, null);
      }
    } else if (prev != null) {
      element.removeAttribute("style");
    }
    for (const [name, value2] of Object.entries(val)) {
      setStyleProp(element.style, name, value2);
    }
  } else if (PROPERTY_KEYS.has(key) && (isServer() || key in element)) {
    if (isServer()) setServerProperty(element, key, val);
    else if (key === "value" || key === "defaultValue")
      element[key] = val ?? "";
    else element[key] = !!val;
  } else if (typeof val === "boolean" && !attrNs && isStringBooleanAttr(attrName)) {
    element.setAttribute(attrName, String(val));
  } else if (val === false || val == null) {
    if (attrNs) element.removeAttributeNS(attrNs, attrName.split(":")[1]);
    else element.removeAttribute(attrName);
  } else if (attrNs) {
    element.setAttributeNS(attrNs, attrName, val === true ? "" : val);
  } else {
    element.setAttribute(attrName, val === true ? "" : val);
  }
}
function onMount(fn) {
  if (isServer()) return;
  const owner = activeOwner;
  let cancelled = false;
  onCleanup(() => {
    cancelled = true;
  });
  queueMicrotask(() => {
    if (cancelled || owner && owner.disposed) return;
    const prevOwner = activeOwner;
    const prevEffect = activeEffect;
    activeOwner = owner;
    activeEffect = null;
    try {
      const cleanup = fn();
      if (typeof cleanup === "function") onCleanup(cleanup);
    } catch (err) {
      if (!handleError(err, owner)) reportError(err);
    } finally {
      activeOwner = prevOwner;
      activeEffect = prevEffect;
    }
  });
}
var ssrHooks = [];
function getSSRContext() {
  return hk?.ctx ?? null;
}
function serializeSSRData(data) {
  const json = JSON.stringify(data ?? null).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `<script>window.__SSR_DATA__=${json}</script>`;
}
function ssrPass(container, render2, ctx) {
  hk = { mode: "ssr", id: 0, mismatch: false, ctx };
  try {
    for (const hook of ssrHooks) hook(ctx);
    return createRoot((dispose) => {
      appendChild(container, render2());
      return dispose;
    });
  } finally {
    hk = null;
  }
}
function claimMarker(key) {
  const node = hk.index.get(key);
  if (node) node.data = "";
  return node;
}
function claimElement(id, tag) {
  const node = hk.index.get(String(id));
  if (!node || node.nodeType !== 1 || node.localName.toLowerCase() !== tag.toLowerCase()) {
    return null;
  }
  node.removeAttribute(HK_ATTR);
  return node;
}

// src/lib/head.js
var ATTR_NAME = /^[a-z_:][-a-z0-9_:.]*$/;
var value = (v) => typeof v === "function" ? v() : v;
var escapeText = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
var escapeAttr = (s) => escapeText(s).replace(/"/g, "&quot;");
function deriveKey(tag, a) {
  if (tag === "meta") {
    if (a.charset !== void 0) return "charset";
    for (const k of ["name", "property", "http-equiv", "itemprop"]) if (a[k]) return `${k}:${a[k]}`;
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
    if (!ATTR_NAME.test(k) || k.startsWith("on")) continue;
    if ((k === "href" || k === "src") && isScriptUrl(v)) continue;
    attrs[k] = v === true ? "" : String(v);
  }
  const key = input.key ?? deriveKey(tag, attrs);
  return key ? { key: `${tag}:${key}`, tag, attrs } : null;
}
var safeJson = (data) => JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
function resolve(props) {
  const tags = [];
  for (const m of value(props.meta) ?? []) tags.push(makeTag("meta", m));
  for (const l of value(props.link) ?? []) tags.push(makeTag("link", l));
  const ld = value(props.jsonLd);
  if (ld != null) tags.push({ key: "script:jsonld", tag: "script", attrs: { type: "application/ld+json" }, text: safeJson(ld) });
  return { title: value(props.title), titleTemplate: value(props.titleTemplate), tags: tags.filter(Boolean) };
}
function merge(entries) {
  let title;
  let template;
  const tags = /* @__PURE__ */ new Map();
  for (const e of entries) {
    if (e.title != null) title = String(e.title);
    if (e.titleTemplate != null) template = String(e.titleTemplate);
    for (const t of e.tags) tags.set(t.key, t);
  }
  if (title !== void 0 && template) {
    const plain = title;
    title = template.replace("%s", () => plain);
  }
  return { title, tags };
}
function renderHead(entries = []) {
  const { title, tags } = merge(entries);
  let out = title === void 0 ? "" : `<title>${escapeText(title)}</title>`;
  for (const t of tags.values()) {
    const attrs = Object.entries(t.attrs).map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join("");
    const key = ` data-head="${escapeAttr(t.key)}"`;
    out += t.tag === "script" ? `<script${attrs}${key}>${t.text}</script>` : `<${t.tag}${attrs}${key}>`;
  }
  return out;
}
function apply({ title, tags }) {
  if (title !== void 0 && document.title !== title) document.title = title;
  const existing = /* @__PURE__ */ new Map();
  for (const node of document.head.querySelectorAll("[data-head]")) existing.set(node.getAttribute("data-head"), node);
  for (const [key, t] of tags) {
    let node = existing.get(key);
    if (node && node.localName !== t.tag) {
      node.remove();
      node = void 0;
    }
    if (!node) {
      node = document.createElement(t.tag);
      node.setAttribute("data-head", key);
      document.head.append(node);
    }
    existing.delete(key);
    for (const a of [...node.attributes]) if (a.name !== "data-head" && !(a.name in t.attrs)) node.removeAttribute(a.name);
    for (const [k, v] of Object.entries(t.attrs)) if (node.getAttribute(k) !== v) node.setAttribute(k, v);
    if (t.text !== void 0 && node.textContent !== t.text) node.textContent = t.text;
  }
  for (const node of existing.values()) node.remove();
}
var active = [];
var queued = false;
var queue = () => {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    apply(merge(active));
  });
};
function Head(props) {
  const entry = { title: void 0, titleTemplate: void 0, tags: [] };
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

// src/lib/ui-server.js
var { document: document2, Node: Node2, DocumentFragment: DocumentFragment2 } = parseHTML(
  "<!doctype html><html><body></body></html>"
);
Object.assign(globalThis, { document: document2, Node: Node2, DocumentFragment: DocumentFragment2 });
function renderToString(render2, { url = "/", data } = {}) {
  const ctx = { url, data, redirect: null, status: 200 };
  const container = document2.createElement("div");
  const dispose = ssrPass(container, render2, ctx);
  const html = container.innerHTML;
  const head = renderHead(ctx.head);
  dispose();
  return { html, head, redirect: ctx.redirect, status: ctx.redirect ? 302 : ctx.status };
}

// src/lib/ui-jsx.js
function createElement(type, props) {
  props = props ?? {};
  if (typeof type === "function") {
    return untrack(() => type(props));
  }
  return el(type, props);
}
function jsx(type, props, key) {
  return createElement(type, props);
}

// docs/examples/ssr/app.jsx
function App({ data }) {
  const count = state(0);
  const ready = state(false);
  const user = data?.user ?? "guest";
  onMount(() => ready.val = true);
  return /* @__PURE__ */ jsx("main", { children: [
    /* @__PURE__ */ jsx(Head, { title: `Hello ${user}`, meta: [{ name: "description", content: "SSR example" }] }),
    /* @__PURE__ */ jsx("h1", { children: [
      "Hello ",
      user
    ] }),
    /* @__PURE__ */ jsx("button", { id: "inc", onClick: () => count.val++, children: [
      "Clicked ",
      () => count.val,
      " times"
    ] }),
    /* @__PURE__ */ jsx("p", { id: "js", children: () => ready.val ? "JS is on" : "no JS yet" })
  ] });
}

// docs/examples/ssr/entry-server.jsx
function render(url, data) {
  const { html, head, redirect, status } = renderToString(() => /* @__PURE__ */ jsx(App, { data }), { url, data });
  return { html, head, redirect, status, dataScript: serializeSSRData(data) };
}

// tests/guide-ssr-server.jsx
import fs from "node:fs";
fs.writeFileSync("tests/guide-ssr-out.json", JSON.stringify(render("/", { user: "alice" })));
