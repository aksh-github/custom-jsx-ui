// Data access for the demo blog (https://jsonplaceholder.typicode.com).
//
// Pages are rendered with data the server fetched before rendering (see load() in
// entry-server.jsx), so the first HTML already contains the content and hydration starts from the
// same values. When a page is reached by client-side navigation instead, nothing came with the
// page and the component loads its data in the browser with asyncState.
import { getSSRData } from "@dom-lib";
import { asyncState } from "@dom-async";

// `API_URL` overrides the base on the server (tests, a local mirror); the browser uses the default
const API =
  globalThis.process?.env?.API_URL ?? "https://jsonplaceholder.typicode.com";

async function getJson(path, signal) {
  const res = await fetch(API + path, { signal });
  if (!res.ok)
    throw Object.assign(new Error(`${res.status} ${path}`), {
      status: res.status,
    });
  return res.json();
}

export const fetchPosts = (signal) => getJson("/posts?_limit=10", signal);

export const fetchPost = async (id, signal) => {
  const [post, comments] = await Promise.all([
    getJson(`/posts/${id}`, signal),
    getJson(`/posts/${id}/comments`, signal),
  ]);
  return { post, comments };
};

// Used by the server, once per request, before render(). The result is passed to render() as `data`
// and travels to the browser in the page. Missing data is not an error: the page then renders its
// loading state and the browser fetches it.
export async function loadForUrl(url) {
  const path = new URL(url, "http://localhost").pathname;
  const signal = AbortSignal.timeout(5000);
  try {
    if (path === "/") return { posts: await fetchPosts(signal) };
    const m = path.match(/^\/posts\/(\d+)$/);
    if (m) return await fetchPost(m[1], signal);
  } catch (err) {
    if (err.status === 404) return { missing: path.split("/").pop() };
    console.error(
      `data for ${path} not loaded (${err.message}); the browser will load it`,
    );
  }
  return {};
}

// Data that came with the page, if it is this page's data
export const pageData = () => getSSRData() ?? {};

// A resource for <AsyncView>: ready right away when the page came with its data, else loaded in the
// browser (on the server asyncState stays pending and never calls the loader).
export function resource(initial, loader) {
  if (initial !== undefined) {
    const result = {
      status: "ready",
      data: initial,
      error: null,
      done: true,
      stale: false,
    };
    return { val: result, refetch() {} };
  }
  return asyncState(loader);
}

// The site's origin, for absolute URLs (canonical, og:url): sent by the server, else the browser's
export const siteOrigin = () =>
  pageData().origin ?? (typeof location === "undefined" ? "" : location.origin);

// A one-line summary of a text for <meta name="description">
export const summary = (text, max = 160) =>
  String(text).replace(/\s+/g, " ").trim().slice(0, max);

// API text is untrusted: escape it before it goes through <Html>
export const toHtml = (text) =>
  String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\n/g, "<br>");
