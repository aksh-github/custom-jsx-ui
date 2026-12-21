import { isScriptUrl } from "./url-cla";

// ==========================================
// 1. AUTO-BATCHED REACTIVITY & OWNERSHIP ENGINE
// ==========================================
let activeEffect = null;
let activeOwner = null;
let isFlushScheduled = false;
let isFlushing = false;
const pendingEffects = new Set();
// An effect/derived that re-runs more than this many times in one flush is treated as part of
// an update loop and paused; everything else in the flush still runs.
const MAX_RUNS_PER_FLUSH = 100;
// Last-resort guard (e.g. a loop that keeps creating new effects, each under the limit)
const MAX_FLUSH_BATCHES = 10000;

function reportError(err) {
  if (typeof globalThis.reportError === "function") globalThis.reportError(err);
  else console.error(err);
}

function createOwner(parent) {
  return {
    // A Set so a child disposed early (e.g. an effect's own dispose()) can unregister itself
    cleanups: new Set(),
    disposed: false,
    depth: parent ? parent.depth + 1 : 0,
    // Used only to find an error handler (createRoot's onError); disposal does not follow it
    parent: parent ?? null,
    onError: null,
  };
}

// Passes err to the nearest live onError handler above `owner`. A handler that throws hands
// its own error further up. Returns false when nobody handled it.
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
    // Reverse order: things created last (children) are torn down first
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

// Call flushSync() if you need the DOM updated immediately (e.g., to measure scrollHeight).
// Calling it from inside an effect is a no-op; the running flush picks up the changes.
export function flushSync() {
  isFlushScheduled = false;
  if (isFlushing) return;
  isFlushing = true;
  const runCounts = new Map();
  let batches = 0;
  try {
    while (pendingEffects.size > 0) {
      if (++batches > MAX_FLUSH_BATCHES) {
        pendingEffects.clear();
        reportError(
          new Error(
            "flushSync: update loop did not settle; remaining updates were dropped",
          ),
        );
        break;
      }
      // Parents before children, so a parent re-render can dispose stale children first
      const batch = [...pendingEffects].sort((a, b) => a.depth - b.depth);
      for (const runner of batch) {
        if (!pendingEffects.delete(runner) || runner.disposed) continue;
        const runs = (runCounts.get(runner) ?? 0) + 1;
        if (runs > MAX_RUNS_PER_FLUSH) {
          // Paused for the rest of this flush (it stays subscribed, so a later change
          // runs it again). Reported once; later re-queues in this flush are dropped.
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
    `flushSync: an effect re-ran more than ${MAX_RUNS_PER_FLUSH} times in one update and was ` +
      "paused. It, or an effect it triggers, keeps writing state that it reads.",
  );
  if (!handleError(err, runner.owner)) reportError(err);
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
// `onError(err)` receives render errors from anywhere inside this root (effects, reactive
// children, list rows, onMount, and an error thrown by fn itself), e.g. for logging. The part
// that threw is left empty and the rest keeps working; a nested root's handler takes precedence.
// Without a handler, errors are thrown to the creator / reported to the console as before.
// A handler that throws passes its error to the next handler up.
//   createRoot(() => app.append(<App />), { onError: (err) => logToServer(err) });
export function createRoot(fn, { onError } = {}) {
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
    // fn itself threw (e.g. the top component's body), so there is nothing usable to keep.
    // Only this root's own handler applies: callers like list() rely on the throw otherwise.
    const handled = owner.onError ? handleError(err, owner) : false;
    dispose();
    if (!handled) throw err;
  } finally {
    activeOwner = prevOwner;
    activeEffect = prevEffect;
  }
}

// The current owner, to be restored later with runWithOwner(). Capture it synchronously
// in a component, then use it from event handlers, timers or promise callbacks.
export function getOwner() {
  return activeOwner;
}

// Runs fn with `owner` as the current owner (untracked), so effects, components and
// onCleanup() created inside it are disposed together with that owner.
//   const owner = getOwner();
//   onClick={() => runWithOwner(owner, () => box.append(<Comp />))}
export function runWithOwner(owner, fn) {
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

let warnedNoOwner = false;
export function onCleanup(fn) {
  if (!activeOwner) {
    if (!warnedNoOwner) {
      warnedNoOwner = true;
      console.warn(
        "onCleanup/effect called outside an owner (createRoot(), a component, or " +
          "runWithOwner(getOwner(), ...) in async callbacks): this cleanup will never run.",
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
    } catch (err) {
      // Deps read before the throw stay tracked, so fixing that state re-runs this effect.
      // Unhandled errors keep the old behavior: thrown to the creator / reported by the flush.
      if (!handleError(err, run.owner)) throw err;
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
    // Stopped early: don't keep this effect alive in a long-lived parent's cleanups
    parentOwner?.cleanups.delete(dispose);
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
// While nothing observes it (no effect, directly or through other deriveds) a change only
// marks it dirty: the next read recomputes, a flush does not.
export function derived(fn) {
  const parentOwner = activeOwner;
  let value;
  let dirty = true;
  let initialized = false;
  let computing = false;
  const subscribers = new Set();

  // Runs from the flush queue. Recomputing is only needed to decide whether observers
  // must be woken; with none, skip it and let the next .val read recompute lazily.
  const node = () => {
    if (!node.disposed && dirty && node.observed()) recompute();
  };
  // Observed = some effect depends on this value, directly or through another derived.
  // Plain effects have no `observed`, so they always count.
  node.observed = () => {
    for (const sub of subscribers) {
      if (!sub.observed || sub.observed()) return true;
    }
    return false;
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
    // Like effect(): each computation gets its own owner, so effects/cleanups created inside
    // fn are disposed on recompute instead of piling up on whichever owner happened to read it
    if (node.owner) disposeOwner(node.owner);
    node.owner = createOwner(parentOwner);
    const prevEffect = activeEffect;
    const prevOwner = activeOwner;
    activeEffect = node;
    activeOwner = node.owner;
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
      return value;
    },
  };
}

// ==========================================
// 2. DOM BUILDER & DYNAMIC SWAPPING
// ==========================================
// ---------- SSR / hydration state (see section 5) ----------
// null during normal client rendering. While a server pass or a hydration pass runs (always
// synchronously) it holds that pass's state. Elements and reactive regions take ids from one
// counter, in creation order. The server writes them into the markup (data-hk attributes and
// <!--[id--> <!--]id--> comments) and hydration claims the same nodes by id, so both sides only
// have to run the same code in the same order.
let hk = null;
const HK_ATTR = "data-hk";
const HK_ISLAND = "data-html"; // set on an HTML island's element in server output

// True while the server renders. Skip browser-only work (and data loading, which is done on the
// client after hydration) behind it.
export const isServer = () => hk !== null && hk.mode === "ssr";
// True during hydrate()'s render pass (not in a from-scratch render after a mismatch)
export const isHydrating = () => hk !== null && hk.mode === "hydrate";

function listen(element, name, fn) {
  if (!isServer()) element.addEventListener(name, fn);
}

function toNodes(value) {
  if (value == null || value === false || value === true) return [];
  // A function nested inside a result is reactive, same as when passed to appendChild().
  if (typeof value === "function") {
    const fragment = document.createDocumentFragment();
    mountReactiveChild(fragment, value);
    return [...fragment.childNodes];
  }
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

// Keep only the two ends of a range. collectRange() finds what is in between when needed,
// so nodes swapped out by an inner binding (e.g. a lazy fallback) are not kept alive.
// Call this only once the nodes are in a parent.
function bounds(nodes) {
  return nodes.length > 2 ? [nodes[0], nodes[nodes.length - 1]] : nodes;
}

function removeNodes(nodes) {
  const range = collectRange(nodes);
  for (const node of range) node.remove();
  // collectRange() may return a different array; sweep anything it did not cover
  if (range !== nodes) for (const node of nodes) node.remove();
}

function isTextValue(value) {
  const type = typeof value;
  return type === "string" || type === "number" || type === "bigint";
}

// Nodes strictly between two sibling markers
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

// Creates (or, in hydration, claims) the two comments that bracket a reactive region.
function createMarkers(parent) {
  if (hk === null) {
    const anchor = document.createComment("");
    const end = document.createComment("");
    parent.append(anchor, end);
    return { anchor, end, adopted: false };
  }
  const id = hk.id++;
  if (isHydrating()) {
    const anchor = hk.index.get("[" + id);
    const end = hk.index.get("]" + id);
    if (anchor && end) {
      claimMarker("[" + id);
      claimMarker("]" + id);
      return { anchor, end, adopted: true };
    }
    hk.mismatch = true;
  }
  const anchor = document.createComment("[" + id);
  const end = document.createComment("]" + id);
  // Hydration never changes the existing DOM structure
  if (!isHydrating()) parent.append(anchor, end);
  return { anchor, end, adopted: false };
}

function mountReactiveChild(parent, fn) {
  // Two comment nodes bracket the content. Both stay put while the content between them
  // is swapped, so a node range captured earlier (collectRange) still spans everything,
  // even when this binding is the first or last thing in a multi-root fragment.
  const { anchor, end, adopted } = createMarkers(parent);
  let adopting = adopted;

  let currentNodes = [];
  // Text node we created for a primitive result; never reuse user-supplied nodes
  let ownText = null;

  // effect() disposes everything created by the previous run before re-running
  effect(() => {
    let value;
    let nextNodes;
    try {
      value = fn();
      if (!(isTextValue(value) && ownText)) nextNodes = toNodes(value);
    } catch (err) {
      // The previous content's bindings are already disposed: leaving it in place would show
      // a UI that looks alive but no longer updates. Clear it, then let effect() route the error.
      removeNodes(currentNodes);
      currentNodes = [];
      ownText = null;
      throw err;
    }
    const isText = isTextValue(value);

    if (adopting) {
      // The server already rendered this region. toNodes() above still ran for its side
      // effects (nested bindings take ids in the same order as on the server); the nodes
      // themselves come from the DOM.
      adopting = false;
      currentNodes = nodesBetween(anchor, end);
      if (nextNodes.some((n) => n.nodeType === 1 && !n.parentNode))
        hk.mismatch = true;
      if (isText) {
        const text = String(value);
        const only =
          currentNodes.length === 1 && currentNodes[0].nodeType === 3
            ? currentNodes[0]
            : null;
        if (only) {
          if (only.data !== text) only.data = text;
          ownText = only;
        } else if (text !== "" || currentNodes.length) hk.mismatch = true;
      }
      currentNodes = bounds(currentNodes);
      return;
    }

    // Text nodes carry no bindings, so updating in place is safe and avoids DOM churn
    if (isText && ownText) {
      const text = String(value);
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

// Only consulted for function values. Any function under an `on` + letter key is a listener:
// native (onclick), camelCase (onClick, onDoubleClick) or a custom event (onfoo, onFoo).
// A function there used to be treated as a reactive attribute unless the name was a native
// event, which called custom-event handlers as getters. The cost: a reactive attribute whose
// name starts with "on" (e.g. online={() => ...}) is now read as an event.
function isEventKey(key) {
  return /^on[a-z]/i.test(key);
}

// Appends a child (node, text, array, or reactive function) to an element or fragment.
export function appendChild(parent, child) {
  if (child == null || child === false || child === true) return;
  if (typeof child === "function") {
    mountReactiveChild(parent, child);
  } else if (Array.isArray(child)) {
    for (const c of child) appendChild(parent, c);
  } else if (child instanceof Node) {
    if (isHydrating()) {
      // Claimed nodes are already in place. An element with no parent was not in the markup.
      if (child.nodeType === 1 && !child.parentNode) hk.mismatch = true;
      return;
    }
    warnIfWrongNamespace(parent, child);
    parent.append(child);
  } else {
    // Static text is already in the markup during hydration
    if (isHydrating()) return;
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

// Events after which a reactive property is re-synced from its source, so the DOM
// can't drift from state when a handler rejects or transforms the user's edit.
const RESYNC_EVENTS = {
  value: ["input", "change"],
  checked: ["input", "change", "click"],
};

// Sets an attribute/property once, or keeps it in sync when `val` is a function.
// `handled` holds the event names the caller attached handlers for. A controlled property
// (reactive value/checked) is only fought on events the caller handles, so a one-way
// binding without handlers still lets the user type.
function bindAttr(element, key, val, handled) {
  if (typeof val !== "function") {
    setAttr(element, key, val);
    return;
  }
  let prev;
  effect(() => {
    const next = val();
    // Skip redundant DOM writes when the computed value is unchanged
    if (Object.is(next, prev)) return;
    setAttr(element, key, next, prev);
    prev = next;
  });

  const events = handled && RESYNC_EVENTS[key];
  if (!events) return;
  for (const evt of events) {
    if (!handled.has(evt)) continue;
    // Registered after the user's handlers (they are attached first), so state is current.
    // The effect alone can't do this: a rejected edit leaves state unchanged, so it never re-runs.
    listen(element, evt, (e) => {
      // Rewriting the value mid-composition would break IME input; an unparseable number
      // reads as "" and would be erased
      if (e.isComposing || element.validity?.badInput) return;
      const want = untrack(val);
      let matches;
      if (key !== "value") matches = element.checked === !!want;
      else if (element.type === "number" && want !== "" && want != null) {
        // "1.0" and 1 are the same number: don't rewrite what the user is typing
        matches = Number(element.value) === Number(want);
      } else matches = element.value === String(want ?? "");
      if (matches) return;
      setAttr(element, key, want, prev);
      prev = want;
    });
  }
}

// Creates an element from JSX-style props. `children` is a prop, `ref` is a callback or
// { current } object, and `key` is reserved (ignored).
export function el(tag, props) {
  const { children, ref, key: _key, xmlns, ...attrs } = props ?? {};

  // Taken at the same point on the server and in hydration, so both number elements alike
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

  // Property-backed keys (value, checked, ...) are applied after children are appended:
  // <select value> needs its <option>s to exist, and <input type="range" value> needs
  // type/min/max set first or the value gets clamped against the defaults.
  const deferred = [];
  const handled = new Set();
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

  // Refs are DOM access, so they do not run on the server
  if (!isServer()) {
    if (typeof ref === "function") ref(element);
    else if (ref && typeof ref === "object") ref.current = element;
  }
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

// Enumerated attributes where "false" is meaningful and absence is not the same thing
// (aria-expanded="false" vs. no aria-expanded; draggable="false" vs. auto), so booleans
// are written as "true"/"false" instead of presence/absence. null/undefined still remove.
const STRING_BOOLEAN_ATTRS = new Set([
  "draggable",
  "spellcheck",
  "contenteditable",
]);

function isStringBooleanAttr(name) {
  return (
    name.startsWith("aria-") || STRING_BOOLEAN_ATTRS.has(name.toLowerCase())
  );
}

// Attributes the browser loads or navigates to. A javascript:/vbscript: URL in them runs
// script, so a value like href={userInput} would be an XSS hole. Other schemes (http(s),
// mailto, data: images, relative paths, ...) pass through untouched. The check itself
// (isScriptUrl) lives in url-cla.js and is shared with the router's Link.
const URL_ATTRS = new Set([
  "href",
  "xlink:href",
  "src",
  "action",
  "formaction",
  "data",
  "poster",
  "cite",
  "background",
]);

// The server has no live properties, so property-backed keys become their markup form
function setServerProperty(element, key, val) {
  if (key === "value" || key === "defaultValue") {
    const text = val == null ? "" : String(val);
    if (element.localName === "textarea") element.textContent = text;
    else if (element.localName === "select") {
      for (const option of element.querySelectorAll("option")) {
        const v = option.hasAttribute("value")
          ? option.getAttribute("value")
          : option.textContent;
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

  if (
    val != null &&
    typeof val !== "boolean" &&
    URL_ATTRS.has(attrName.toLowerCase()) &&
    isScriptUrl(val)
  ) {
    console.warn(
      `<${element.localName} ${attrName}>: blocked script URL ${JSON.stringify(String(val))}. ` +
        "Use an event handler instead.",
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
    for (const [name, value] of Object.entries(val)) {
      setStyleProp(element.style, name, value);
    }
  } else if (PROPERTY_KEYS.has(key) && (isServer() || key in element)) {
    if (isServer()) setServerProperty(element, key, val);
    else if (key === "value" || key === "defaultValue")
      element[key] = val ?? "";
    else element[key] = !!val;
  } else if (
    typeof val === "boolean" &&
    !attrNs &&
    isStringBooleanAttr(attrName)
  ) {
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

export function onMount(fn) {
  // Client only: server rendering never runs it
  if (isServer()) return;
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
      if (!handleError(err, owner)) reportError(err);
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

  const cache = new Map();
  let order = [];

  const createEntry = (item, i) => {
    const index = state(i);
    // A row that returns one element directly needs no markers: the element is its own
    // boundary. Any other row (text, fragment, array, null) is bracketed by markers in server
    // output so hydration can tell rows apart. The id is taken either way so both sides number
    // identically.
    const rid = hk ? hk.id++ : -1;
    const isSingleElement = (r) => r instanceof Node && r.nodeType === 1;
    return createRoot((dispose) => {
      let nodes;
      if (isHydrating()) {
        const result = renderItem(item, () => index.val); // claims the row's nodes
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
        nodes = isSingleElement(result)
          ? [result]
          : [
              document.createComment("[" + rid),
              ...toNodes(result),
              document.createComment("]" + rid),
            ];
      } else nodes = toNodes(renderItem(item, () => index.val));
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
    // A row whose renderItem throws is skipped (not cached, so the next update retries it);
    // the others are still placed and the first error is rethrown at the end, so one bad item
    // doesn't block every later update of the list.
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

    // Hydration: the rows are already in the document, in order
    if (adopting) {
      adopting = false;
      order = placedKeys;
      if (failed) throw renderError;
      return;
    }

    // 3. Move only entries outside the longest already-ordered run
    if (!end.parentNode) {
      if (start.parentNode) start.after(end);
      // Both markers were detached from outside. Use a throwaway fragment: referencing the
      // outer `fragment` here would capture it in this closure and keep an empty, detached
      // DocumentFragment alive for the whole lifetime of the list.
      else document.createDocumentFragment().append(start, end);
    }
    const parent = end.parentNode;

    if (appendOnly) {
      // Fast path: existing rows are already in place, insert all new rows in one operation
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
    // Server rendering and hydration both show the loading state; the component is loaded on
    // the client after hydration (never on the server), so the two sides always agree.
    if (Component && hk === null) {
      const C = Component;
      return untrack(() => C(props));
    }

    // "waiting" = loading but fallback not shown yet (within `delay`)
    const view = state({ status: delay > 0 ? "waiting" : "loading" });
    let alive = true;
    let timer = null;

    // Entering a pending status we are already in must not swap the state object:
    // that would re-run the view effect and rebuild the fallback for nothing.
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
        },
      );
    };
    const retry = () => {
      if (alive) begin();
    };

    // appendChild() brackets the view with its own stable start/end markers
    const fragment = document.createDocumentFragment();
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

    onCleanup(() => {
      alive = false;
      clearTimeout(timer);
    });

    if (!isServer()) untrack(begin);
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
// `each` may be a state, a getter function, or a plain array (rendered once, never updated);
// anything else throws. `by` defaults to the item itself. `fallback` is shown while the list
// is empty (see below).
export function For({ each, by = (item) => item, fallback, children }) {
  const renderItem = Array.isArray(children)
    ? children.find((c) => typeof c === "function")
    : children;
  if (typeof renderItem !== "function") {
    throw new TypeError(
      "<For>: children must be a function (item, index) => node",
    );
  }
  let source;
  if (typeof each === "function") {
    source = {
      get val() {
        return each();
      },
    };
  } else if (Array.isArray(each)) {
    source = { val: each };
  } else if (each !== null && typeof each === "object" && "val" in each) {
    source = each;
  } else {
    // Previously this fell through and silently rendered an empty list
    throw new TypeError(
      "<For>: `each` must be an array, a state, or a getter function, got " +
        (each === null ? "null" : typeof each),
    );
  }
  const rows = list(source, by, renderItem);
  if (fallback == null) return rows;

  // Shown while `each` is empty. A function is called each time the list becomes empty (so a
  // JSX fallback is only built when needed); a node or text is used as is. The binding reads
  // a derived boolean, so it re-runs only when emptiness flips, not on every list change.
  const empty = derived(() => {
    const items = source.val;
    return !Array.isArray(items) || items.length === 0;
  });
  const fragment = document.createDocumentFragment();
  appendChild(fragment, rows);
  appendChild(fragment, () =>
    empty.val
      ? typeof fallback === "function"
        ? untrack(fallback)
        : fallback
      : null,
  );
  return fragment;
}

// ==========================================
// 5. SERVER RENDERING & HYDRATION
// ==========================================
// Server: ui-server-cla.js runs ssrPass() against a server DOM and serializes the result.
// Client: hydrate() runs the same render function against the server's markup. Elements and
// markers are claimed by id instead of created, so existing nodes are kept and only listeners,
// refs and reactive bindings are attached. Passes are synchronous. lazy() components and
// asyncState() are not resolved on the server: both render their loading state there and
// during hydration, then load on the client.
const ssrHooks = [];

// Called with the request context at the start of every server pass (the router uses it to
// set the location).
export function onSSRPass(fn) {
  ssrHooks.push(fn);
}

// The context of the server pass in progress ({ url, data, redirect, status }), else null.
export function getSSRContext() {
  return hk?.ctx ?? null;
}

// Data the server passed to renderToString({ data }); on the client, what serializeSSRData
// put on window.
export function getSSRData() {
  return hk?.ctx ? hk.ctx.data : globalThis.__SSR_DATA__;
}

// <script> tag carrying `data` to the client; safe to place in HTML.
export function serializeSSRData(data) {
  const json = JSON.stringify(data ?? null)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<script>window.__SSR_DATA__=${json}</script>`;
}

// One server pass into `container`. Returns the root's dispose function.
export function ssrPass(container, render, ctx) {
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
  const index = new Map();
  const walker = document.createTreeWalker(root, 1 | 128); // elements and comments
  let n = walker.nextNode();
  while (n) {
    if (n.nodeType === 1) {
      const id = n.getAttribute(HK_ATTR);
      if (id !== null) index.set(id, n);
      // An HTML island (html-cla.js): the element is claimed like any other, but what is inside
      // it is plain markup the lib never touches, so it is not visited at all
      if (n.hasAttribute(HK_ISLAND)) {
        n = nextOutside(walker);
        continue;
      }
    } else if (/^[[\]]\d+$/.test(n.data)) index.set(n.data, n);
    n = walker.nextNode();
  }
  return index;
}

// The next node after the current one's subtree
function nextOutside(walker) {
  for (;;) {
    const next = walker.nextSibling();
    if (next) return next;
    if (!walker.parentNode()) return null;
  }
}

// A claimed marker has done its job (the id was only a lookup key), so its text is cleared:
// the node stays as the live anchor, now identical to a client-created `<!---->`.
function claimMarker(key) {
  const node = hk.index.get(key);
  if (node) node.data = "";
  return node;
}

function claimElement(id, tag) {
  const node = hk.index.get(String(id));
  if (
    !node ||
    node.nodeType !== 1 ||
    node.localName.toLowerCase() !== tag.toLowerCase()
  ) {
    return null;
  }
  node.removeAttribute(HK_ATTR);
  return node;
}

// Attaches the app to markup produced by the server and returns a dispose function. Options
// are createRoot's (onError). If the markup does not match what render() produces, the
// container is cleared and the app is rendered from scratch, with a console warning.
export function hydrate(container, render, options) {
  hk = {
    mode: "hydrate",
    id: 0,
    index: collectIndex(container),
    mismatch: false,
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
    "hydrate(): the server markup does not match what the app renders; rendering from scratch.",
  );
  dispose();
  container.textContent = "";
  return createRoot((d) => {
    appendChild(container, render());
    return d;
  }, options);
}
