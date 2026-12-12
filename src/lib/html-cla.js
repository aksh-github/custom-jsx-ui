// HTML island: one element whose content is a string of HTML (a rendered markdown post, a CMS
// field, ...). The string is parsed by the browser (or the server DOM) and the result is not
// managed by the lib: no bindings inside it, no ids, no per-node work during hydration.
//
//   <StaticIsland tag="article" class="prose" html={post.html} />          static
//   <StaticIsland html={() => post.val.html} />                            reactive: replaced on change
//
// Props are the element's own (class, id, onClick, ...); `tag` defaults to "div". Event handlers
// on the island itself work as event delegation for what is inside it. `ref` is called after the
// content is in place, so it can post-process it (highlighting, heading anchors, ...).
//
// Independent of SSR: client-only rendering, server rendering and hydration all use it the same
// way. During hydration the content already in the markup is kept as is and is not even visited
// (a change that happened between build and load is not detected; the next reactive change
// replaces it).
//
// `html` must be trusted. Unlike attributes set through el(), it is not URL-checked, and markup
// such as <img onerror=...> runs script. Sanitize anything a visitor can write.
import { el, effect, isServer } from "./ui-cla";

export function StaticIsland({ html, tag = "div", ref, children, ...props }) {
  // `ref` is applied here, after the content exists, not by el(). In server output the element
  // carries `data-html`, which tells hydration not to look inside it.
  const element = el(tag, isServer() ? { ...props, "data-html": true } : props);

  // An element that already has content was claimed from server markup: leave that content alone
  let adopted = element.firstChild !== null;
  if (adopted) element.removeAttribute("data-html");
  const write = (value) => {
    if (adopted) {
      adopted = false;
      return;
    }
    element.innerHTML = value == null ? "" : String(value);
  };

  if (typeof html === "function") effect(() => write(html()));
  else write(html);

  if (!isServer()) {
    if (typeof ref === "function") ref(element);
    else if (ref && typeof ref === "object") ref.current = element;
  }
  return element;
}
