import type {
  Child,
  Component,
  DOMAttributes,
  HTMLAttributes,
  HTMLProps,
  MaybeReactive,
  Ref,
  SVGAttributes,
} from "./jsx";

export type {
  Child,
  Component,
  MaybeReactive,
  Ref,
  EventHandler,
  StyleObject,
  DOMAttributes,
  HTMLAttributes,
  HTMLProps,
  SVGAttributes,
} from "./jsx";

// ---------- reactivity ----------
export interface State<T> {
  val: T;
}
export interface ReadonlyState<T> {
  readonly val: T;
}
export interface RootOptions {
  onError?: (error: unknown) => void;
}

export function state<T>(initialValue: T): State<T>;
export function state<T = undefined>(): State<T | undefined>;
export function derived<T>(fn: () => T): ReadonlyState<T>;
/** Runs now and again when what it read changes. Returns a disposer. */
export function effect(fn: () => void): () => void;
export function untrack<T>(fn: () => T): T;
export function flushSync(): void;
/** Detached scope. With onError, a handled throw from `fn` yields undefined. */
export function createRoot<T>(fn: (dispose: () => void) => T): T;
export function createRoot<T>(
  fn: (dispose: () => void) => T,
  options: RootOptions,
): T | undefined;
export function onCleanup(fn: () => void): void;

// ---------- scopes and environment ----------
declare const OWNER: unique symbol;
/** Opaque handle to a reactive scope (component, effect, root). */
export interface Owner {
  readonly [OWNER]: true;
}
/** The current scope, or null outside any component, effect or root. */
export function getOwner(): Owner | null;
/** Runs `fn` untracked inside `owner`, so what it creates is disposed with that owner. */
export function runWithOwner<T>(owner: Owner | null, fn: () => T): T;
/** True only while renderToString runs: false in the browser and during hydration. */
export function isServer(): boolean;
/** Server: the `data` given to renderToString. Browser: window.__SSR_DATA__ (undefined if absent). */
export function getSSRData<T = unknown>(): T | undefined;
/** Client only. A returned function runs on cleanup. */
export function onMount(fn: () => void | (() => void)): void;

// ---------- DOM ----------
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: HTMLProps<K> | null,
): HTMLElementTagNameMap[K];
export function el<
  K extends Exclude<keyof SVGElementTagNameMap, keyof HTMLElementTagNameMap>,
>(
  tag: K,
  props?: SVGAttributes<SVGElementTagNameMap[K]> | null,
): SVGElementTagNameMap[K];
export function el(
  tag: string,
  props?: (DOMAttributes<Element> & Record<string, unknown>) | null,
): Element;
export function appendChild(
  parent: Element | DocumentFragment,
  child: Child,
): void;
export function hydrate(
  container: Element | DocumentFragment,
  render: () => Child,
): () => void;
export function hydrate(
  container: Element | DocumentFragment,
  render: () => Child,
  options: RootOptions,
): (() => void) | undefined;

// ---------- lists ----------
/** `index` is an accessor: call index(). Rows re-render when the item object changes identity. */
export type RenderItem<T> = (item: T, index: () => number) => Child;
export function list<T>(
  items: ReadonlyState<readonly T[] | null | undefined>,
  keyFn: (item: T, index: number) => unknown,
  renderItem: RenderItem<T>,
): DocumentFragment;

export interface ForProps<T> {
  each:
    | readonly T[]
    | ReadonlyState<readonly T[] | null | undefined>
    | (() => readonly T[] | null | undefined);
  by?: (item: T, index: number) => unknown;
  fallback?: Child;
  children: RenderItem<T>;
}
export function For<T>(props: ForProps<T>): DocumentFragment;

// ---------- lazy ----------
export interface LazyOptions<P> {
  fallback?: Child | ((props: P) => Child);
  error?: ((error: unknown, retry: () => void) => Child) | null;
  delay?: number;
  exportName?: string;
}
export type LazyComponent<P> = ((props: P) => Child) & {
  preload(): Promise<Component<P> | null>;
};
export function lazy<P = {}>(
  loader: () => Promise<Component<P> | { default: Component<P> }>,
  options?: LazyOptions<P>,
): LazyComponent<P>;
export function lazy<K extends string, P = {}>(
  loader: () => Promise<Record<K, Component<P>>>,
  options: LazyOptions<P> & { exportName: K },
): LazyComponent<P>;

// ---------- async ----------
export type AsyncResult<T, I = undefined> =
  | { status: "pending"; data: I; error: null; done: false; stale: false }
  | { status: "ready"; data: T; error: null; done: boolean; stale: boolean }
  | { status: "error"; data: T | I; error: unknown; done: true; stale: false };

export interface AsyncResource<T, I = undefined> {
  readonly val: AsyncResult<T, I>;
  refetch(): void;
}

export interface AsyncStateOptions<T, I> {
  initialValue?: I;
  keepPreviousData?: boolean;
  initial?: { data: T } | { error: unknown };
}

/** Stream: `data` can be initialValue if the stream ends without yielding. */
export function asyncState<T, I = undefined>(
  loader: (signal: AbortSignal) => AsyncIterable<T>,
  options?: AsyncStateOptions<T, I>,
): AsyncResource<T | I, I>;
export function asyncState<T, I = undefined>(
  loader: (signal: AbortSignal) => PromiseLike<T>,
  options?: AsyncStateOptions<T, I>,
): AsyncResource<T, I>;

export function AsyncView<T, I = undefined>(props: {
  resource: AsyncResource<T, I>;
  stable?: false;
  delay?: number;
  pending?: Child;
  failed?: Child | ((error: unknown, result: AsyncResult<T, I>) => Child);
  children: (data: T, result: AsyncResult<T, I>) => Child;
}): () => Child;
export function AsyncView<T, I = undefined>(props: {
  resource: AsyncResource<T, I>;
  stable: true;
  delay?: number;
  pending?: Child;
  failed?:
    | Child
    | ((
        error: ReadonlyState<unknown>,
        result: ReadonlyState<AsyncResult<T, I>>,
      ) => Child);
  children: (
    data: ReadonlyState<T>,
    result: ReadonlyState<AsyncResult<T, I>>,
  ) => Child;
}): () => Child;

// ---------- context ----------
export interface Context<T> {
  readonly hasDefault: boolean;
  readonly defaultValue: T | undefined;
  displayName: string | undefined;
  Provider: (props: { value: T; children: () => Child }) => Child;
}
export function createContext<T>(defaultValue: T): Context<T>;
export function createContext<T>(): Context<T>;
export function provide<T, R>(
  context: Context<T>,
  value: T,
  render: () => R,
): R;
export function useContext<T>(context: Context<T>): T;

// ---------- head ----------
export interface HeadTag {
  key?: string;
  [attribute: string]: string | number | boolean | null | undefined;
}
export interface HeadProps {
  title?: MaybeReactive<string | null | undefined>;
  titleTemplate?: MaybeReactive<string | null | undefined>;
  meta?: MaybeReactive<readonly HeadTag[] | null | undefined>;
  link?: MaybeReactive<readonly HeadTag[] | null | undefined>;
  jsonLd?: MaybeReactive<object | null | undefined>;
}
export function Head(props: HeadProps): null;

// ---------- HTML island ----------
export type StaticIslandProps<K extends keyof HTMLElementTagNameMap = "div"> =
  Omit<HTMLAttributes<HTMLElementTagNameMap[K]>, "children" | "ref"> & {
    /** Must be trusted: it is not sanitized. */
    html: MaybeReactive<string | null | undefined>;
    tag?: K;
    ref?: Ref<HTMLElementTagNameMap[K]>;
  };
export function StaticIsland<K extends keyof HTMLElementTagNameMap = "div">(
  props: StaticIslandProps<K>,
): HTMLElementTagNameMap[K];
