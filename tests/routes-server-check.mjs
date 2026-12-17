// What the page carries for a route with `dehydrate`: the body is in the markup, not in the data.
import fs from "node:fs";
const o = JSON.parse(fs.readFileSync(new URL("./routes-out.json", import.meta.url)));
const d = o["/doc/intro"];
const sent = JSON.stringify(d.data);
const bad = [];
if (!/<p id="body-p">body of intro<\/p>/.test(d.html)) bad.push("the server did not render the body (it must render from all of the data)");
if (sent.includes("body of intro") || sent.includes("filler")) bad.push("the body is in the data sent to the browser");
const entry = d.data.routes["/doc/:slug /doc/intro"];
if (!(entry?.partial === true && entry.data.title === "Doc intro" && entry.data.description === "About intro" && !("html" in entry.data))) bad.push("sent entry is " + JSON.stringify(entry));
if (!d.head.includes('content="About intro"')) bad.push("the head was rendered from the trimmed data");
// A route without dehydrate sends everything, and errors are unchanged
const item = o["/items/7?page=3"].data.routes["/items/:id /items/7?page=3"];
if (item.partial || item.data.name !== "item 7") bad.push("a route without dehydrate changed");
console.log(bad.length ? `FAIL routes (dehydrate): ${bad.join("; ")}` : `PASS routes (dehydrate: the body is in the markup, not in the ${sent.length} bytes of data sent)`);
process.exit(bad.length ? 1 : 0);
