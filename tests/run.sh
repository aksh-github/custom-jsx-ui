#!/bin/bash
# Builds the test app for server and client, renders on the server, hydrates in jsdom.
set -e
cd "$(dirname "$0")/.."
B="--bundle --format=esm --jsx=automatic --jsx-import-source=ui-jsx --alias:ui-jsx/jsx-runtime=./src/lib/ui-jsx-cla.js --alias:@dom-lib=./src/lib/ui-cla.js --alias:@dom-router=./src/lib/router-cla.js --alias:@dom-async=./src/lib/async-state-cla.js --alias:@dom-head=./src/lib/head-cla.js --alias:@dom-html=./src/lib/html-cla.js --alias:@dom-context=./src/lib/context-cla.js --alias:@dom-server=./src/lib/ui-server-cla.js --loader:.js=jsx --log-level=error"
npx esbuild tests/entry-server.jsx $B --platform=node --packages=external --outfile=tests/build/server.mjs
npx esbuild tests/entry-client.jsx $B --platform=neutral --outfile=tests/build/client.mjs
node tests/build/server.mjs 2>/dev/null
node -e '
const o=require("./tests/out.json"); const bad=[];
const eq=(n,a,b)=>{ if(a!==b) bad.push(n+": "+a+" != "+b) };
eq("loader calls on server", o.loaderCallsOnServer, 0);
eq("/old status", o["/old"].status, 302); eq("/old redirect", o["/old"].redirect, "/users/9");
eq("/nope status", o["/nope"].status, 404); eq("/ status", o["/"].status, 200);
eq("lazy shows fallback on server", /lzfb/.test(o["/lazy"].html) && !/id="lz"/.test(o["/lazy"].html), true);
if(bad.length){console.log("FAIL server: "+bad.join("; "));process.exit(1)} console.log("PASS server render")'
status=0
for u in / "/users/7?x=1" /nope /lazy; do node tests/client-test.mjs "$u" hydrate 2>/dev/null || status=1; done
node tests/client-test.mjs / tamper 2>/dev/null || status=1
# HTML island (html-cla.js)
npx esbuild tests/html-entry-server.jsx $B --platform=node --packages=external --outfile=tests/build/html-server.mjs
npx esbuild tests/html-entry-client.jsx $B --platform=neutral --outfile=tests/build/html-client.mjs
node tests/build/html-server.mjs
node -e '
const h=require("./tests/html-out.json").html; const bad=[];
if(!/<article[^>]*id="post"[^>]*><h1 id="t">Title<\/h1>/.test(h)) bad.push("island content missing from server html");
if(/<h1[^>]*data-hk/.test(h)) bad.push("island children were stamped");
if(!/<article[^>]*data-html/.test(h)) bad.push("island element is not marked");
if(bad.length){console.log("FAIL html server: "+bad.join("; "));process.exit(1)} console.log("PASS html server render")' || status=1
node tests/html-test.mjs client 2>/dev/null || status=1
node tests/html-test.mjs hydrate 2>/dev/null || status=1
cmp -s tests/html-dom-client.txt tests/html-dom-hydrate.txt && echo "PASS html hydrated DOM == client-only DOM" || { echo "FAIL html DOM differs"; status=1; }
# <Head> (head-cla.js)
npx esbuild tests/head-entry-server.jsx $B --platform=node --packages=external --outfile=tests/build/head-server.mjs
npx esbuild tests/head-entry-client.jsx $B --platform=neutral --outfile=tests/build/head-client.mjs
node tests/build/head-server.mjs
node -e '
const h=require("./tests/head-out.json").head; const bad=[]; const has=(s,n)=>{ if(!h.includes(s)) bad.push(n) }; const not=(s,n)=>{ if(h.includes(s)) bad.push(n) };
has("<title>Reactive | Site</title>","title with template (page wins over app title)");
has("content=\"Say &quot;hi&quot; &amp; &lt;b&gt;bye&lt;/b&gt;\"","description escaped");
not("Default desc","page description replaces the app one (one description tag)");
has("og:type","app tag kept"); has("rel=\"canonical\" href=\"https://x.test/page\"","page canonical wins");
not("https://x.test/\"","app canonical replaced");
not("onload","event handler attribute dropped"); not("bad name","invalid attribute name dropped"); not("javascript:","script URL dropped");
not("</script><script>","json-ld cannot break out of its script"); has("\\u003c/script>","json-ld escaped");
if((h.match(/<title>/g)||[]).length!==1) bad.push("exactly one title");
if(bad.length){console.log("FAIL head (server): "+bad.join("; "));process.exit(1)} console.log("PASS head (server)")' || status=1
node tests/head-test.mjs 2>/dev/null || status=1
# Route loaders (router-cla.js)
npx esbuild tests/routes-entry-server.jsx $B --platform=node --packages=external --outfile=tests/build/routes-server.mjs
npx esbuild tests/routes-entry-client.jsx $B --platform=neutral --outfile=tests/build/routes-client.mjs
node tests/build/routes-server.mjs
node -e '
const o=require("./tests/routes-out.json"); const bad=[]; const eq=(n,a,b)=>{ if(JSON.stringify(a)!==JSON.stringify(b)) bad.push(n+": "+JSON.stringify(a)+" != "+JSON.stringify(b)) };
const item=o["/items/7?page=3"];
eq("item key and data", item.data, {routes:{"/items/:id /items/7?page=3":{data:{id:"7",name:"item 7",page:"3"}}}});
eq("item rendered with the data", /<h1[^>]*>item 7<\/h1>/.test(item.html)&&!item.html.includes("loading item"), true);
eq("loader ran once before render, never during it", [item.loadCalls,item.renderCalls], [1,0]);
const nf=o["/items/404"]; eq("4xx error is sent", nf.data.routes["/items/:id /items/404"], {error:{message:"no such item",status:404}});
eq("4xx error becomes the status", nf.status, 404); eq("error rendered", nf.html.includes("404: no such item"), true);
const bo=o["/items/500"]; eq("other failures are not sent", bo.data, {routes:{}}); eq("page is pending, status 200", [bo.html.includes("loading item"), bo.status], [true,200]);
eq("static route: no data, no loader call", [o["/"].data, o["/"].loadCalls], [{routes:{}},0]);
eq("redirect route: 302, nothing loaded", [o["/old"].status,o["/old"].redirect,o["/old"].data,o["/old"].loadCalls], [302,"/items/1",{routes:{}},0]);
eq("no match: 404 and nothing loaded", [o["/missing"].status,o["/missing"].data], [404,{routes:{}}]);
eq("slow loader awaited", o["/slow"].html.includes("slow done"), true);
eq("query reaches the loader", o["/list?page=1"].html.includes("page 1"), true);
eq("base option", Object.keys(o.__base.routes), ["/items/:id /docs/items/3"]);
eq("outside base: nothing", o.__outside, {routes:{}});
if(bad.length){console.log("FAIL routes (server): "+bad.join("; "));process.exit(1)} console.log("PASS routes (server)")' || status=1
for u in "/" "/items/7?page=3" "/items/404" "/items/500" "/list?page=1" "/doc/intro"; do node tests/routes-test.mjs "$u" 2>/dev/null || status=1; done
node tests/routes-test.mjs "/doc/intro" tamper 2>/dev/null || status=1
node tests/routes-server-check.mjs || status=1
# Context (context-cla.js)
npx esbuild tests/context-entry-server.jsx $B --platform=node --packages=external --outfile=tests/build/context-server.mjs
npx esbuild tests/context-entry-client.jsx $B --platform=neutral --outfile=tests/build/context-client.mjs
node tests/build/context-server.mjs || { echo "FAIL context (server render threw)"; status=1; }
node tests/context-server-check.mjs || status=1
node tests/context-test.mjs 2>/dev/null || status=1
# The guide's examples (docs/examples)
npx esbuild tests/guide-entry.jsx $B --platform=neutral --outfile=tests/build/guide-client.mjs
npx esbuild tests/guide-ssr-server.jsx $B --platform=node --packages=external --outfile=tests/build/guide-ssr-server.mjs
npx esbuild docs/examples/ssr/entry-client.jsx $B --platform=neutral --outfile=tests/build/guide-ssr-client.mjs
node tests/build/guide-ssr-server.mjs
for ex in counter todo form lifecycle fetch router nested context head ssr; do node tests/guide-test.mjs $ex 2>/dev/null || status=1; done
node tests/guide-check.mjs || status=1
exit $status
