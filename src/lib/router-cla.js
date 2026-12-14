// Client-side router for ui.js.
//
//   configureRouter({ mode: "history", base: "" }); // optional; call before rendering.
//                                                   // "hash" mode needs no server rewrite config
//
//   <Routes
//     routes={{
//       "/": Home,
//       "/users/:id": User,                // ({ params }) => params.id
//       "/files/*path": Files,             // named wildcard: params.path = "a/b/c"
//       "/users/:id/*": UserLayout,        // bare "*" matches the rest without capturing it
//       "/posts/:slug?": Posts,            // optional param
//       "/old": { redirect: "/" },       // keeps ?query and #hash; add keepQuery: false to drop them
//       "/settings": lazy(() => import("./Settings.jsx")),
//     }}
//     fallback={() => <p>Not found</p>}
//   />
//
//   <Link href="/users/42" activeClass="active">User 42</Link>
//   <Link href={{ path: "/search", query: { q: "cats", page: 2 } }}>Search</Link>
//
//   navigate("/users/42");                       // push
//   navigate("/login", { replace: true });       // replace
//   navigate("https://example.com");             // external: a real browser navigation
//   navigate({ query: { page: 3 } });            // same path, new query
//   setQuery({ page: 2, sort: null });           // merge into current query (null removes)
//   back(); forward(); go(-2);
//
//   router.path / router.query / router.params / router.hash are reactive (router.query is cached
//   per query string and frozen, so reading it twice gives the same object):
//   <p>{() => `Page ${router.query.page ?? 1}`}</p>
//
// Routes are ranked by specificity (static > :param > :param? > *). A pattern that ends exactly beats
// one that continues with an optional/wildcard segment ("/users" wins over "/users/*"); ties keep
// declaration order.
// A route component is re-mounted when its route or params change; query/hash changes do not
// re-mount it, so read router.query reactively. Nested <Routes base="/users"> match the rest of
// the path below `base` (the parent route should end in "/*") and inherit the parent route's
// params; sibling <Routes> are independent. router.params is the union of all mounted levels.
// A URL outside the configured `base` matches no route (the fallback is rendered).
// Links emit relative paths and http(s)/mailto/tel/sms URLs only; other schemes (javascript:,
// data:, ...) are dropped with a console warning. A relative href (`?page=2`, `{ query }`)
// follows the current location.
//
// Route data: a route with `load` gets its data loaded for it, on the server before rendering
// (loadRouteData) and in the browser on navigation, and its component receives it as `data`, a
// resource for <AsyncView> (see async-state-cla.js):
//   const routes = {
//     "/posts/:id": { component: Post, load: ({ params, query, signal }) => fetchPost(params.id, signal) },
//   };
//   server:  const data = { ...(await loadRouteData(routes, url)) }   // then renderToString(..., { data })
//   Post:    ({ data }) => <AsyncView resource={data}>{(post) => ...}</AsyncView>
// The page sent by the server already has the data: the browser hydrates from it and does not load
// it again. A change of the query string reloads the data (the route is not re-mounted; a hash or
// path-param change behaves as usual); `keepPreviousData: true` on the route keeps the old data
// shown meanwhile.
// `dehydrate: (data) => smaller` on a route trims what is sent to the browser (the server still
// renders from all of it): drop what the markup already contains, e.g. a body rendered into a
// <StaticIsland>, so the page does not carry it twice. The browser uses the trimmed data for the
// hydration render only; anything else loads the route's data again.
// An error with a 4xx `status` is sent to the page as a result (and becomes the response status);
// any other server-side failure leaves the page pending and the browser tries again.
import {
  state,
  derived,
  effect,
  untrack,
  appendChild,
  el,
  onCleanup,
  getOwner,
  onSSRPass,
  getSSRContext,
  getSSRData,
  isServer,
  isHydrating,
} from "./ui-cla";
import { asyncState } from "./async-state-cla";
import { normalizeUrl, urlScheme, isScriptUrl } from "./url-cla";

const config = { mode: "history", base: "" };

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

// "/a/" and "/a" are one location, so they never create duplicate history entries; the root stays "/".
// Relative targets resolve against the path without its trailing slash.
const normalizePath = (path) =>
  path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;

function readLocation() {
  // No DOM (SSR, Node tooling, tests without jsdom): start at "/" so importing never throws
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
      state: history.state,
    };
  }
  // Outside the base path the raw pathname is kept for display, but the location is flagged so
  // <Routes> renders its fallback instead of matching base-relative routes against it by accident
  const rel = stripBase(pathname, config.base);
  return {
    path: normalizePath(rel ?? pathname),
    search,
    hash,
    state: history.state,
    outside: rel === null,
  };
}

// `outside` is part of the key: the same pathname is inside or outside depending on `base`
const toKey = (loc) =>
  (loc.outside ? "!" : "") + loc.path + loc.search + loc.hash;

const location = state(readLocation());
// Mounted <Routes> instances in mount order. `parent` is set only for a nested <Routes base="...">
// (which inherits the parent route's params); sibling <Routes> are independent.
const routeLevels = state([]);
const routeOwnerLevels = new WeakMap();
const NO_PARAMS = Object.freeze({});
// Redirects followed in a row (any <Routes>); reset by the first location that does not redirect
const MAX_REDIRECTS = 10;
let redirectChain = 0;
let paramsMemo = { sources: [], value: NO_PARAMS };
// The level whose route component is rendering right now, so a <Routes> created synchronously
// inside it knows its real parent
let renderingLevel = null;

function getOwnerRouteLevel() {
  for (let owner = getOwner(); owner; owner = owner.parent) {
    const level = routeOwnerLevels.get(owner);
    if (level) return level;
  }
  return null;
}

// router.params: the union of every mounted level's params. For nested levels the inner set
// already contains the outer one, so this is simply the innermost set. The result keeps its
// identity until some level's params change.
const readParams = () => {
  const sources = routeLevels.val.map((l) => l.params.val);
  const memo = paramsMemo;
  if (
    sources.length === memo.sources.length &&
    sources.every((p, i) => p === memo.sources[i])
  ) {
    return memo.value;
  }
  const value =
    sources.length === 0
      ? NO_PARAMS
      : sources.length === 1
        ? sources[0]
        : Object.assign({}, ...sources);
  paramsMemo = { sources, value };
  return value;
};

// Server rendering: every pass starts at the request URL. Use "history" mode; a server never
// sees the #hash. A redirect during the pass (a route's `redirect`, or navigate()) is recorded
// in the context instead of touching history: renderToString() returns it as `redirect`.
function locationFromUrl(href) {
  const url = new URL(href ?? "/", "http://router.local");
  const rel = stripBase(url.pathname, config.base);
  return {
    path: normalizePath(rel ?? url.pathname),
    search: url.search,
    hash: "",
    state: null,
    outside: rel === null,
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

export function configureRouter({ mode, base } = {}) {
  if (mode !== undefined) {
    if (mode !== "history" && mode !== "hash") {
      throw new TypeError(`configureRouter: unknown mode "${mode}"`);
    }
    config.mode = mode;
  }
  if (base !== undefined) config.base = normalizeBase(base);
  syncFromBrowser();
}

// ---------- query helpers ----------
// Repeated keys become arrays: ?tag=a&tag=b -> { tag: ["a", "b"] }
export function parseQuery(search) {
  const out = {};
  for (const [key, value] of new URLSearchParams(search)) {
    if (!(key in out)) out[key] = value;
    else if (Array.isArray(out[key])) out[key].push(value);
    else out[key] = [out[key], value];
  }
  return out;
}

// null/undefined/false values are dropped, arrays are repeated
export function stringifyQuery(query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    const values = Array.isArray(value) ? value : [value];
    for (const v of values) {
      if (v == null || v === false) continue;
      params.append(key, String(v));
    }
  }
  const s = params.toString();
  return s ? "?" + s : "";
}

// ---------- resolving targets ----------
// `to` is a string (absolute, relative, "?query" or "#hash") or { path, query, hash }.
function resolve(to) {
  const current = untrack(() => location.val);
  const baseUrl = "http://router.local" + current.path + current.search;

  if (to != null && typeof to === "object") {
    const url = new URL(to.path ?? current.path, baseUrl);
    const search =
      to.query !== undefined
        ? stringifyQuery(to.query)
        : to.path === undefined
          ? current.search
          : url.search;
    // Same-path targets ({ query } only) keep the current hash; a new path starts without one
    const hash =
      to.hash !== undefined
        ? to.hash && (to.hash.startsWith("#") ? to.hash : "#" + to.hash)
        : to.path === undefined
          ? current.hash
          : url.hash;
    return { path: normalizePath(url.pathname), search, hash };
  }

  const url = new URL(String(to ?? ""), baseUrl);
  return {
    path: normalizePath(url.pathname),
    search: url.search,
    hash: url.hash,
  };
}

function toHref(loc) {
  const full = loc.path + loc.search + loc.hash;
  return config.mode === "hash" ? "#" + full : config.base + full;
}

// A target that is resolved against the current location (`?q=1`, `{ query }`, `sub`, `../x`)
function isLocationRelative(to) {
  if (to != null && typeof to === "object") {
    return to.path === undefined || !String(to.path).startsWith("/");
  }
  return !String(to ?? "").startsWith("/");
}

// Returns the href to put on an <a> for a router target. A relative target depends on where we
// are, so reading it inside an effect subscribes to navigation; absolute targets do not.
export function href(to) {
  const kind = classify(to);
  if (kind === "external") return to;
  if (kind === "unsafe") throw unsafeUrlError("href", to);
  if (isLocationRelative(to)) location.val;
  return toHref(resolve(to));
}

// ---------- programmatic navigation ----------
export function navigate(
  to,
  { replace = false, state: navState = null, scroll = true } = {},
) {
  const kind = classify(to);
  if (kind === "unsafe") throw unsafeUrlError("navigate", to);
  const ssr = getSSRContext();
  if (ssr) {
    if (kind === "external") ssr.redirect ??= to;
    else {
      const target = resolve(to);
      ssr.redirect ??= toHref(target);
      location.val = { ...target, state: null };
    }
    return;
  }
  if (kind === "external") {
    // Not a router location: let the browser load it (state and scroll do not apply)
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

export function setQuery(updates, options = {}) {
  const current = parseQuery(untrack(() => location.val.search));
  const merged = { ...current, ...updates };
  navigate({ query: merged }, { scroll: false, ...options });
}

export const back = () => history.back();
export const forward = () => history.forward();
export const go = (delta) => history.go(delta);

// ---------- path matching ----------
const SCORE = { static: 4, param: 3, optional: 2, wildcard: 1 };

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
      return seg.endsWith("?")
        ? { type: "optional", name: seg.slice(1, -1) }
        : { type: "param", name: seg.slice(1) };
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

  // Walks segments against path parts. An optional segment first tries to take a part, then
  // tries to be skipped, so "/a/:b?/c" matches both "/a/x/c" and "/a/c".
  const walk = (si, pi) => {
    if (si === segments.length) return pi === parts.length;
    const seg = segments[si];
    if (seg.type === "wildcard") {
      // Bare "*" only marks "match the rest" (for nested <Routes>), so it doesn't re-mount the parent
      if (seg.name)
        params[seg.name] = parts.slice(pi).map(safeDecode).join("/");
      return true;
    }
    const part = parts[pi];
    if (seg.type === "optional") {
      if (part !== undefined) {
        params[seg.name] = safeDecode(part);
        if (walk(si + 1, pi + 1)) return true;
        delete params[seg.name];
      }
      return walk(si + 1, pi);
    }
    if (part === undefined) return false;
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

// Returns params for `path` (defaults to the current path) or null if it doesn't match
export function matchPath(pattern, path) {
  return matchCompiled(
    compilePattern(pattern),
    path ?? untrack(() => location.val.path),
  );
}

// A pattern that has ended counts higher than any segment type, so "/users" beats "/users/*" and
// "/posts" beats "/posts/:slug?" when both match the same path
const END = SCORE.static + 1;

function compareScores(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const d = (a[i] ?? END) - (b[i] ?? END);
    if (d !== 0) return d;
  }
  return 0;
}

function normalizeRoutes(routes) {
  const list = Array.isArray(routes)
    ? routes
    : Object.entries(routes).map(([path, value]) =>
        typeof value === "function"
          ? { path, component: value }
          : { path, ...value },
      );
  return list
    .map((route, order) => ({ route, order, ...compilePattern(route.path) }))
    .sort((a, b) => compareScores(b.score, a.score) || a.order - b.order);
}

// Applies the nested base to a redirect target, and carries the current query and hash over to it
// unless the target brings its own (or `keep` is false)
function redirectTarget(to, prefix, keep) {
  const current = untrack(() => location.val);
  if (typeof to === "string") {
    if (isExternal(to)) return to;
    const full = to.startsWith("/") ? prefix + to : to;
    if (!keep) return full;
    const url = new URL(full, "http://router.local" + current.path);
    return (
      url.pathname + (url.search || current.search) + (url.hash || current.hash)
    );
  }
  if (to != null && typeof to === "object") {
    const path =
      typeof to.path === "string" && to.path.startsWith("/")
        ? prefix + to.path
        : to.path;
    if (!keep) return { ...to, path };
    return {
      ...to,
      path,
      query: to.query !== undefined ? to.query : parseQuery(current.search),
      hash: to.hash !== undefined ? to.hash : current.hash,
    };
  }
  return to;
}

// ---------- route data ----------
// One page's data is stored under the route's pattern and the URL, so two <Routes> showing the same
// URL do not share a slot and the server and the browser agree on the key
const dataKey = (route, loc) => `${route.path} ${loc.path}${loc.search}`;

// The result the server sent for this key, if any. In the browser it is used for the first render
// (hydration, including a from-scratch retry) and then dropped, so coming back to the page later
// loads fresh data.
function takeSentData(key) {
  const store = getSSRData()?.routes;
  const hit = store?.[key];
  if (hit !== undefined && !isServer()) {
    queueMicrotask(() => {
      delete store[key];
    });
  }
  if (hit === undefined) return undefined;
  if ("error" in hit) {
    const { message, status } = hit.error;
    return { error: Object.assign(new Error(message), { status }) };
  }
  // Trimmed data is enough for the hydration render, whose markup has what was left out. Any
  // other render (from scratch after a mismatch) needs all of it: load it.
  if (hit.partial && !isHydrating()) return undefined;
  return { data: hit.data };
}

// What loadRouteData stores for a result. The server renders from `data`; JSON.stringify (which
// puts the page data into the page) calls toJSON and so sees the trimmed form.
function sentEntry(data, dehydrate) {
  const entry = { data };
  if (typeof dehydrate === "function") {
    Object.defineProperty(entry, "toJSON", {
      value: () => ({ data: dehydrate(data), partial: true }),
    });
  }
  return entry;
}

// The resource a route component gets as `data`
function createRouteData(route, params) {
  const loc = untrack(() => location.val);
  const initial = takeSentData(dataKey(route, loc));
  const ssr = getSSRContext();
  if (ssr && initial?.error?.status && ssr.status === 200) {
    ssr.status = initial.error.status;
  }
  const resource = asyncState(
    (signal) => {
      // The current query, read without subscribing: reloading is decided below
      const search = untrack(() => location.val.search);
      return route.load({ params, signal, search, query: parseQuery(search) });
    },
    { initial, keepPreviousData: route.keepPreviousData === true },
  );
  if (!isServer()) {
    // Reload when the query string changes, not on a hash or path change (derived only notifies
    // when its value changes). The first run just subscribes: the data is already loading or sent.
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

// Server: runs the loader of the route that `url` matches, before rendering, and returns what goes
// into the page data: { routes: { [key]: { data } | { error: { message, status } } } }. Spread it
// into the `data` you give renderToString(); <Routes> then renders with it and the browser
// hydrates from it. `routes` is the same table the <Routes> uses. Options: `base` (as on
// <Routes base>), `timeout` in ms for the loader's signal (default 5000), `onError(err)`.
export async function loadRouteData(
  routes,
  url,
  { base = "", timeout = 5000, onError = console.error } = {},
) {
  const out = { routes: {} };
  const loc = locationFromUrl(url);
  const rel = loc.outside ? null : stripBase(loc.path, normalizeBase(base));
  if (rel === null) return out;
  for (const entry of normalizeRoutes(routes)) {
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
        signal: AbortSignal.timeout(timeout),
      });
      out.routes[key] = sentEntry(data, route.dehydrate);
    } catch (err) {
      const status = err?.status;
      if (Number.isInteger(status) && status >= 400 && status < 500) {
        out.routes[key] = { error: { message: String(err.message ?? err), status } };
      } else {
        onError(err); // not sent: the page stays pending and the browser loads it
      }
    }
    return out;
  }
  return out;
}

// ---------- components ----------
// routes: { "/path": Component | { component, redirect, load } } or [{ path, component, ... }]
// fallback: component or node rendered when nothing matches
export function Routes({ routes, fallback = null, base = "" }) {
  const compiled = normalizeRoutes(routes);
  const prefix = normalizeBase(base);
  const levels = untrack(() => routeLevels.val);
  // Only a nested <Routes base="..."> inherits params. Resolve its parent from the synchronous
  // render context or the current owner tree (which also works after a lazy route resolves).
  const parent = prefix
    ? (renderingLevel ?? getOwnerRouteLevel() ?? levels[levels.length - 1] ?? null)
    : null;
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
          found.route.keepQuery !== false,
        );
        if (redirectChain < MAX_REDIRECTS) {
          redirectChain++;
          const before = location.val;
          navigate(dest, { replace: true });
          // External targets leave the app; for internal ones an unchanged location means the
          // redirect points at the URL it was triggered from
          if (location.val !== before || isExternal(dest)) return;
          console.error(
            new Error(
              `<Routes>: redirect from "${loc.path}" leads to the same URL; showing the fallback.`,
            ),
          );
        } else {
          console.error(
            new Error(
              `<Routes>: more than ${MAX_REDIRECTS} redirects in a row, last at "${loc.path}". Check for a redirect loop; showing the fallback.`,
            ),
          );
        }
        found = null;
      }
      redirectChain = 0;
      const key = found
        ? compiled.findIndex((e) => e.route === found.route) +
          JSON.stringify(found.params)
        : "";
      if (key === lastKey) return;
      lastKey = key;
      level.params.val = found ? found.params : outerParams;
      current.val = found;
    });
  });

  const fragment = document.createDocumentFragment();
  appendChild(fragment, () => {
    const match = current.val;
    // Route component bodies must not subscribe this effect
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
      // Nothing matched: tell the server so it can answer 404
      const ssr = getSSRContext();
      if (ssr && ssr.status === 200) ssr.status = 404;
      return typeof fallback === "function" ? fallback() : fallback;
    });
  });
  return fragment;
}

const SAFE_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:", "sms:"]);

// "internal": a router target. "external": a URL the browser should follow. "unsafe": a scheme we
// refuse to emit. URL parsing and the script-URL check come from url-cla.js, the same code el()
// uses for every href/src; Link is stricter on top of that and also refuses any scheme outside
// SAFE_SCHEMES (data:, ftp:, app schemes, ...).
function classify(to) {
  if (typeof to !== "string") return "internal";
  if (normalizeUrl(to).startsWith("//")) return "external";
  const scheme = urlScheme(to);
  if (!scheme) return "internal";
  if (isScriptUrl(to)) return "unsafe";
  return SAFE_SCHEMES.has(scheme) ? "external" : "unsafe";
}

const isExternal = (to) => classify(to) !== "internal";

const unsafeUrlError = (fn, to) =>
  new TypeError(
    `${fn}: blocked unsafe URL ${JSON.stringify(to)} (allowed: relative paths, http(s), mailto, tel, sms).`,
  );

const warnedUnsafe = new Set();
function warnUnsafe(to) {
  if (warnedUnsafe.has(to)) return;
  warnedUnsafe.add(to);
  console.warn(
    `Link: blocked unsafe URL ${JSON.stringify(to)} (allowed: relative paths, http(s), mailto, tel, sms).`,
  );
}

export function isActive(to, { exact = false } = {}) {
  if (classify(to) !== "internal") return false;
  const target = resolve(to).path.replace(/\/+$/, "") || "/";
  const loc = location.val;
  if (loc.outside) return false;
  const path = loc.path.replace(/\/+$/, "") || "/";
  if (exact || target === "/") return path === target;
  return path === target || path.startsWith(target + "/");
}

// <Link href="/users/1" replace activeClass="active" exact class="btn">...</Link>
// href may be a string, { path, query, hash }, or a function returning either (reactive).
export function Link(props) {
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
  // `class` and `className` are the same attribute; destructuring both keeps `class` out of
  // `...rest`, where it would be overwritten by the activeClass binding
  const userClass = className ?? classProp;
  const readClass = () =>
    typeof userClass === "function" ? userClass() : userClass;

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
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        isExternal(t) ||
        (rest.target && rest.target !== "_self") ||
        rest.download != null
      ) {
        return;
      }
      event.preventDefault();
      navigate(t, { replace, state: navState, scroll });
    },
  };

  if (activeClass) {
    attrs.className = () => {
      const t = getTo();
      const active = !isExternal(t) && isActive(t, { exact });
      return (
        [readClass(), active && activeClass].filter(Boolean).join(" ") || null
      );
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

// router.query is parsed once per query string; it is shared, so it (and its arrays) are frozen
let queryMemo = { search: null, value: null };
function freezeQuery(query) {
  for (const value of Object.values(query)) {
    if (Array.isArray(value)) Object.freeze(value);
  }
  return Object.freeze(query);
}

// Reactive view of the current location; reading any field subscribes the running effect.
export const router = {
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
  matchPath,
};
