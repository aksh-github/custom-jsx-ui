import type { Child, Component, IntrinsicElementMap } from "./jsx";

export declare namespace JSX {
  /**
   * `any` on purpose: a tag yields a DOM node, but a component may yield a string,
   * a fragment, a function (reactive region) or null.
   */
  type Element = any;
  type ElementType = keyof IntrinsicElements | Component<any>;
  interface ElementChildrenAttribute { children: {}; }
  interface IntrinsicAttributes { key?: string | number; }
  type IntrinsicElements = IntrinsicElementMap;
}

export declare function Fragment(props: { children?: Child }): DocumentFragment;
export declare function jsx(type: string | Component<any>, props: object | null, key?: unknown): JSX.Element;
export declare const jsxs: typeof jsx;
export declare const jsxDEV: typeof jsx;
