import { renderToString, serializeSSRData } from "@dom-server";
import { App } from "./App";
export { loadForUrl as load } from "./data";

export function render(url, data) {
  const { html, head, redirect, status } = renderToString(() => <App />, {
    url,
    data,
  });
  return { html, head, redirect, status, dataScript: serializeSSRData(data) };
}
