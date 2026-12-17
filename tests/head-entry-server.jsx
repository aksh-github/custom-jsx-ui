import { renderToString } from "../src/lib/ui-server-cla";
import { App } from "./head-app.jsx";
import fs from "node:fs";
fs.writeFileSync("tests/head-out.json", JSON.stringify(renderToString(() => <App />, { url: "/" })));
