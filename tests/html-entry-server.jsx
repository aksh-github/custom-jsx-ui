import { renderToString } from "../src/lib/ui-server-cla";
import { App } from "./html-app.jsx";
import fs from "node:fs";
fs.writeFileSync("tests/html-out.json", JSON.stringify(renderToString(() => <App />, { url: "/" })));
