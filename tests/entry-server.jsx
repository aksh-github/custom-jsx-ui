import { renderToString } from "../src/lib/ui-server-cla";
import { App, calls } from "./app.jsx";
import fs from "node:fs";
const out = {};
for (const url of ["/", "/users/7?x=1", "/old", "/nope", "/lazy"]) out[url] = renderToString(() => <App />, { url });
out.loaderCallsOnServer = calls.loader;
fs.writeFileSync("tests/out.json", JSON.stringify(out, null, 1));
