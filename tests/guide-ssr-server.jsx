import { render } from "../docs/examples/ssr/entry-server.jsx";
import fs from "node:fs";
fs.writeFileSync("tests/guide-ssr-out.json", JSON.stringify(render("/", { user: "alice" })));
