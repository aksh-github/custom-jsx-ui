// ==========================================
// 1. AUTO-BATCHED REACTIVITY & OWNERSHIP ENGINE
// ==========================================
let activeEffect = null;
let activeOwner = null;
let isFlushScheduled = false;
let isFlushing = false;
const pendingEffects = new Set();
const MAX_FLUSH_ITERATIONS = 100;

function reportError(err) {
  if (typeof globalThis.reportError === "function") globalThis.reportError(err);
  else console.error(err);
}

function createOwner(parent) {
  return {
    cleanups: [],
    disposed: false,
    depth: parent ? parent.depth + 1 : 0,
  };
}

function disposeOwner(owner) {
  if (owner.disposed) return;
  owner.disposed = true;
  const prevEffect = activeEffect;
  activeEffect = null;
  try {
    // Reverse order: things created last (children) are torn down first
    for (let i = owner.cleanups.length - 1; i >= 0; i--) {
      try {
        owner.cleanups[i]();
      } catch (err) {
        reportError(err);
      }
    }
  } finally {
    owner.cleanups.length = 0;
    activeEffect = prevEffect;
  }
}

function scheduleFlush() {
  if (isFlushScheduled || isFlushing) return;
  isFlushScheduled = true;
  queueMicrotask(flushSync);
}

// Call flushSync() if you need the DOM updated immediately (e.g., to measure scrollHeight).
// Calling it from inside an effect is a no-op; the running flush picks up the changes.
export function flushSync() {
  isFlushScheduled = false;
  if (isFlushing) return;
  isFlushing = true;
  let iterations = 0;
  try {
    while (pendingEffects.size > 0) {
      if (++iterations > MAX_FLUSH_ITERATIONS) {
        pendingEffects.clear();
        reportError(
          new Error(
            "flushSync: possible infinite update loop (an effect keeps writing state it depends on)",
          ),
        );
        break;
      }
      // Parents before children, so a parent re-render can dispose stale children first
      const batch = [...pendingEffects].sort((a, b) => a.depth - b.depth);
      for (const runner of batch) {
        if (!pendingEffects.delete(runner) || runner.disposed) continue;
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

export function untrack(fn) {
  const prevEffect = activeEffect;
  activeEffect = null;
  try {
    return fn();
  } finally {
    activeEffect = prevEffect;
  }
}

// Detached scope: it is NOT disposed with its parent; call the provided dispose() yourself.
export function createRoot(fn) {
  const owner = createOwner(activeOwner);
  const dispose = () => disposeOwner(owner);
  const prevOwner = activeOwner;
  const prevEffect = activeEffect;
  activeOwner = owner;
  activeEffect = null;
  try {
    return fn(dispose);
  } catch (err) {
    dispose();
    throw err;
  } finally {
    activeOwner = prevOwner;
    activeEffect = prevEffect;
  }
}

let warnedNoOwner = false;
export function onCleanup(fn) {
  if (!activeOwner) {
    if (!warnedNoOwner) {
      warnedNoOwner = true;
      console.warn(
        "onCleanup/effect called outside createRoot(): this cleanup will never run.",
      );
    }
    return;
  }
  if (activeOwner.disposed) {
    fn();
    return;
  }
  activeOwner.cleanups.push(fn);
}

function cleanupEffect(runner) {
  for (const subSet of runner.deps) subSet.delete(runner);
  runner.deps.clear();
  if (runner.owner) {
    disposeOwner(runner.owner);
    runner.owner = null;
  }
}

export function effect(fn) {
  const parentOwner = activeOwner;

  const run = () => {
    if (run.disposed) return;
    cleanupEffect(run);
    // Each run gets its own owner so nested effects/cleanups are disposed on re-run
    run.owner = createOwner(parentOwner);
    const prevEffect = activeEffect;
    const prevOwner = activeOwner;
    activeEffect = run;
    activeOwner = run.owner;
    try {
      fn();
    } finally {
      activeEffect = prevEffect;
      activeOwner = prevOwner;
    }
  };

  run.deps = new Set();
  run.owner = null;
  run.disposed = false;
  run.depth = parentOwner ? parentOwner.depth + 1 : 0;

  const dispose = () => {
    if (run.disposed) return;
    run.disposed = true;
    pendingEffects.delete(run);
    cleanupEffect(run);
  };

  onCleanup(dispose);
  run();
  return dispose;
}

export function state(initialValue) {
  let value = initialValue;
  const subscribers = new Set();

  return {
    get val() {
      if (activeEffect && !activeEffect.disposed) {
        subscribers.add(activeEffect);
        activeEffect.deps.add(subscribers);
      }
      return value;
    },
    set val(newValue) {
      if (Object.is(value, newValue)) return;
      value = newValue;

      if (subscribers.size > 0) {
        for (const runner of subscribers) {
          if (runner.onDirty) runner.onDirty();
          pendingEffects.add(runner);
        }
        scheduleFlush();
      }
    },
  };
}

// Lazy, cached computed value. Recomputes when read after a dependency changed,
// and only notifies its own subscribers when the result actually differs.
export function derived(fn) {
  let value;
  let dirty = true;
  let initialized = false;
  let computing = false;
  const subscribers = new Set();

  const node = () => {
    if (!node.disposed && dirty) recompute();
  };
  node.deps = new Set();
  node.owner = null;
  node.disposed = false;
  node.depth = -1; // run before ordinary effects in a flush
  node.onDirty = () => {
    if (dirty) return;
    dirty = true;
    // Chained deriveds must not serve stale values when read before the flush
    // Effects are only queued once the value is known to have changed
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
    const prevEffect = activeEffect;
    activeEffect = node;
    try {
      const next = fn();
      dirty = false;
      const changed = !initialized || !Object.is(value, next);
      value = next;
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
      computing = false;
    }
  }

  onCleanup(() => {
    node.disposed = true;
    pendingEffects.delete(node);
    for (const subSet of node.deps) subSet.delete(node);
    node.deps.clear();
  });

  return {
    get val() {
      if (dirty && !node.disposed) recompute();
      if (activeEffect && !activeEffect.disposed) {
        subscribers.add(activeEffect);
        activeEffect.deps.add(subscribers);
      }
      return value;
    },
  };
}

// ==========================================
// 2. DOM BUILDER & DYNAMIC SWAPPING
// ==========================================
function toNodes(value) {
  if (value == null || value === false || value === true) return [];
  if (Array.isArray(value)) return value.flatMap(toNodes);
  if (value instanceof DocumentFragment) return [...value.childNodes];
  if (value instanceof Node) return [value];
  return [document.createTextNode(String(value))];
}

// Expands [first, ..., last] to every sibling in between, so content inserted later
// inside the range (e.g. rows of a nested list()) is moved/removed together.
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

function removeNodes(nodes) {
  for (const node of collectRange(nodes)) node.remove();
  for (const node of nodes) node.remove();
}

function mountReactiveChild(parent, fn) {
  // Comment node acts as an invisible anchor in the DOM
  const anchor = document.createComment("");
  parent.append(anchor);

  let currentNodes = [];
  // Text node we created for a primitive result; never reuse user-supplied nodes
  let ownText = null;

  // effect() disposes everything created by the previous run before re-running
  effect(() => {
    const value = fn();
    const type = typeof value;
    const isText = type === "string" || type === "number" || type === "bigint";
    // Text nodes carry no bindings, so updating in place is safe and avoids DOM churn
    if (isText && ownText) {
      const text = String(value);
      if (ownText.data !== text) ownText.data = text;
      return;
    }
    const nextNodes = toNodes(value);
    if (anchor.parentNode) {
      for (const node of nextNodes)
        warnIfWrongNamespace(anchor.parentNode, node);
    }
    removeNodes(currentNodes);
    anchor.after(...nextNodes);
    currentNodes = nextNodes;
    ownText = isText ? nextNodes[0] : null;
  });

  onCleanup(() => {
    removeNodes(currentNodes);
    currentNodes = [];
    ownText = null;
    anchor.remove();
  });
}

const EVENT_ALIASES = { doubleclick: "dblclick" };
const PROPERTY_KEYS = new Set([
  "value",
  "checked",
  "selected",
  "indeterminate",
  "muted",
  "defaultValue",
  "defaultChecked",
]);

function isEventKey(element, key) {
  if (!/^on[a-z]/i.test(key)) return false;
  // onclick, oninput... (native handler exists) or camelCase onMyEvent / onDoubleClick
  return key.toLowerCase() in element || /^on[A-Z]/.test(key);
}

// Appends a child (node, text, array, or reactive function) to an element or fragment.
export function appendChild(parent, child) {
  if (child == null || child === false || child === true) return;
  if (typeof child === "function") {
    mountReactiveChild(parent, child);
  } else if (Array.isArray(child)) {
    for (const c of child) appendChild(parent, c);
  } else if (child instanceof Node) {
    warnIfWrongNamespace(parent, child);
    parent.append(child);
  } else {
    parent.append(document.createTextNode(String(child)));
  }
}

// ---------- SVG / namespace support ----------
export const SVG_NS = "http://www.w3.org/2000/svg";
const ATTR_NS = {
  xlink: "http://www.w3.org/1999/xlink",
  xml: "http://www.w3.org/XML/1998/namespace",
  xmlns: "http://www.w3.org/2000/xmlns/",
};

// Tags that only exist in SVG, so they are created in the SVG namespace automatically.
// a / title / style / script exist in both HTML and SVG and default to HTML:
// use an xmlns={SVG_NS} prop for the SVG version.
const SVG_TAGS = new Set(
  (
    "svg animate animateMotion animateTransform circle clipPath defs desc ellipse " +
    "feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix " +
    "feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood " +
    "feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode " +
    "feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile " +
    "feTurbulence filter foreignObject g image line linearGradient marker mask " +
    "metadata mpath path pattern polygon polyline radialGradient rect set stop " +
    "switch symbol text textPath tspan use view"
  ).split(" "),
);
const SVG_AMBIGUOUS_TAGS = new Set(["a", "script", "style", "title"]);

// React-style camelCase names for hyphenated SVG attributes (strokeWidth -> stroke-width).
// Other SVG attributes are case-sensitive and passed through untouched (viewBox, etc.).
const SVG_ATTR_ALIASES = new Map([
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
  ["xmlnsXlink", "xmlns:xlink"],
]);
for (const name of (
  "alignment-baseline baseline-shift clip-path clip-rule color-interpolation " +
  "color-interpolation-filters color-profile color-rendering dominant-baseline " +
  "enable-background fill-opacity fill-rule flood-color flood-opacity font-family " +
  "font-size font-size-adjust font-stretch font-style font-variant font-weight " +
  "glyph-orientation-horizontal glyph-orientation-vertical image-rendering " +
  "letter-spacing lighting-color marker-end marker-mid marker-start paint-order " +
  "pointer-events shape-rendering stop-color stop-opacity stroke-dasharray " +
  "stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit " +
  "stroke-opacity stroke-width text-anchor text-decoration text-rendering " +
  "transform-origin unicode-bidi vector-effect word-spacing writing-mode"
).split(" ")) {
  SVG_ATTR_ALIASES.set(
    name.replace(/-([a-z])/g, (_, c) => c.toUpperCase()),
    name,
  );
}

// Elements are built bottom-up, so an ambiguous child can't know it will end up in an <svg>.
function warnIfWrongNamespace(parent, node) {
  if (
    node.nodeType === 1 &&
    parent.namespaceURI === SVG_NS &&
    parent.localName !== "foreignObject" &&
    node.namespaceURI !== SVG_NS &&
    SVG_AMBIGUOUS_TAGS.has(node.localName)
  ) {
    console.warn(
      `<${node.localName}> inside <${parent.localName}> was created as an HTML element. ` +
        `Use xmlns={SVG_NS} to create the SVG version.`,
    );
  }
}

// Creates an element from JSX-style props. `children` is a prop, `ref` is a callback or
// { current } object, and `key` is reserved (ignored).
export function el(tag, props) {
  const { children, ref, key: _key, xmlns, ...attrs } = props ?? {};

  let element;
  if (typeof xmlns === "string") element = document.createElementNS(xmlns, tag);
  else if (SVG_TAGS.has(tag)) element = document.createElementNS(SVG_NS, tag);
  else element = document.createElement(tag);

  for (const [key, val] of Object.entries(attrs)) {
    if (typeof val === "function" && isEventKey(element, key)) {
      const evt = key.slice(2).toLowerCase();
      element.addEventListener(EVENT_ALIASES[evt] ?? evt, val);
    } else if (typeof val === "function") {
      let prev;
      effect(() => {
        const next = val();
        // Skip redundant DOM writes when the computed value is unchanged
        if (Object.is(next, prev)) return;
        setAttr(element, key, next, prev);
        prev = next;
      });
    } else {
      setAttr(element, key, val);
    }
  }

  appendChild(element, children);

  if (typeof ref === "function") ref(element);
  else if (ref && typeof ref === "object") ref.current = element;
  return element;
}

function setStyleProp(style, name, value) {
  if (name.startsWith("--")) {
    if (value == null || value === false) style.removeProperty(name);
    else style.setProperty(name, String(value));
  } else {
    style[name] = value == null || value === false ? "" : value;
  }
}

// Returns [namespace | null, qualifiedName] for an attribute key.
// JSX names className / htmlFor map to their HTML attributes.
function resolveAttrName(element, key) {
  if (key === "className") return [null, "class"];
  if (key === "htmlFor") return [null, "for"];
  const name =
    element.namespaceURI === SVG_NS ? (SVG_ATTR_ALIASES.get(key) ?? key) : key;
  const colon = name.indexOf(":");
  const ns = colon > 0 ? ATTR_NS[name.slice(0, colon)] : undefined;
  return [ns ?? null, name];
}

function setAttr(element, key, val, prev) {
  const [attrNs, attrName] = resolveAttrName(element, key);

  if (key === "style" && val && typeof val === "object") {
    if (prev && typeof prev === "object") {
      for (const name of Object.keys(prev)) {
        if (!(name in val)) setStyleProp(element.style, name, null);
      }
    } else if (prev != null) {
      element.removeAttribute("style");
    }
    for (const [name, value] of Object.entries(val)) {
      setStyleProp(element.style, name, value);
    }
  } else if (PROPERTY_KEYS.has(key) && key in element) {
    if (key === "value" || key === "defaultValue") element[key] = val ?? "";
    else element[key] = !!val;
  } else if (val === false || val == null) {
    if (attrNs) element.removeAttributeNS(attrNs, attrName.split(":")[1]);
    else element.removeAttribute(attrName);
  } else if (attrNs) {
    element.setAttributeNS(attrNs, attrName, val === true ? "" : val);
  } else {
    element.setAttribute(attrName, val === true ? "" : val);
  }
}

export function onMount(fn) {
  const owner = activeOwner;
  let cancelled = false;

  // Cancel if the component unmounts before the microtask fires
  onCleanup(() => {
    cancelled = true;
  });

  queueMicrotask(() => {
    if (cancelled || (owner && owner.disposed)) return;

    // Restore activeOwner so onCleanup() inside onMount works seamlessly
    const prevOwner = activeOwner;
    const prevEffect = activeEffect;
    activeOwner = owner;
    activeEffect = null;
    try {
      const cleanup = fn();
      if (typeof cleanup === "function") onCleanup(cleanup);
    } catch (err) {
      reportError(err);
    } finally {
      activeOwner = prevOwner;
      activeEffect = prevEffect;
    }
  });
}

// ==========================================
// 3. KEYED REACTIVE LIST HELPER
// ==========================================
// Returns the indices (into `arr`) forming the longest increasing subsequence, ignoring -1 entries.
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
      const mid = (lo + hi) >> 1;
      if (tails[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = v;
    tailIdx[lo] = i;
    prev[i] = lo > 0 ? tailIdx[lo - 1] : -1;
  }
  const result = new Set();
  let k = tails.length ? tailIdx[tails.length - 1] : -1;
  while (k >= 0) {
    result.add(k);
    k = prev[k];
  }
  return result;
}

// renderItem(item, index) — `index` is a reactive accessor: call index() to read it.
// An entry is re-rendered when the item object for its key changes identity.
export function list(itemsState, keyFn, renderItem) {
  const start = document.createComment("list");
  const end = document.createComment("/list");
  const fragment = document.createDocumentFragment();
  fragment.append(start, end);

  const cache = new Map();
  let order = [];

  const createEntry = (item, i) => {
    const index = state(i);
    return createRoot((dispose) => {
      const nodes = toNodes(renderItem(item, () => index.val));
      return { item, index, dispose, nodes };
    });
  };

  const removeEntry = (entry) => {
    entry.dispose();
    removeNodes(entry.nodes);
  };

  // Fast path: every entry is going away, so drop the whole start..end range at once.
  // DOM is detached before disposal so nested cleanups mutate detached nodes only.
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
    const keyIndex = new Map();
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

    // 1. Remove entries whose key is gone, or whose item object was replaced
    const staleKeys = [];
    for (const [key, entry] of cache) {
      const j = keyIndex.get(key);
      if (j === undefined || nextItems[j] !== entry.item) staleKeys.push(key);
    }
    if (staleKeys.length > 0 && staleKeys.length === cache.size) {
      clearAll();
    } else {
      for (const key of staleKeys) {
        removeEntry(cache.get(key));
        cache.delete(key);
      }
    }

    // 2. Create missing entries and record each reused entry's previous position.
    // Also detect the append-only case: reused entries keep their relative order
    // and every new entry comes after the last reused one.
    const prevIndex = new Map(order.map((key, i) => [key, i]));
    const sources = new Array(nextKeys.length);
    let appendOnly = true;
    let firstNew = -1;
    let lastSource = -1;
    for (let j = 0; j < nextKeys.length; j++) {
      const key = nextKeys[j];
      let entry = cache.get(key);
      if (entry) {
        const source = prevIndex.get(key) ?? -1;
        if (firstNew !== -1 || source < lastSource) appendOnly = false;
        lastSource = source;
        sources[j] = source;
        entry.index.val = j;
      } else {
        entry = createEntry(nextItems[j], j);
        cache.set(key, entry);
        sources[j] = -1;
        if (firstNew === -1) firstNew = j;
      }
    }

    // 3. Move only entries outside the longest already-ordered run
    if (!end.parentNode) {
      if (start.parentNode) start.after(end);
      else fragment.append(start, end);
    }
    const parent = end.parentNode;

    // Fast path: existing rows are already in place, insert all new rows in one operation
    if (appendOnly) {
      if (firstNew !== -1) {
        const batch = document.createDocumentFragment();
        for (let j = firstNew; j < nextKeys.length; j++) {
          batch.append(...collectRange(cache.get(nextKeys[j]).nodes));
        }
        parent.insertBefore(batch, end);
      }
      order = nextKeys;
      return;
    }

    const stable = longestIncreasingSubsequence(sources);
    let ref = end;
    for (let j = nextKeys.length - 1; j >= 0; j--) {
      const entry = cache.get(nextKeys[j]);
      const nodes = collectRange(entry.nodes);
      if (nodes.length === 0) continue;
      if (!stable.has(j)) {
        for (const node of nodes) parent.insertBefore(node, ref);
      }
      ref = nodes[0];
    }

    order = nextKeys;
  };

  effect(() => {
    const raw = itemsState.val;
    // keyFn/renderItem reads must not subscribe the whole list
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

// ==========================================
// 4. LAZY COMPONENTS (code-split routes / heavy components)
// ==========================================
// const Settings = lazy(() => import("./routes/Settings.jsx"), {
//   fallback: () => <p>Loading settings…</p>,               // shown while loading
//   error: (err, retry) => <button onClick={retry}>Retry</button>, // optional
//   delay: 200,          // optional: wait before showing the fallback (avoids flashes)
//   exportName: "default", // optional: named export to use
// });
// <Settings userId={id} />   // props are passed through once loaded
// Settings.preload()         // start loading early, e.g. on link hover
//
// The module is loaded once and shared; after that, instances render synchronously.
// Prefer a function fallback: a single Node can only be placed in one spot at a time.
export function lazy(loader, options = {}) {
  const {
    fallback = null,
    error = null,
    delay = 0,
    exportName = "default",
  } = options;
  let Component = null;
  let loading = null;

  const load = () => {
    if (Component) return Promise.resolve(Component);
    if (!loading) {
      loading = Promise.resolve()
        .then(loader)
        .then((mod) => {
          const resolved = typeof mod === "function" ? mod : mod?.[exportName];
          if (typeof resolved !== "function") {
            throw new TypeError(
              `lazy(): module has no component export "${exportName}"`,
            );
          }
          Component = resolved;
          return resolved;
        })
        .catch((err) => {
          // Forget the failed attempt so a later render or retry() loads again
          loading = null;
          reportError(err);
          throw err;
        });
    }
    return loading;
  };

  function LazyComponent(props) {
    if (Component) {
      const C = Component;
      return untrack(() => C(props));
    }

    // "waiting" = loading but fallback not shown yet (within `delay`)
    const view = state({ status: delay > 0 ? "waiting" : "loading" });
    let alive = true;
    let timer = null;

    const begin = () => {
      clearTimeout(timer);
      if (delay > 0) {
        view.val = { status: "waiting" };
        timer = setTimeout(() => {
          if (view.val.status === "waiting") view.val = { status: "loading" };
        }, delay);
      } else {
        view.val = { status: "loading" };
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
        },
      );
    };
    const retry = () => {
      if (alive) begin();
    };

    const start = document.createComment("lazy");
    const end = document.createComment("/lazy");
    const fragment = document.createDocumentFragment();
    fragment.append(start);
    appendChild(fragment, () => {
      const v = view.val;
      // Component/fallback bodies must not subscribe this effect
      return untrack(() => {
        if (v.status === "ready") return v.C(props);
        if (v.status === "error") return error ? error(v.err, retry) : null;
        if (v.status === "waiting") return null;
        return typeof fallback === "function" ? fallback(props) : fallback;
      });
    });
    fragment.append(end);

    onCleanup(() => {
      alive = false;
      clearTimeout(timer);
      start.remove();
      end.remove();
    });

    begin();
    return fragment;
  }

  // Errors are already reported by load(); don't surface them as unhandled rejections
  LazyComponent.preload = () => load().catch(() => null);
  return LazyComponent;
}

// JSX wrapper around list(). `key` is reserved by JSX, so the key function is passed as `by`.
//   <For each={items} by={(item) => item.id}>
//     {(item, index) => <li>{() => `${index()}: ${item.text}`}</li>}
//   </For>
// `each` may be a state or a getter function; `by` defaults to the item itself.
export function For({ each, by = (item) => item, children }) {
  console.log("came here");
  const renderItem = Array.isArray(children)
    ? children.find((c) => typeof c === "function")
    : children;
  if (typeof renderItem !== "function") {
    throw new TypeError(
      "<For>: children must be a function (item, index) => node",
    );
  }
  const source =
    typeof each === "function"
      ? {
          get val() {
            return each();
          },
        }
      : each;
  return list(source, by, renderItem);
}
