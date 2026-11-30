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
//       "/old": { redirect: "/" },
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
//   navigate({ query: { page: 3 } });            // same path, new query
//   setQuery({ page: 2, sort: null });           // merge into current query (null removes)
//   back(); forward(); go(-2);
//
//   router.path / router.query / router.params / router.hash are reactive:
//   <p>{() => `Page ${router.query.page ?? 1}`}</p>
//
// Routes are ranked by specificity (static > :param > :param? > *), ties keep declaration order.
// A route component is re-mounted when its route or params change; query/hash changes do not
// re-mount it, so read router.query reactively. Nested <Routes base="/users"> match the rest of
// the path below `base` (the parent route should end in "/*").
import { state, effect, untrack, appendChild, el, onCleanup } from "./ui-cla";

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

function readLocation() {
  const { pathname, search, hash } = window.location;
  if (config.mode === "hash") {
    const url = new URL(hash.slice(1) || "/", "http://router.local");
    return {
      path: url.pathname,
      search: url.search,
      hash: url.hash,
      state: history.state,
    };
  }
  // Outside the base path, keep the raw pathname (routes are base-relative, so it won't match)
  const path = stripBase(pathname, config.base) ?? pathname;
  return { path, search, hash, state: history.state };
}

const toKey = (loc) => loc.path + loc.search + loc.hash;

const location = state(readLocation());
// Mounted <Routes> instances, outermost first; router.params reads the innermost one
const routeLevels = state([]);
const readParams = () => {
  const levels = routeLevels.val;
  return levels.length ? levels[levels.length - 1].params.val : {};
};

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
    const hash =
      to.hash !== undefined
        ? to.hash && (to.hash.startsWith("#") ? to.hash : "#" + to.hash)
        : url.hash;
    return { path: url.pathname, search, hash };
  }

  const url = new URL(String(to ?? ""), baseUrl);
  return { path: url.pathname, search: url.search, hash: url.hash };
}

function toHref(loc) {
  const full = loc.path + loc.search + loc.hash;
  return config.mode === "hash" ? "#" + full : config.base + full;
}

// Returns the href to put on an <a> for a router target
export function href(to) {
  return toHref(resolve(to));
}

// ---------- programmatic navigation ----------
export function navigate(
  to,
  { replace = false, state: navState = null, scroll = true } = {},
) {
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
  const params = {};
  let i = 0;
  for (const seg of compiled.segments) {
    if (seg.type === "wildcard") {
      // Bare "*" only marks "match the rest" (for nested <Routes>), so it doesn't re-mount the parent
      if (seg.name) params[seg.name] = parts.slice(i).map(safeDecode).join("/");
      return params;
    }
    const part = parts[i];
    if (part === undefined) {
      if (seg.type === "optional") continue;
      return null;
    }
    if (seg.type === "static") {
      if (safeDecode(part) !== seg.value) return null;
    } else {
      params[seg.name] = safeDecode(part);
    }
    i++;
  }
  return i === parts.length ? params : null;
}

// Returns params for `path` (defaults to the current path) or null if it doesn't match
export function matchPath(pattern, path) {
  return matchCompiled(
    compilePattern(pattern),
    path ?? untrack(() => location.val.path),
  );
}

function compareScores(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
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

// ---------- components ----------
// routes: { "/path": Component | { component, redirect } } or [{ path, component, redirect }]
// fallback: component or node rendered when nothing matches
export function Routes({ routes, fallback = null, base = "" }) {
  const compiled = normalizeRoutes(routes);
  const prefix = normalizeBase(base);
  const outerParams = untrack(readParams);
  const level = { params: state(outerParams) };
  routeLevels.val = [...untrack(() => routeLevels.val), level];
  onCleanup(() => {
    routeLevels.val = untrack(() => routeLevels.val).filter((l) => l !== level);
  });
  const current = state(null);
  let lastKey;

  effect(() => {
    const rel = stripBase(location.val.path, prefix);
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
        navigate(
          typeof to === "string" && to.startsWith("/") ? prefix + to : to,
          {
            replace: true,
          },
        );
        return;
      }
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

  const start = document.createComment("routes");
  const end = document.createComment("/routes");
  const fragment = document.createDocumentFragment();
  fragment.append(start);
  appendChild(fragment, () => {
    const match = current.val;
    // Route component bodies must not subscribe this effect
    return untrack(() => {
      if (match?.route.component)
        return match.route.component({ params: match.params });
      if (match) return null;
      return typeof fallback === "function" ? fallback() : fallback;
    });
  });
  fragment.append(end);
  onCleanup(() => {
    start.remove();
    end.remove();
  });
  return fragment;
}

function isExternal(to) {
  return (
    typeof to === "string" &&
    (/^[a-z][a-z\d+.-]*:/i.test(to) || to.startsWith("//"))
  );
}

export function isActive(to, { exact = false } = {}) {
  const target = resolve(to).path.replace(/\/+$/, "") || "/";
  const path = location.val.path.replace(/\/+$/, "") || "/";
  if (exact || target === "/") return path === target;
  return path === target || path.startsWith(target + "/");
}

// <Link href="/users/1" replace activeClass="active" exact>...</Link>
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
    children,
    onClick,
    ref,
    ...rest
  } = props;

  const getTo = typeof to === "function" ? to : () => to;
  const userClass = className;
  const readClass = () =>
    typeof userClass === "function" ? userClass() : userClass;

  const attrs = {
    ...rest,
    href: () => {
      const t = getTo();
      return isExternal(t) ? t : href(t);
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

// Reactive view of the current location; reading any field subscribes the running effect.
export const router = {
  get path() {
    return location.val.path;
  },
  get query() {
    return parseQuery(location.val.search);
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
