import { renderToString } from "../src/lib/ui-server-cla";
import { App } from "./context-app.jsx";
import fs from "node:fs";
// Three requests in a row, each with its own user: nothing may leak from one to the next
const out = {};
for (const [name, data] of [["alice", { user: "alice" }], ["bob", { user: "bob" }], ["none", undefined]]) {
  out[name] = renderToString(() => <App />, { url: "/", data });
}
fs.writeFileSync("tests/context-out.json", JSON.stringify(out));
