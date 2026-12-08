import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", {
  url: "http://localhost/parents/parent-7/child/post-3",
});
for (const key of [
  "window",
  "document",
  "history",
  "Node",
  "DocumentFragment",
  "Element",
  "Comment",
]) {
  globalThis[key] = dom.window[key];
}

const { createServer } = await import("vite");
const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
});
let dispose;

try {
  const { createRoot, lazy } = await vite.ssrLoadModule("/src/lib/ui-cla.js");
  const { jsx } = await vite.ssrLoadModule("/src/lib/ui-jsx-cla.js");
  const { Routes } = await vite.ssrLoadModule("/src/lib/router-cla.js");
  let receivedParentParams;
  let receivedNestedParams;

  function LazyParent({ params }) {
    receivedParentParams = params;
    return jsx(Routes, {
      base: `/parents/${params.parentId}`,
      routes: {
        "/child/:childId": ({ params: nestedParams }) => {
          receivedNestedParams = nestedParams;
          return jsx("p", { children: "loaded" });
        },
      },
    });
  }

  const LazyRoute = lazy(() => Promise.resolve({ default: LazyParent }));
  const root = document.createElement("main");
  dispose = createRoot(() => {
    root.append(
      jsx(Routes, {
        routes: { "/parents/:parentId/*": LazyRoute },
      }),
      jsx(Routes, {
        routes: { "/parents/:otherId/*": () => null },
      }),
    );
  });

  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(receivedParentParams.parentId, "parent-7");
  assert.deepEqual(receivedNestedParams, {
    parentId: "parent-7",
    childId: "post-3",
  });
  console.log("lazy route params test passed");
} finally {
  dispose?.();
  await vite.close();
  dom.window.close();
}
