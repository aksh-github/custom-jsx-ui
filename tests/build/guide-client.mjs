var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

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
function getOwner() {
  return activeOwner;
}
function runWithOwner(owner, fn) {
  const prevOwner = activeOwner;
  const prevEffect = activeEffect;
  activeOwner = owner ?? null;
  activeEffect = null;
  try {
    return fn();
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
function derived(fn) {
  const parentOwner = activeOwner;
  let value2;
  let dirty = true;
  let initialized = false;
  let computing = false;
  const subscribers = /* @__PURE__ */ new Set();
  const node = () => {
    if (!node.disposed && dirty && node.observed()) recompute();
  };
  node.observed = () => {
    for (const sub of subscribers) {
      if (!sub.observed || sub.observed()) return true;
    }
    return false;
  };
  node.deps = /* @__PURE__ */ new Set();
  node.owner = null;
  node.disposed = false;
  node.depth = -1;
  node.onDirty = () => {
    if (dirty) return;
    dirty = true;
    for (const sub of subscribers) {
      if (sub.onDirty) {
        sub.onDirty();
        pendingEffects.add(sub);
      }
    }
  };
  function recompute() {
    if (computing) throw new Error("derived: circular dependency detected");
    computing = true;
    for (const subSet of node.deps) subSet.delete(node);
    node.deps.clear();
    if (node.owner) disposeOwner(node.owner);
    node.owner = createOwner(parentOwner);
    const prevEffect = activeEffect;
    const prevOwner = activeOwner;
    activeEffect = node;
    activeOwner = node.owner;
    try {
      const next = fn();
      dirty = false;
      const changed = !initialized || !Object.is(value2, next);
      value2 = next;
      if (changed && initialized) {
        for (const sub of subscribers) {
          if (sub.onDirty) sub.onDirty();
          pendingEffects.add(sub);
        }
        scheduleFlush();
      }
      initialized = true;
    } finally {
      activeEffect = prevEffect;
      activeOwner = prevOwner;
      computing = false;
    }
  }
  onCleanup(() => {
    node.disposed = true;
    pendingEffects.delete(node);
    for (const subSet of node.deps) subSet.delete(node);
    node.deps.clear();
    if (node.owner) {
      disposeOwner(node.owner);
      node.owner = null;
    }
  });
  return {
    get val() {
      if (dirty && !node.disposed) recompute();
      if (activeEffect && !activeEffect.disposed) {
        subscribers.add(activeEffect);
        activeEffect.deps.add(subscribers);
      }
      return value2;
    }
  };
}
var hk = null;
var HK_ATTR = "data-hk";
var HK_ISLAND = "data-html";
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
function longestIncreasingSubsequence(arr) {
  const tails = [];
  const tailIdx = [];
  const prev = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v < 0) continue;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = lo + hi >> 1;
      if (tails[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = v;
    tailIdx[lo] = i;
    prev[i] = lo > 0 ? tailIdx[lo - 1] : -1;
  }
  const result = /* @__PURE__ */ new Set();
  let k = tails.length ? tailIdx[tails.length - 1] : -1;
  while (k >= 0) {
    result.add(k);
    k = prev[k];
  }
  return result;
}
function list(itemsState, keyFn, renderItem) {
  const fragment = document.createDocumentFragment();
  let start, end;
  let adopting = false;
  if (hk === null) {
    start = document.createComment("list");
    end = document.createComment("/list");
  } else {
    const id = hk.id++;
    if (isHydrating()) {
      start = hk.index.get("[" + id);
      end = hk.index.get("]" + id);
      adopting = !!(start && end);
      if (adopting) {
        claimMarker("[" + id);
        claimMarker("]" + id);
      } else hk.mismatch = true;
    }
    if (!adopting) {
      start = document.createComment("[" + id);
      end = document.createComment("]" + id);
    }
  }
  if (!isHydrating()) fragment.append(start, end);
  const cache = /* @__PURE__ */ new Map();
  let order = [];
  const createEntry = (item, i) => {
    const index = state(i);
    const rid = hk ? hk.id++ : -1;
    const isSingleElement = (r) => r instanceof Node && r.nodeType === 1;
    return createRoot((dispose) => {
      let nodes;
      if (isHydrating()) {
        const result = renderItem(item, () => index.val);
        if (isSingleElement(result)) {
          if (!result.parentNode) hk.mismatch = true;
          nodes = [result];
        } else {
          const rs = hk.index.get("[" + rid);
          const re = hk.index.get("]" + rid);
          if (rs && re) {
            claimMarker("[" + rid);
            claimMarker("]" + rid);
            nodes = [rs, re];
          } else {
            hk.mismatch = true;
            nodes = [];
          }
        }
      } else if (isServer()) {
        const result = renderItem(item, () => index.val);
        nodes = isSingleElement(result) ? [result] : [
          document.createComment("[" + rid),
          ...toNodes(result),
          document.createComment("]" + rid)
        ];
      } else nodes = toNodes(renderItem(item, () => index.val));
      return { item, index, dispose, nodes };
    });
  };
  const removeEntry = (entry) => {
    entry.dispose();
    removeNodes(entry.nodes);
  };
  const clearAll = () => {
    const parent = start.parentNode;
    if (parent && parent === end.parentNode) {
      if (parent.firstChild === start && parent.lastChild === end) {
        parent.textContent = "";
        parent.append(start, end);
      } else {
        const range = document.createRange();
        range.setStartAfter(start);
        range.setEndBefore(end);
        range.deleteContents();
      }
      for (const entry of cache.values()) entry.dispose();
    } else {
      for (const entry of cache.values()) removeEntry(entry);
    }
    cache.clear();
  };
  const reconcile = (items) => {
    const nextKeys = [];
    const nextItems = [];
    const keyIndex = /* @__PURE__ */ new Map();
    for (let i = 0; i < items.length; i++) {
      const key = keyFn(items[i], i);
      if (keyIndex.has(key)) {
        console.warn(`list(): duplicate key "${String(key)}" ignored`);
        continue;
      }
      keyIndex.set(key, nextKeys.length);
      nextKeys.push(key);
      nextItems.push(items[i]);
    }
    const staleKeys = [];
    for (const [key, entry] of cache) {
      const j = keyIndex.get(key);
      if (j === void 0 || nextItems[j] !== entry.item) staleKeys.push(key);
    }
    if (staleKeys.length > 0 && staleKeys.length === cache.size) {
      clearAll();
    } else {
      for (const key of staleKeys) {
        removeEntry(cache.get(key));
        cache.delete(key);
      }
    }
    const prevIndex = new Map(order.map((key, i) => [key, i]));
    const placedKeys = [];
    const sources = [];
    let appendOnly = true;
    let firstNew = -1;
    let lastSource = -1;
    let failed = false;
    let renderError;
    for (let j = 0; j < nextKeys.length; j++) {
      const key = nextKeys[j];
      let entry = cache.get(key);
      if (entry) {
        const source = prevIndex.get(key) ?? -1;
        if (firstNew !== -1 || source < lastSource) appendOnly = false;
        lastSource = source;
        sources.push(source);
        entry.index.val = j;
      } else {
        try {
          entry = createEntry(nextItems[j], j);
        } catch (err) {
          if (!failed) {
            failed = true;
            renderError = err;
          }
          continue;
        }
        cache.set(key, entry);
        sources.push(-1);
        if (firstNew === -1) firstNew = placedKeys.length;
      }
      placedKeys.push(key);
    }
    if (adopting) {
      adopting = false;
      order = placedKeys;
      if (failed) throw renderError;
      return;
    }
    if (!end.parentNode) {
      if (start.parentNode) start.after(end);
      else document.createDocumentFragment().append(start, end);
    }
    const parent = end.parentNode;
    if (appendOnly) {
      if (firstNew !== -1) {
        const batch = document.createDocumentFragment();
        for (let p = firstNew; p < placedKeys.length; p++) {
          batch.append(...collectRange(cache.get(placedKeys[p]).nodes));
        }
        parent.insertBefore(batch, end);
      }
    } else {
      const stable = longestIncreasingSubsequence(sources);
      let ref = end;
      for (let p = placedKeys.length - 1; p >= 0; p--) {
        const entry = cache.get(placedKeys[p]);
        const nodes = collectRange(entry.nodes);
        if (nodes.length === 0) continue;
        if (!stable.has(p)) {
          for (const node of nodes) parent.insertBefore(node, ref);
        }
        ref = nodes[0];
      }
    }
    for (const entry of cache.values()) {
      entry.nodes = bounds(entry.nodes);
    }
    order = placedKeys;
    if (failed) throw renderError;
  };
  effect(() => {
    const raw = itemsState.val;
    untrack(() => reconcile(Array.isArray(raw) ? raw : []));
  });
  onCleanup(() => {
    for (const entry of cache.values()) removeEntry(entry);
    cache.clear();
    order = [];
    start.remove();
    end.remove();
  });
  return fragment;
}
function lazy(loader, options = {}) {
  const {
    fallback = null,
    error = null,
    delay = 0,
    exportName = "default"
  } = options;
  let Component = null;
  let loading = null;
  const load = () => {
    if (Component) return Promise.resolve(Component);
    if (!loading) {
      loading = Promise.resolve().then(loader).then((mod) => {
        const resolved = typeof mod === "function" ? mod : mod?.[exportName];
        if (typeof resolved !== "function") {
          throw new TypeError(
            `lazy(): module has no component export "${exportName}"`
          );
        }
        Component = resolved;
        return resolved;
      }).catch((err) => {
        loading = null;
        reportError(err);
        throw err;
      });
    }
    return loading;
  };
  function LazyComponent(props) {
    if (Component && hk === null) {
      const C = Component;
      return untrack(() => C(props));
    }
    const view = state({ status: delay > 0 ? "waiting" : "loading" });
    let alive = true;
    let timer = null;
    const setPending = (status) => {
      if (view.val.status !== status) view.val = { status };
    };
    const begin = () => {
      clearTimeout(timer);
      if (delay > 0) {
        setPending("waiting");
        timer = setTimeout(() => {
          if (view.val.status === "waiting") setPending("loading");
        }, delay);
      } else {
        setPending("loading");
      }
      load().then(
        (C) => {
          if (!alive) return;
          clearTimeout(timer);
          view.val = { status: "ready", C };
        },
        (err) => {
          if (!alive) return;
          clearTimeout(timer);
          view.val = { status: "error", err };
        }
      );
    };
    const retry = () => {
      if (alive) begin();
    };
    const fragment = document.createDocumentFragment();
    appendChild(fragment, () => {
      const v = view.val;
      return untrack(() => {
        if (v.status === "ready") return v.C(props);
        if (v.status === "error") return error ? error(v.err, retry) : null;
        if (v.status === "waiting") return null;
        return typeof fallback === "function" ? fallback(props) : fallback;
      });
    });
    onCleanup(() => {
      alive = false;
      clearTimeout(timer);
    });
    if (!isServer()) untrack(begin);
    return fragment;
  }
  LazyComponent.preload = () => load().catch(() => null);
  return LazyComponent;
}
function For({ each, by = (item) => item, fallback, children }) {
  const renderItem = Array.isArray(children) ? children.find((c) => typeof c === "function") : children;
  if (typeof renderItem !== "function") {
    throw new TypeError(
      "<For>: children must be a function (item, index) => node"
    );
  }
  let source;
  if (typeof each === "function") {
    source = {
      get val() {
        return each();
      }
    };
  } else if (Array.isArray(each)) {
    source = { val: each };
  } else if (each !== null && typeof each === "object" && "val" in each) {
    source = each;
  } else {
    throw new TypeError(
      "<For>: `each` must be an array, a state, or a getter function, got " + (each === null ? "null" : typeof each)
    );
  }
  const rows = list(source, by, renderItem);
  if (fallback == null) return rows;
  const empty = derived(() => {
    const items = source.val;
    return !Array.isArray(items) || items.length === 0;
  });
  const fragment = document.createDocumentFragment();
  appendChild(fragment, rows);
  appendChild(
    fragment,
    () => empty.val ? typeof fallback === "function" ? untrack(fallback) : fallback : null
  );
  return fragment;
}
var ssrHooks = [];
function onSSRPass(fn) {
  ssrHooks.push(fn);
}
function getSSRContext() {
  return hk?.ctx ?? null;
}
function getSSRData() {
  return hk?.ctx ? hk.ctx.data : globalThis.__SSR_DATA__;
}
function serializeSSRData(data) {
  const json = JSON.stringify(data ?? null).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `<script>window.__SSR_DATA__=${json}</script>`;
}
function ssrPass(container, render, ctx) {
  hk = { mode: "ssr", id: 0, mismatch: false, ctx };
  try {
    for (const hook of ssrHooks) hook(ctx);
    return createRoot((dispose) => {
      appendChild(container, render());
      return dispose;
    });
  } finally {
    hk = null;
  }
}
function collectIndex(root) {
  const index = /* @__PURE__ */ new Map();
  const walker = document.createTreeWalker(root, 1 | 128);
  let n = walker.nextNode();
  while (n) {
    if (n.nodeType === 1) {
      const id = n.getAttribute(HK_ATTR);
      if (id !== null) index.set(id, n);
      if (n.hasAttribute(HK_ISLAND)) {
        n = nextOutside(walker);
        continue;
      }
    } else if (/^[[\]]\d+$/.test(n.data)) index.set(n.data, n);
    n = walker.nextNode();
  }
  return index;
}
function nextOutside(walker) {
  for (; ; ) {
    const next = walker.nextSibling();
    if (next) return next;
    if (!walker.parentNode()) return null;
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
function hydrate(container, render, options) {
  hk = {
    mode: "hydrate",
    id: 0,
    index: collectIndex(container),
    mismatch: false
  };
  const pass = hk;
  let dispose;
  try {
    dispose = createRoot((d) => {
      appendChild(container, render());
      return d;
    }, options);
  } finally {
    hk = null;
  }
  if (!pass.mismatch) return dispose;
  console.warn(
    "hydrate(): the server markup does not match what the app renders; rendering from scratch."
  );
  dispose();
  container.textContent = "";
  return createRoot((d) => {
    appendChild(container, render());
    return d;
  }, options);
}

// src/lib/async-state.js
function reportAsyncError(error) {
  if (typeof globalThis.reportError === "function")
    globalThis.reportError(error);
  else console.error(error);
}
var ABORTED = /* @__PURE__ */ Symbol("aborted");
var makeResult = (status, data, error, done, stale = false) => ({
  status,
  // "pending" | "ready" | "error"
  data,
  error,
  done,
  // false while a stream is still producing values
  stale
  // true while showing the previous request's data (keepPreviousData)
});
var sameResult = (a, b) => a.status === b.status && a.done === b.done && a.stale === b.stale && Object.is(a.data, b.data) && Object.is(a.error, b.error);
function asyncState(loader, { initialValue, keepPreviousData = false, initial } = {}) {
  if (typeof loader !== "function") {
    throw new TypeError("asyncState(): loader must be a function");
  }
  const preset = initial ? "error" in initial ? makeResult("error", initialValue, initial.error, true) : makeResult("ready", initial.data, null, true) : null;
  if (isServer()) {
    const snapshot = preset ?? makeResult("pending", initialValue, null, false);
    return {
      get val() {
        return snapshot;
      },
      refetch() {
      }
    };
  }
  let current = preset ?? makeResult("pending", initialValue, null, false);
  const result = state(current);
  const revision = state(0);
  let revisionCount = 0;
  let generation = 0;
  let disposed = false;
  let firstRun = true;
  let skipLoad = preset !== null;
  let hasData = preset?.status === "ready";
  let lastData = hasData ? preset.data : void 0;
  let cancelActive = () => {
  };
  const commit = (next) => {
    if (next.status === "ready") {
      hasData = true;
      lastData = next.data;
    }
    current = next;
    result.val = next;
  };
  const refetch = () => {
    if (disposed) return;
    generation++;
    cancelActive();
    revision.val = ++revisionCount;
  };
  effect(() => {
    revision.val;
    const requestId = ++generation;
    const controller = new AbortController();
    const carry = keepPreviousData && hasData;
    let iterator;
    let finished = false;
    let cancelled = false;
    let yielded = false;
    let latestData = carry ? lastData : initialValue;
    const isCurrent = () => requestId === generation && !controller.signal.aborted;
    const fail = (error) => {
      if (!isCurrent()) return;
      finished = true;
      commit(makeResult("error", latestData, error, true));
    };
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      controller.abort();
      if (iterator && !finished && typeof iterator.return === "function") {
        try {
          Promise.resolve(iterator.return()).catch(reportAsyncError);
        } catch (error) {
          reportAsyncError(error);
        }
      }
    };
    cancelActive = cancel;
    onCleanup(() => {
      if (requestId === generation) generation++;
      cancel();
      if (cancelActive === cancel) cancelActive = () => {
      };
    });
    if (!firstRun) {
      const next = carry ? makeResult("ready", lastData, null, false, true) : makeResult("pending", initialValue, null, false);
      if (!sameResult(current, next)) commit(next);
    }
    firstRun = false;
    if (skipLoad) {
      skipLoad = false;
      return;
    }
    let source;
    try {
      source = loader(controller.signal);
    } catch (error) {
      fail(error);
      return;
    }
    try {
      if (source != null && typeof source[Symbol.asyncIterator] === "function") {
        iterator = source[Symbol.asyncIterator]();
        void consume();
      } else if (source != null && typeof source.then === "function") {
        Promise.resolve(source).then((data) => {
          if (!isCurrent()) return;
          finished = true;
          latestData = data;
          try {
            commit(makeResult("ready", data, null, true));
          } catch (error) {
            reportAsyncError(error);
          }
        }, fail);
      } else {
        throw new TypeError(
          "asyncState(): loader must return a promise or AsyncIterable"
        );
      }
    } catch (error) {
      fail(error);
    }
    async function consume() {
      const aborted = new Promise(
        (resolve3) => controller.signal.addEventListener("abort", () => resolve3(ABORTED), {
          once: true
        })
      );
      try {
        while (isCurrent()) {
          const item = await Promise.race([iterator.next(), aborted]);
          if (item === ABORTED || !isCurrent()) return;
          if (item.done) {
            finished = true;
            commit(
              makeResult(
                "ready",
                yielded ? latestData : initialValue,
                null,
                true
              )
            );
            return;
          }
          yielded = true;
          latestData = item.value;
          commit(makeResult("ready", latestData, null, false));
        }
      } catch (error) {
        fail(error);
      }
    }
  });
  onCleanup(() => {
    disposed = true;
  });
  return {
    get val() {
      return result.val;
    },
    refetch
  };
}
function AsyncView({
  resource,
  pending = null,
  failed,
  children,
  stable = false,
  delay = 0
}) {
  if (typeof children !== "function") {
    throw new TypeError("AsyncView: children must be a render function");
  }
  const renderFailed = (error, getResult) => typeof failed === "function" ? untrack(() => failed(error, getResult)) : failed ?? String(error?.message ?? error);
  const pendingVisible = state(false);
  let timer = null;
  effect(() => {
    const status = resource.val.status;
    clearTimeout(timer);
    onCleanup(() => clearTimeout(timer));
    if (status !== "pending") {
      pendingVisible.val = false;
      return;
    }
    if (delay <= 0 || isServer() || isHydrating()) {
      pendingVisible.val = true;
      return;
    }
    pendingVisible.val = false;
    timer = setTimeout(() => {
      if (resource.val.status === "pending") pendingVisible.val = true;
    }, delay);
  });
  if (!stable) {
    return () => {
      const result = resource.val;
      if (result.status === "pending") {
        if (!pendingVisible.val) return null;
        return typeof pending === "function" ? untrack(pending) : pending;
      }
      if (result.status === "error") {
        return renderFailed(result.error, result);
      }
      return untrack(() => children(result.data, result));
    };
  }
  const branch = derived(() => {
    const result = resource.val;
    return result.status === "error" ? result : result.status;
  });
  const data = {
    get val() {
      return resource.val.data;
    }
  };
  const current = {
    get val() {
      return resource.val;
    }
  };
  const errorSignal = (error) => ({
    get val() {
      return error;
    }
  });
  return () => {
    const key = branch.val;
    if (key === "pending") {
      if (!pendingVisible.val) return null;
      return typeof pending === "function" ? untrack(pending) : pending;
    }
    if (key === "ready") {
      return untrack(() => children(data, current));
    }
    return renderFailed(errorSignal(key.error), current);
  };
}

// src/lib/router.js
var config = { mode: "history", base: "" };
function normalizeBase(base) {
  if (!base || base === "/") return "";
  return "/" + base.replace(/^\/+|\/+$/g, "");
}
function stripBase(pathname, base) {
  if (!base) return pathname || "/";
  if (pathname === base) return "/";
  if (pathname.startsWith(base + "/")) return pathname.slice(base.length);
  return null;
}
var normalizePath = (path) => path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
function readLocation() {
  if (typeof window === "undefined") {
    return { path: "/", search: "", hash: "", state: null, outside: false };
  }
  const { pathname, search, hash } = window.location;
  if (config.mode === "hash") {
    const url = new URL(hash.slice(1) || "/", "http://router.local");
    return {
      path: normalizePath(url.pathname),
      search: url.search,
      hash: url.hash,
      state: history.state
    };
  }
  const rel = stripBase(pathname, config.base);
  return {
    path: normalizePath(rel ?? pathname),
    search,
    hash,
    state: history.state,
    outside: rel === null
  };
}
var toKey = (loc) => (loc.outside ? "!" : "") + loc.path + loc.search + loc.hash;
var location = state(readLocation());
var routeLevels = state([]);
var routeOwnerLevels = /* @__PURE__ */ new WeakMap();
var NO_PARAMS = Object.freeze({});
var MAX_REDIRECTS = 10;
var redirectChain = 0;
var paramsMemo = { sources: [], value: NO_PARAMS };
var renderingLevel = null;
function getOwnerRouteLevel() {
  for (let owner = getOwner(); owner; owner = owner.parent) {
    const level = routeOwnerLevels.get(owner);
    if (level) return level;
  }
  return null;
}
var readParams = () => {
  const sources = routeLevels.val.map((l) => l.params.val);
  const memo = paramsMemo;
  if (sources.length === memo.sources.length && sources.every((p, i) => p === memo.sources[i])) {
    return memo.value;
  }
  const value2 = sources.length === 0 ? NO_PARAMS : sources.length === 1 ? sources[0] : Object.assign({}, ...sources);
  paramsMemo = { sources, value: value2 };
  return value2;
};
function locationFromUrl(href2) {
  const url = new URL(href2 ?? "/", "http://router.local");
  const rel = stripBase(url.pathname, config.base);
  return {
    path: normalizePath(rel ?? url.pathname),
    search: url.search,
    hash: "",
    state: null,
    outside: rel === null
  };
}
onSSRPass((ctx) => {
  location.val = locationFromUrl(ctx.url);
});
function syncFromBrowser() {
  const next = readLocation();
  const prev = untrack(() => location.val);
  if (toKey(next) !== toKey(prev) || next.state !== prev.state)
    location.val = next;
}
if (typeof window !== "undefined") {
  window.addEventListener("popstate", syncFromBrowser);
  window.addEventListener("hashchange", syncFromBrowser);
}
function configureRouter({ mode, base } = {}) {
  if (mode !== void 0) {
    if (mode !== "history" && mode !== "hash") {
      throw new TypeError(`configureRouter: unknown mode "${mode}"`);
    }
    config.mode = mode;
  }
  if (base !== void 0) config.base = normalizeBase(base);
  syncFromBrowser();
}
function parseQuery(search) {
  const out = {};
  for (const [key, value2] of new URLSearchParams(search)) {
    if (!(key in out)) out[key] = value2;
    else if (Array.isArray(out[key])) out[key].push(value2);
    else out[key] = [out[key], value2];
  }
  return out;
}
function stringifyQuery(query) {
  const params = new URLSearchParams();
  for (const [key, value2] of Object.entries(query ?? {})) {
    const values = Array.isArray(value2) ? value2 : [value2];
    for (const v of values) {
      if (v == null || v === false) continue;
      params.append(key, String(v));
    }
  }
  const s = params.toString();
  return s ? "?" + s : "";
}
function resolve(to) {
  const current = untrack(() => location.val);
  const baseUrl = "http://router.local" + current.path + current.search;
  if (to != null && typeof to === "object") {
    const url2 = new URL(to.path ?? current.path, baseUrl);
    const search = to.query !== void 0 ? stringifyQuery(to.query) : to.path === void 0 ? current.search : url2.search;
    const hash = to.hash !== void 0 ? to.hash && (to.hash.startsWith("#") ? to.hash : "#" + to.hash) : to.path === void 0 ? current.hash : url2.hash;
    return { path: normalizePath(url2.pathname), search, hash };
  }
  const url = new URL(String(to ?? ""), baseUrl);
  return {
    path: normalizePath(url.pathname),
    search: url.search,
    hash: url.hash
  };
}
function toHref(loc) {
  const full = loc.path + loc.search + loc.hash;
  return config.mode === "hash" ? "#" + full : config.base + full;
}
function isLocationRelative(to) {
  if (to != null && typeof to === "object") {
    return to.path === void 0 || !String(to.path).startsWith("/");
  }
  return !String(to ?? "").startsWith("/");
}
function href(to) {
  const kind = classify(to);
  if (kind === "external") return to;
  if (kind === "unsafe") throw unsafeUrlError("href", to);
  if (isLocationRelative(to)) location.val;
  return toHref(resolve(to));
}
function navigate(to, { replace = false, state: navState = null, scroll = true } = {}) {
  const kind = classify(to);
  if (kind === "unsafe") throw unsafeUrlError("navigate", to);
  const ssr = getSSRContext();
  if (ssr) {
    if (kind === "external") ssr.redirect ??= to;
    else {
      const target2 = resolve(to);
      ssr.redirect ??= toHref(target2);
      location.val = { ...target2, state: null };
    }
    return;
  }
  if (kind === "external") {
    if (replace) window.location.replace(to);
    else window.location.assign(to);
    return;
  }
  const target = resolve(to);
  const prev = untrack(() => location.val);
  const next = { ...target, state: navState };
  if (toKey(next) === toKey(prev) && navState === prev.state) return;
  const url = toHref(next);
  if (replace) history.replaceState(navState, "", url);
  else history.pushState(navState, "", url);
  location.val = next;
  if (scroll && typeof window !== "undefined" && next.path !== prev.path) {
    window.scrollTo(0, 0);
  }
}
function setQuery(updates, options = {}) {
  const current = parseQuery(untrack(() => location.val.search));
  const merged = { ...current, ...updates };
  navigate({ query: merged }, { scroll: false, ...options });
}
var back = () => history.back();
var forward = () => history.forward();
var go = (delta) => history.go(delta);
var SCORE = { static: 4, param: 3, optional: 2, wildcard: 1 };
function splitPath(path) {
  return path.split("/").filter(Boolean);
}
function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
function compilePattern(pattern) {
  const segments = splitPath(pattern).map((seg) => {
    if (seg.startsWith("*")) return { type: "wildcard", name: seg.slice(1) };
    if (seg.startsWith(":")) {
      return seg.endsWith("?") ? { type: "optional", name: seg.slice(1, -1) } : { type: "param", name: seg.slice(1) };
    }
    return { type: "static", value: safeDecode(seg) };
  });
  const wildcardAt = segments.findIndex((s) => s.type === "wildcard");
  if (wildcardAt !== -1 && wildcardAt !== segments.length - 1) {
    throw new Error(`Route "${pattern}": wildcard must be the last segment`);
  }
  return { pattern, segments, score: segments.map((s) => SCORE[s.type]) };
}
function matchCompiled(compiled, path) {
  const parts = splitPath(path);
  const segments = compiled.segments;
  const params = {};
  const walk = (si, pi) => {
    if (si === segments.length) return pi === parts.length;
    const seg = segments[si];
    if (seg.type === "wildcard") {
      if (seg.name)
        params[seg.name] = parts.slice(pi).map(safeDecode).join("/");
      return true;
    }
    const part = parts[pi];
    if (seg.type === "optional") {
      if (part !== void 0) {
        params[seg.name] = safeDecode(part);
        if (walk(si + 1, pi + 1)) return true;
        delete params[seg.name];
      }
      return walk(si + 1, pi);
    }
    if (part === void 0) return false;
    if (seg.type === "static") {
      return safeDecode(part) === seg.value && walk(si + 1, pi + 1);
    }
    params[seg.name] = safeDecode(part);
    if (walk(si + 1, pi + 1)) return true;
    delete params[seg.name];
    return false;
  };
  return walk(0, 0) ? params : null;
}
function matchPath(pattern, path) {
  return matchCompiled(
    compilePattern(pattern),
    path ?? untrack(() => location.val.path)
  );
}
var END = SCORE.static + 1;
function compareScores(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const d = (a[i] ?? END) - (b[i] ?? END);
    if (d !== 0) return d;
  }
  return 0;
}
function normalizeRoutes(routes2) {
  const list2 = Array.isArray(routes2) ? routes2 : Object.entries(routes2).map(
    ([path, value2]) => typeof value2 === "function" ? { path, component: value2 } : { path, ...value2 }
  );
  return list2.map((route, order) => ({ route, order, ...compilePattern(route.path) })).sort((a, b) => compareScores(b.score, a.score) || a.order - b.order);
}
function redirectTarget(to, prefix, keep) {
  const current = untrack(() => location.val);
  if (typeof to === "string") {
    if (isExternal(to)) return to;
    const full = to.startsWith("/") ? prefix + to : to;
    if (!keep) return full;
    const url = new URL(full, "http://router.local" + current.path);
    return url.pathname + (url.search || current.search) + (url.hash || current.hash);
  }
  if (to != null && typeof to === "object") {
    const path = typeof to.path === "string" && to.path.startsWith("/") ? prefix + to.path : to.path;
    if (!keep) return { ...to, path };
    return {
      ...to,
      path,
      query: to.query !== void 0 ? to.query : parseQuery(current.search),
      hash: to.hash !== void 0 ? to.hash : current.hash
    };
  }
  return to;
}
var dataKey = (route, loc) => `${route.path} ${loc.path}${loc.search}`;
function takeSentData(key) {
  const store = getSSRData()?.routes;
  const hit = store?.[key];
  if (hit !== void 0 && !isServer()) {
    queueMicrotask(() => {
      delete store[key];
    });
  }
  if (hit === void 0) return void 0;
  if ("error" in hit) {
    const { message, status } = hit.error;
    return { error: Object.assign(new Error(message), { status }) };
  }
  if (hit.partial && !isHydrating()) return void 0;
  return { data: hit.data };
}
function sentEntry(data, dehydrate) {
  const entry = { data };
  if (typeof dehydrate === "function") {
    Object.defineProperty(entry, "toJSON", {
      value: () => ({ data: dehydrate(data), partial: true })
    });
  }
  return entry;
}
function createRouteData(route, params) {
  const loc = untrack(() => location.val);
  const initial = takeSentData(dataKey(route, loc));
  const ssr = getSSRContext();
  if (ssr && initial?.error?.status && ssr.status === 200) {
    ssr.status = initial.error.status;
  }
  const resource = asyncState(
    (signal) => {
      const search = untrack(() => location.val.search);
      return route.load({ params, signal, search, query: parseQuery(search) });
    },
    { initial, keepPreviousData: route.keepPreviousData === true }
  );
  if (!isServer()) {
    const search = derived(() => location.val.search);
    let first = true;
    effect(() => {
      search.val;
      if (first) first = false;
      else resource.refetch();
    });
  }
  return resource;
}
async function loadRouteData(routes2, url, { base = "", timeout = 5e3, onError = console.error } = {}) {
  const out = { routes: {} };
  const loc = locationFromUrl(url);
  const rel = loc.outside ? null : stripBase(loc.path, normalizeBase(base));
  if (rel === null) return out;
  for (const entry of normalizeRoutes(routes2)) {
    const params = matchCompiled(entry, rel);
    if (!params) continue;
    const route = entry.route;
    if (typeof route.load !== "function" || route.redirect != null) return out;
    const key = dataKey(route, loc);
    try {
      const data = await route.load({
        params,
        search: loc.search,
        query: parseQuery(loc.search),
        signal: AbortSignal.timeout(timeout)
      });
      out.routes[key] = sentEntry(data, route.dehydrate);
    } catch (err) {
      const status = err?.status;
      if (Number.isInteger(status) && status >= 400 && status < 500) {
        out.routes[key] = { error: { message: String(err.message ?? err), status } };
      } else {
        onError(err);
      }
    }
    return out;
  }
  return out;
}
function Routes({ routes: routes2, fallback = null, base = "" }) {
  const compiled = normalizeRoutes(routes2);
  const prefix = normalizeBase(base);
  const levels = untrack(() => routeLevels.val);
  const parent = prefix ? renderingLevel ?? getOwnerRouteLevel() ?? levels[levels.length - 1] ?? null : null;
  const outerParams = parent ? untrack(() => parent.params.val) : NO_PARAMS;
  const level = { params: state(outerParams), parent };
  routeLevels.val = [...levels, level];
  onCleanup(() => {
    routeLevels.val = untrack(() => routeLevels.val).filter((l) => l !== level);
  });
  const current = state(null);
  let lastKey;
  effect(() => {
    const loc = location.val;
    const rel = loc.outside ? null : stripBase(loc.path, prefix);
    let found = null;
    if (rel !== null) {
      for (const entry of compiled) {
        const params = matchCompiled(entry, rel);
        if (params) {
          found = { route: entry.route, params: { ...outerParams, ...params } };
          break;
        }
      }
    }
    untrack(() => {
      if (found?.route.redirect != null) {
        const target = found.route.redirect;
        const to = typeof target === "function" ? target(found.params) : target;
        const dest = redirectTarget(
          to,
          prefix,
          found.route.keepQuery !== false
        );
        if (redirectChain < MAX_REDIRECTS) {
          redirectChain++;
          const before = location.val;
          navigate(dest, { replace: true });
          if (location.val !== before || isExternal(dest)) return;
          console.error(
            new Error(
              `<Routes>: redirect from "${loc.path}" leads to the same URL; showing the fallback.`
            )
          );
        } else {
          console.error(
            new Error(
              `<Routes>: more than ${MAX_REDIRECTS} redirects in a row, last at "${loc.path}". Check for a redirect loop; showing the fallback.`
            )
          );
        }
        found = null;
      }
      redirectChain = 0;
      const key = found ? compiled.findIndex((e) => e.route === found.route) + JSON.stringify(found.params) : "";
      if (key === lastKey) return;
      lastKey = key;
      level.params.val = found ? found.params : outerParams;
      current.val = found;
    });
  });
  const fragment = document.createDocumentFragment();
  appendChild(fragment, () => {
    const match = current.val;
    return untrack(() => {
      if (match?.route.component) {
        const prev = renderingLevel;
        const owner = getOwner();
        if (owner) routeOwnerLevels.set(owner, level);
        renderingLevel = level;
        try {
          const props = { params: match.params };
          if (match.route.load) props.data = createRouteData(match.route, match.params);
          return match.route.component(props);
        } finally {
          renderingLevel = prev;
        }
      }
      if (match) return null;
      const ssr = getSSRContext();
      if (ssr && ssr.status === 200) ssr.status = 404;
      return typeof fallback === "function" ? fallback() : fallback;
    });
  });
  return fragment;
}
var SAFE_SCHEMES = /* @__PURE__ */ new Set(["http:", "https:", "mailto:", "tel:", "sms:"]);
function classify(to) {
  if (typeof to !== "string") return "internal";
  if (normalizeUrl(to).startsWith("//")) return "external";
  const scheme = urlScheme(to);
  if (!scheme) return "internal";
  if (isScriptUrl(to)) return "unsafe";
  return SAFE_SCHEMES.has(scheme) ? "external" : "unsafe";
}
var isExternal = (to) => classify(to) !== "internal";
var unsafeUrlError = (fn, to) => new TypeError(
  `${fn}: blocked unsafe URL ${JSON.stringify(to)} (allowed: relative paths, http(s), mailto, tel, sms).`
);
var warnedUnsafe = /* @__PURE__ */ new Set();
function warnUnsafe(to) {
  if (warnedUnsafe.has(to)) return;
  warnedUnsafe.add(to);
  console.warn(
    `Link: blocked unsafe URL ${JSON.stringify(to)} (allowed: relative paths, http(s), mailto, tel, sms).`
  );
}
function isActive(to, { exact = false } = {}) {
  if (classify(to) !== "internal") return false;
  const target = resolve(to).path.replace(/\/+$/, "") || "/";
  const loc = location.val;
  if (loc.outside) return false;
  const path = loc.path.replace(/\/+$/, "") || "/";
  if (exact || target === "/") return path === target;
  return path === target || path.startsWith(target + "/");
}
function Link(props) {
  const {
    href: to,
    replace = false,
    state: navState,
    scroll,
    activeClass,
    exact = false,
    className,
    class: classProp,
    children,
    onClick,
    ref,
    ...rest
  } = props;
  const getTo = typeof to === "function" ? to : () => to;
  const userClass = className ?? classProp;
  const readClass = () => typeof userClass === "function" ? userClass() : userClass;
  const attrs = {
    ...rest,
    href: () => {
      const t = getTo();
      const kind = classify(t);
      if (kind === "unsafe") {
        warnUnsafe(t);
        return null;
      }
      return kind === "external" ? t : href(t);
    },
    onClick: (event) => {
      onClick?.(event);
      const t = getTo();
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || isExternal(t) || rest.target && rest.target !== "_self" || rest.download != null) {
        return;
      }
      event.preventDefault();
      navigate(t, { replace, state: navState, scroll });
    }
  };
  if (activeClass) {
    attrs.className = () => {
      const t = getTo();
      const active2 = !isExternal(t) && isActive(t, { exact });
      return [readClass(), active2 && activeClass].filter(Boolean).join(" ") || null;
    };
    attrs["aria-current"] = () => {
      const t = getTo();
      return !isExternal(t) && isActive(t, { exact }) ? "page" : null;
    };
  } else if (userClass != null) {
    attrs.className = userClass;
  }
  return el("a", { ...attrs, ref, children });
}
var queryMemo = { search: null, value: null };
function freezeQuery(query) {
  for (const value2 of Object.values(query)) {
    if (Array.isArray(value2)) Object.freeze(value2);
  }
  return Object.freeze(query);
}
var router = {
  get path() {
    return location.val.path;
  },
  get query() {
    const search = location.val.search;
    if (queryMemo.search !== search) {
      queryMemo = { search, value: freezeQuery(parseQuery(search)) };
    }
    return queryMemo.value;
  },
  get hash() {
    return location.val.hash;
  },
  get state() {
    return location.val.state;
  },
  // Params of the innermost matched <Routes>
  get params() {
    return readParams();
  },
  get mode() {
    return config.mode;
  },
  navigate,
  setQuery,
  back,
  forward,
  go,
  href,
  isActive,
  matchPath
};

// docs/examples/counter.jsx
var counter_exports = {};
__export(counter_exports, {
  App: () => App
});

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

// docs/examples/counter.jsx
function App() {
  const count = state(0);
  const doubled = derived(() => count.val * 2);
  return /* @__PURE__ */ jsx("div", { children: [
    /* @__PURE__ */ jsx("p", { id: "label", children: [
      "Count: ",
      () => count.val,
      " (doubled: ",
      () => doubled.val,
      ")"
    ] }),
    /* @__PURE__ */ jsx("button", { id: "dec", disabled: () => count.val <= 0, onClick: () => count.val--, children: "-" }),
    /* @__PURE__ */ jsx("button", { id: "inc", onClick: () => count.val++, children: "+" }),
    /* @__PURE__ */ jsx("p", { id: "size", class: () => count.val > 2 ? "big" : "small", children: () => count.val > 2 ? "big" : "small" })
  ] });
}

// docs/examples/todo.jsx
var todo_exports = {};
__export(todo_exports, {
  App: () => App2
});
function App2() {
  const todos = state([]);
  const text = state("");
  const filter = state("all");
  let nextId = 1;
  const visible = derived(
    () => todos.val.filter((t) => filter.val === "all" || filter.val === "done" === t.done)
  );
  const openCount = derived(() => todos.val.filter((t) => !t.done).length);
  const add = (e) => {
    e.preventDefault();
    const title = text.val.trim();
    if (!title) return;
    todos.val = [...todos.val, { id: nextId++, title, done: false }];
    text.val = "";
  };
  const toggle = (id) => todos.val = todos.val.map((t) => t.id === id ? { ...t, done: !t.done } : t);
  const remove = (id) => todos.val = todos.val.filter((t) => t.id !== id);
  return /* @__PURE__ */ jsx("main", { children: [
    /* @__PURE__ */ jsx("form", { id: "add", onSubmit: add, children: [
      /* @__PURE__ */ jsx(
        "input",
        {
          id: "new",
          value: () => text.val,
          onInput: (e) => text.val = e.target.value,
          placeholder: "What needs doing?"
        }
      ),
      /* @__PURE__ */ jsx("button", { type: "submit", children: "Add" })
    ] }),
    /* @__PURE__ */ jsx("p", { id: "count", children: () => `${openCount.val} open` }),
    /* @__PURE__ */ jsx("ul", { id: "list", children: /* @__PURE__ */ jsx(For, { each: visible, by: (t) => t.id, fallback: () => /* @__PURE__ */ jsx("li", { class: "empty", children: "Nothing here" }), children: (t) => /* @__PURE__ */ jsx("li", { class: t.done ? "done" : "", children: [
      /* @__PURE__ */ jsx("input", { type: "checkbox", checked: t.done, onChange: () => toggle(t.id) }),
      /* @__PURE__ */ jsx("span", { children: t.title }),
      /* @__PURE__ */ jsx("button", { class: "remove", onClick: () => remove(t.id), children: "x" })
    ] }) }) }),
    /* @__PURE__ */ jsx("nav", { children: ["all", "open", "done"].map((f) => /* @__PURE__ */ jsx("button", { class: () => filter.val === f ? "on" : "", onClick: () => filter.val = f, children: f })) })
  ] });
}

// docs/examples/form.jsx
var form_exports = {};
__export(form_exports, {
  App: () => App3
});
function App3() {
  const name = state("");
  const plan = state("free");
  const agree = state(false);
  const submitted = state(null);
  const errors = derived(() => {
    const e = {};
    if (name.val.trim().length < 2) e.name = "Name needs at least 2 characters";
    if (!agree.val) e.agree = "You must accept the terms";
    return e;
  });
  const valid = derived(() => Object.keys(errors.val).length === 0);
  const submit = (e) => {
    e.preventDefault();
    if (valid.val) submitted.val = { name: name.val.trim(), plan: plan.val };
  };
  return /* @__PURE__ */ jsx("form", { id: "signup", onSubmit: submit, children: [
    /* @__PURE__ */ jsx("label", { htmlFor: "name", children: "Name" }),
    /* @__PURE__ */ jsx("input", { id: "name", value: () => name.val, onInput: (e) => name.val = e.target.value }),
    /* @__PURE__ */ jsx("small", { class: "err", id: "name-error", children: () => errors.val.name ?? "" }),
    /* @__PURE__ */ jsx("select", { id: "plan", value: () => plan.val, onChange: (e) => plan.val = e.target.value, children: [
      /* @__PURE__ */ jsx("option", { value: "free", children: "Free" }),
      /* @__PURE__ */ jsx("option", { value: "pro", children: "Pro" })
    ] }),
    /* @__PURE__ */ jsx("label", { children: [
      /* @__PURE__ */ jsx(
        "input",
        {
          id: "agree",
          type: "checkbox",
          checked: () => agree.val,
          onChange: (e) => agree.val = e.target.checked
        }
      ),
      " ",
      "I agree"
    ] }),
    /* @__PURE__ */ jsx("small", { class: "err", id: "agree-error", children: () => errors.val.agree ?? "" }),
    /* @__PURE__ */ jsx("button", { type: "submit", disabled: () => !valid.val, children: "Sign up" }),
    () => submitted.val && /* @__PURE__ */ jsx("p", { id: "done", children: [
      "Welcome ",
      submitted.val.name,
      " (",
      submitted.val.plan,
      ")"
    ] })
  ] });
}

// docs/examples/lifecycle.jsx
var lifecycle_exports = {};
__export(lifecycle_exports, {
  App: () => App4
});
function Ticker() {
  const ticks = state(0);
  const input = { current: null };
  onMount(() => {
    input.current.focus();
    const id = setInterval(() => ticks.val++, 1e3);
    const disposeTitle = effect(() => {
      document.title = `ticks: ${ticks.val}`;
    });
    return () => {
      clearInterval(id);
      disposeTitle();
    };
  });
  return /* @__PURE__ */ jsx("div", { id: "ticker", children: [
    /* @__PURE__ */ jsx("input", { ref: input, placeholder: "focused on mount" }),
    /* @__PURE__ */ jsx("span", { id: "ticks", children: () => ticks.val })
  ] });
}
function App4() {
  const show = state(true);
  return /* @__PURE__ */ jsx("div", { children: [
    /* @__PURE__ */ jsx("button", { id: "toggle", onClick: () => show.val = !show.val, children: "toggle" }),
    () => show.val && /* @__PURE__ */ jsx(Ticker, {})
  ] });
}

// docs/examples/fetch.jsx
var fetch_exports = {};
__export(fetch_exports, {
  App: () => App5
});
function App5() {
  const userId = state(1);
  const user = asyncState(
    async (signal) => {
      const id = userId.val;
      const res = await fetch(`/api/users/${id}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    { keepPreviousData: true }
    // show the old data (result.stale) while the next loads
  );
  return /* @__PURE__ */ jsx("section", { children: [
    /* @__PURE__ */ jsx("button", { id: "next", onClick: () => userId.val++, children: "Next user" }),
    /* @__PURE__ */ jsx("button", { id: "reload", onClick: () => user.refetch(), children: "Reload" }),
    /* @__PURE__ */ jsx(
      AsyncView,
      {
        resource: user,
        pending: () => /* @__PURE__ */ jsx("p", { id: "pending", children: "Loading\u2026" }),
        failed: (err) => /* @__PURE__ */ jsx("p", { id: "failed", children: [
          "Failed: ",
          err.message
        ] }),
        children: (data, result) => /* @__PURE__ */ jsx("p", { id: "user", class: result.stale ? "stale" : "", children: data.name })
      }
    )
  ] });
}

// docs/examples/router-app.jsx
var router_app_exports = {};
__export(router_app_exports, {
  App: () => App6,
  routes: () => routes
});
var users = { 1: { name: "Ada" }, 2: { name: "Grace" } };
function Home() {
  return /* @__PURE__ */ jsx("h1", { id: "home", children: "Home" });
}
function User({ params, data }) {
  return /* @__PURE__ */ jsx(AsyncView, { resource: data, failed: (e) => /* @__PURE__ */ jsx("p", { id: "user-error", children: e.message }), children: (user) => /* @__PURE__ */ jsx("h1", { id: "user", children: [
    user.name,
    " (#",
    params.id,
    ")"
  ] }) });
}
function Search() {
  return /* @__PURE__ */ jsx("div", { children: [
    /* @__PURE__ */ jsx(
      "input",
      {
        id: "q",
        value: () => router.query.q ?? "",
        onInput: (e) => setQuery({ q: e.target.value || null }, { replace: true })
      }
    ),
    /* @__PURE__ */ jsx("p", { id: "results", children: () => `Searching for: ${router.query.q ?? "nothing"}` })
  ] });
}
var routes = {
  "/": Home,
  "/users/:id": {
    component: User,
    load: async ({ params }) => {
      const user = users[params.id];
      if (!user) throw Object.assign(new Error("No such user"), { status: 404 });
      return user;
    }
  },
  "/search": Search,
  "/old-home": { redirect: "/" }
};
function App6() {
  return /* @__PURE__ */ jsx("div", { children: [
    /* @__PURE__ */ jsx("nav", { children: [
      /* @__PURE__ */ jsx(Link, { href: "/", exact: true, activeClass: "active", children: "Home" }),
      " ",
      /* @__PURE__ */ jsx(Link, { href: "/users/1", activeClass: "active", children: "Ada" }),
      " ",
      /* @__PURE__ */ jsx(Link, { href: "/users/2", activeClass: "active", children: "Grace" }),
      " ",
      /* @__PURE__ */ jsx(Link, { href: "/search", activeClass: "active", children: "Search" })
    ] }),
    /* @__PURE__ */ jsx("main", { children: /* @__PURE__ */ jsx(Routes, { routes, fallback: () => /* @__PURE__ */ jsx("p", { id: "nf", children: "Not found" }) }) }),
    /* @__PURE__ */ jsx("button", { id: "go", onClick: () => navigate("/users/2"), children: "Go to Grace" })
  ] });
}

// docs/examples/nested-routes.jsx
var nested_routes_exports = {};
__export(nested_routes_exports, {
  App: () => App7,
  mounts: () => mounts
});
var docsMounts = 0;
var mounts = () => docsMounts;
function Docs() {
  docsMounts++;
  return /* @__PURE__ */ jsx("section", { id: "docs", children: [
    /* @__PURE__ */ jsx("nav", { children: [
      /* @__PURE__ */ jsx(Link, { href: "/docs", exact: true, children: "Intro" }),
      " ",
      /* @__PURE__ */ jsx(Link, { href: "/docs/install", children: "Install" })
    ] }),
    /* @__PURE__ */ jsx(
      Routes,
      {
        base: "/docs",
        routes: {
          "/": () => /* @__PURE__ */ jsx("h2", { id: "intro", children: "Intro" }),
          "/:page": ({ params }) => /* @__PURE__ */ jsx("h2", { id: "page", children: [
            "Page ",
            params.page
          ] }),
          "/new": () => /* @__PURE__ */ jsx("h2", { id: "new-page", children: "What is new" })
          // declared after /:page, still wins for /docs/new
        }
      }
    )
  ] });
}
function App7() {
  return /* @__PURE__ */ jsx(
    Routes,
    {
      routes: { "/": () => /* @__PURE__ */ jsx("h1", { id: "home", children: "Home" }), "/docs/*": Docs },
      fallback: () => /* @__PURE__ */ jsx("p", { id: "nf", children: "Not found" })
    }
  );
}

// docs/examples/context.jsx
var context_exports = {};
__export(context_exports, {
  App: () => App8
});

// src/lib/context.js
var scopes = /* @__PURE__ */ new WeakMap();
function createContext(...args) {
  const context = {
    hasDefault: args.length > 0,
    defaultValue: args[0],
    displayName: void 0
    // optional, shown in error messages: Theme.displayName = "Theme"
  };
  context.Provider = ({ value: value2, children }) => provide(context, value2, children);
  return context;
}
function provide(context, value2, render) {
  if (typeof render !== "function") {
    throw new TypeError(
      `${context.displayName ?? "Context"}.Provider: the child must be a function, so it is created inside the provider: <Ctx.Provider value={v}>{() => <Child />}</Ctx.Provider>`
    );
  }
  const outer = getOwner();
  return createRoot((dispose) => {
    if (outer) runWithOwner(outer, () => onCleanup(dispose));
    scopes.set(getOwner(), { context, value: value2 });
    return render();
  });
}
function useContext(context) {
  const start = getOwner();
  for (let owner = start; owner; owner = owner.parent) {
    const scope = scopes.get(owner);
    if (scope && scope.context === context) return scope.value;
  }
  if (context.hasDefault) return context.defaultValue;
  const name = context.displayName ?? "context";
  throw new Error(
    `useContext(${name}): no Provider above this component and no default value.` + (start ? "" : " It was called outside a render: read the context while the component renders, not in an event handler or after an await.")
  );
}

// docs/examples/context.jsx
var Theme = createContext();
Theme.displayName = "Theme";
function ThemeProvider({ children }) {
  const mode = state("light");
  const theme = { mode, toggle: () => mode.val = mode.val === "light" ? "dark" : "light" };
  return /* @__PURE__ */ jsx(Theme.Provider, { value: theme, children });
}
function ToggleButton() {
  const theme = useContext(Theme);
  return /* @__PURE__ */ jsx("button", { id: "toggle", onClick: theme.toggle, children: () => `Mode: ${theme.mode.val}` });
}
function Page() {
  const theme = useContext(Theme);
  return /* @__PURE__ */ jsx("div", { id: "page", class: () => `page ${theme.mode.val}`, children: /* @__PURE__ */ jsx(ToggleButton, {}) });
}
function App8() {
  return /* @__PURE__ */ jsx(ThemeProvider, { children: () => /* @__PURE__ */ jsx(Page, {}) });
}

// docs/examples/head.jsx
var head_exports = {};
__export(head_exports, {
  App: () => App9
});

// src/lib/head.js
var ATTR_NAME = /^[a-z_:][-a-z0-9_:.]*$/;
var value = (v) => typeof v === "function" ? v() : v;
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
function resolve2(props) {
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
    Object.assign(entry, resolve2(props));
    if (!ssr) queue();
  });
  return null;
}

// docs/examples/head.jsx
function App9() {
  const page = state("home");
  return /* @__PURE__ */ jsx("div", { children: [
    /* @__PURE__ */ jsx(
      Head,
      {
        titleTemplate: "%s \xB7 My site",
        title: "Site",
        meta: [{ name: "description", content: "Default description" }]
      }
    ),
    /* @__PURE__ */ jsx("button", { id: "toggle", onClick: () => page.val = page.val === "home" ? "post" : "home", children: "toggle" }),
    () => page.val === "post" && /* @__PURE__ */ jsx(
      Head,
      {
        title: "A post",
        meta: [{ name: "description", content: "About the post" }],
        link: [{ rel: "canonical", href: "https://example.com/post" }]
      }
    )
  ] });
}
export {
  For,
  Link,
  Routes,
  SVG_NS,
  appendChild,
  back,
  configureRouter,
  context_exports as context,
  counter_exports as counter,
  createRoot,
  derived,
  effect,
  el,
  fetch_exports as fetchEx,
  flushSync,
  form_exports as form,
  forward,
  getOwner,
  getSSRContext,
  getSSRData,
  go,
  head_exports as head,
  href,
  hydrate,
  isActive,
  isHydrating,
  isServer,
  lazy,
  lifecycle_exports as lifecycle,
  list,
  loadRouteData,
  matchPath,
  navigate,
  nested_routes_exports as nested,
  onCleanup,
  onMount,
  onSSRPass,
  parseQuery,
  router,
  router_app_exports as routerApp,
  runWithOwner,
  serializeSSRData,
  setQuery,
  ssrPass,
  state,
  stringifyQuery,
  todo_exports as todo,
  untrack
};
