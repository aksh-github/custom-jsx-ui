import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><body></body>");
for (const k of [
  "window",
  "document",
  "Node",
  "DocumentFragment",
  "Element",
  "Comment",
])
  globalThis[k] = dom.window[k];
const { state, flushSync, createRoot } = await import("../src/lib/ui-cla.js");
const { jsx, For } = await import("../src/lib/ui-jsx-cla.js");
const { el } = await import("../src/lib/ui-cla.js");

let fails = 0;
const check = (name, got, want) => {
  const ok = got === want;
  if (!ok) fails++;
  console.log(
    ok ? "PASS" : "FAIL",
    name,
    ok ? "" : `(got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`,
  );
};
const texts = (c) => [...c.children].map((e) => e.textContent).join(",");
const row = (item, index) =>
  jsx("li", { children: () => `${index()}:${item}` });
const mount = (props) => {
  const box = el("div", {});
  createRoot(() => box.append(jsx(For, props)));
  return box;
};
const throwsType = (fn) => {
  try {
    fn();
    return "no throw";
  } catch (e) {
    return e instanceof TypeError ? e.message : "wrong error: " + e;
  }
};

// static plain array
check(
  "plain array renders",
  texts(mount({ each: ["a", "b", "c"], children: row })),
  "0:a,1:b,2:c",
);
check(
  "plain array with by",
  texts(
    mount({
      each: [
        { id: 1, t: "x" },
        { id: 2, t: "y" },
      ],
      by: (o) => o.id,
      children: (o) => jsx("li", { children: o.t }),
    }),
  ),
  "x,y",
);
check(
  "empty plain array renders nothing, no throw",
  texts(mount({ each: [], children: row })),
  "",
);

// existing sources keep working
{
  const items = state(["a", "b"]);
  const box = mount({ each: items, children: row });
  items.val = ["b", "a", "c"];
  flushSync();
  check("state source order+index", texts(box), "0:b,1:a,2:c");
}
{
  const items = state(["a"]);
  const box = mount({
    each: () => items.val.map((s) => s.toUpperCase()),
    children: row,
  });
  items.val = ["a", "b"];
  flushSync();
  check("getter source", texts(box), "0:A,1:B");
}

// misuse is loud, not silent
check(
  "undefined each throws",
  throwsType(() => mount({ each: undefined, children: row })).includes("<For>"),
  true,
);
check(
  "null each throws TypeError",
  throwsType(() => mount({ each: null, children: row })).includes("each"),
  true,
);
check(
  "number each throws",
  throwsType(() => mount({ each: 5, children: row })).includes("each"),
  true,
);
check(
  "object without val throws",
  throwsType(() => mount({ each: { a: 1 }, children: row })).includes("each"),
  true,
);
check(
  "bad children still throws",
  throwsType(() => mount({ each: [], children: "nope" })).includes("children"),
  true,
);

console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
