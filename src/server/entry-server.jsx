import { renderToString, serializeSSRData } from "../lib/ui-server-cla";
import { App } from "./App";
export { loadForUrl as load } from "./data";

export function render(url, data) {
  const { html, redirect, status } = renderToString(() => <App />, {
    url,
    data,
  });
  return { html, redirect, status, dataScript: serializeSSRData(data) };
}
