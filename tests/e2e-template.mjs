// The page template is filled without expanding "$&" / "$'" in the content, and nothing is left unfilled.
// Usage: node tests/e2e-template.mjs <serverPort>
const html = await (await fetch(`http://localhost:${process.argv[2]}/posts/2`)).text();
const fails = [];
if (/<!--ssr-[a-z]+-->/.test(html)) fails.push("template markers left in the page");
if (/>undefined</.test(html) || /\bundefined\s*<\/head>/.test(html)) fails.push("the text 'undefined' was written into the page");
if (!html.includes("<title>price $&amp; and $' tricks · Posts blog</title>")) fails.push("title with $ patterns was altered");
if ((html.match(/<h1[^>]*>price \$&amp; and \$' tricks<\/h1>/g) || []).length !== 1) fails.push("heading with $ patterns was altered");
console.log(fails.length ? `FAIL template: ${fails.join("; ")}` : "PASS template ($ patterns in content survive)");
process.exit(fails.length ? 1 : 0);
