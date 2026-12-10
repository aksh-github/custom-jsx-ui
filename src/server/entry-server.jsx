import { renderToString, serializeSSRData } from "../lib/ui-server-cla";
import { App } from "./app";

export function render(url, data) {
  const out = renderToString(() => <App />, { url, data });
  return { ...out, dataScript: serializeSSRData(data) };
}
