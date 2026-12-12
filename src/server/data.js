// Data access for the demo blog (https://jsonplaceholder.typicode.com). The route table
// (routes.jsx) says which loader each page uses; nothing here knows about URLs.
import { getSSRData } from "@dom-lib";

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

// The data the server sent with the page (see server.js): origin, renderedAt, route data
export const pageData = () => getSSRData() ?? {};

// The site's origin, for absolute URLs (canonical, og:url): sent by the server, else the browser's
export const siteOrigin = () =>
  pageData().origin ?? (typeof location === "undefined" ? "" : location.origin);

// A one-line summary of a text for <meta name="description">
export const summary = (text, max = 160) =>
  String(text).replace(/\s+/g, " ").trim().slice(0, max);

// API text is untrusted: escape it before it goes through <StaticIsland>
export const toHtml = (text) =>
  String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\n/g, "<br>");
