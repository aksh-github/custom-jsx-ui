import { renderToString, serializeSSRData } from "@dom-server";
import { App } from "./app";

export function render(url, data) {
  const { html, head, redirect, status } = renderToString(() => <App data={data} />, { url, data });
  return { html, head, redirect, status, dataScript: serializeSSRData(data) };
}
