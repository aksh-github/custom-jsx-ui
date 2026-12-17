// Server side of the context test: values per scope, and per-request isolation.
import fs from "node:fs";
const o = JSON.parse(fs.readFileSync(new URL("./context-out.json", import.meta.url)));
const bad = [];
const val = (html, id) => (html.replace(/<!--.*?-->/g, "").match(new RegExp(`id="${id}"[^>]*>([^<]*)<`)) || [])[1];
const expected = { outside: "light", inside: "dark", nested: "blue", "after-nested": "dark", sib1: "one", sib2: "two", reactive: "dark", "in-route": "r", probe: "scoped" };
for (const who of ["alice", "bob", "none"]) {
  for (const [id, v] of Object.entries(expected)) {
    if (val(o[who].html, id) !== v) bad.push(`${who} ${id} = ${val(o[who].html, id)} (want ${v})`);
  }
}
const users = { alice: "alice", bob: "bob", none: "guest" };
for (const [who, u] of Object.entries(users)) {
  if (val(o[who].html, "two-contexts") !== u) bad.push(`request ${who} saw ${val(o[who].html, "two-contexts")} (want ${u}): per-request isolation`);
}
if (o.alice.html.includes("bob") || o.bob.html.includes("alice")) bad.push("a user leaked into another request");
console.log(bad.length ? `FAIL context (server): ${bad.join("; ")}` : "PASS context (server, per-request values)");
process.exit(bad.length ? 1 : 0);
