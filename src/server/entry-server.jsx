import { renderToString, serializeSSRData } from "@dom-server";
import { loadRouteData } from "@dom-router";
import { App } from "./App";
import { routes } from "./routes";

// Called by server.js before render(): runs the loader of the route that `url` matches. The result
// ({ routes: { ... } }) is merged into the page data, so <Routes> renders with it and the browser
// hydrates from it without loading it again.
export const load = (url) => loadRouteData(routes, url);

export function render(url, data) {
  const { html, head, redirect, status } = renderToString(() => <App />, { url, data });
  return { html, head, redirect, status, dataScript: serializeSSRData(data) };
}
