// Builds docs/AI-GUIDE.md from docs/ai-guide.template.md: every line `<!--include path-->` is replaced by
// the file's content in a fenced code block, so the guide's examples are the tested files themselves.
//   node docs/build-ai-guide.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LANG = { ".jsx": "jsx", ".js": "js", ".mjs": "js", ".html": "html", ".json": "json" };

export function build() {
  const template = fs.readFileSync(path.join(root, "docs/ai-guide.template.md"), "utf8");
  return template.replace(/^<!--include (\S+)-->$/gm, (_, file) => {
    const body = fs.readFileSync(path.join(root, file), "utf8").replace(/\s+$/, "");
    return "```" + (LANG[path.extname(file)] ?? "") + "\n" + body + "\n```";
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(path.join(root, "docs/AI-GUIDE.md"), build());
  console.log("docs/AI-GUIDE.md written");
}
