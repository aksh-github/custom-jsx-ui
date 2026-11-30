// JSX runtime for ui.js.
//
// Automatic runtime (React 17+ style): set the JSX import source to this module
// (see vite.config.js) and write JSX without importing anything.
//
// Reactivity works by passing a function to make something reactive.
//   <p>{() => `Count: ${count.val}`}</p>
//   <button disabled={() => count.val <= 0} onClick={() => count.val--}>-</button>
//
// SVG: SVG-only tags (<svg>, <path>, <linearGradient>...) are created in the SVG namespace
// automatically, and React-style camelCase attributes (strokeWidth, xlinkHref) are accepted.
// Tags shared with HTML (a, title, style, script) need xmlns={SVG_NS}.
import { el, appendChild, untrack, list } from "./ui-cla";

export function Fragment(props) {
  const fragment = document.createDocumentFragment();
  appendChild(fragment, props?.children);
  return fragment;
}

function createElement(type, props) {
  props = props ?? {};

  if (typeof type === "function") {
    // Component bodies run once; state reads inside them must not subscribe the parent effect
    return untrack(() => type(props));
  }

  return el(type, props);
}

// Automatic runtime entry points (props.children already set by the compiler)
export function jsx(type, props, key) {
  return createElement(type, props);
}
export { jsx as jsxs, jsx as jsxDEV };
