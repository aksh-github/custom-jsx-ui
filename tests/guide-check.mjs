// The AI guide: up to date with its template and the files it includes, and every jsx/js code block
// in it is valid syntax (blocks that are notes use the `text` language).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { build } from "../docs/build-ai-guide.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bad = [];
const expected = build();
const actual = fs.readFileSync(path.join(root, "docs/AI-GUIDE.md"), "utf8");
if (expected !== actual) bad.push("docs/AI-GUIDE.md is out of date: run `node docs/build-ai-guide.mjs`");

let blocks = 0;
for (const m of actual.matchAll(/```(jsx|js)\n([\s\S]*?)\n```/g)) {
  blocks++;
  try {
    transformSync(m[2], { loader: "jsx", jsx: "automatic", format: "esm" });
  } catch (e) {
    bad.push(`a ${m[1]} block does not parse (starts "${m[2].split("\n")[0].slice(0, 50)}"): ${e.message.split("\n")[0]}`);
  }
}
console.log(bad.length ? `FAIL guide document: ${bad.join("; ")}` : `PASS guide document (up to date, ${blocks} code blocks parse, ${actual.split("\n").length} lines)`);
process.exit(bad.length ? 1 : 0);
