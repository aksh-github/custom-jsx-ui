import type { AsyncResource } from "./index";
import type { Child, Component, HTMLProps, MaybeReactive } from "./jsx";

export type RouterMode = "history" | "hash";
export type Params = Readonly<Record<string, string>>;
export type ParsedQuery = Readonly<Record<string, string | readonly string[] | undefined>>;
type QueryPrimitive = string | number | boolean | null | undefined;
export type QueryInput = Record<string, QueryPrimitive | readonly QueryPrimitive[]>;
export type To = string | { path?: string; query?: QueryInput; hash?: string };

export interface NavigateOptions { replace?: boolean; state?: unknown; scroll?: boolean; }

export function configureRouter(options?: { mode?: RouterMode; base?: string }): void;
export function parseQuery(search: string): Record<string, string | string[] | undefined>;
export function stringifyQuery(query: QueryInput | null | undefined): string;
/** Throws TypeError for unsafe URL schemes. */
export function href(to: To): string;
/** Throws TypeError for unsafe URL schemes. */
export function navigate(to: To, options?: NavigateOptions): void;
export function setQuery(updates: QueryInput, options?: NavigateOptions): void;
export function back(): void;
export function forward(): void;
export function go(delta: number): void;
export function matchPath(pattern: string, path?: string): Record<string, string> | null;
export function isActive(to: To, options?: { exact?: boolean }): boolean;

export const router: {
  readonly path: string;
  readonly query: ParsedQuery;
  readonly hash: string;
  readonly state: unknown;
  readonly params: Params;
  readonly mode: RouterMode;
  navigate: typeof navigate;
  setQuery: typeof setQuery;
  back: typeof back;
  forward: typeof forward;
  go: typeof go;
  href: typeof href;
  isActive: typeof isActive;
  matchPath: typeof matchPath;
};

export interface RouteProps { params: Params; }
/** Props of a component whose route has `load`. */
export interface LoadedRouteProps<T> extends RouteProps { data: AsyncResource<T>; }

export interface LoadContext {
  params: Params;
  query: Record<string, string | string[] | undefined>;
  search: string;
  signal: AbortSignal;
}

export interface RouteObject {
  component?: Component<any>;
  redirect?: To | ((params: Params) => To);
  keepQuery?: boolean;
  /** Must return a promise or AsyncIterable. Use a promise with loadRouteData. */
  load?: (context: LoadContext) => PromiseLike<unknown> | AsyncIterable<unknown>;
  dehydrate?: (data: any) => unknown;
  keepPreviousData?: boolean;
}

export type RouteTable =
  | Record<string, Component<any> | RouteObject>
  | readonly (RouteObject & { path: string })[];

export function Routes(props: { routes: RouteTable; fallback?: Child; base?: string }): DocumentFragment;

export type LinkProps = Omit<HTMLProps<"a">, "href" | "onClick"> & {
  href: MaybeReactive<To>;
  replace?: boolean;
  state?: unknown;
  scroll?: boolean;
  activeClass?: string;
  exact?: boolean;
  onClick?: (event: MouseEvent & { currentTarget: HTMLAnchorElement }) => void;
};
export function Link(props: LinkProps): HTMLAnchorElement;

export interface RouteData {
  routes: Record<string, { data: unknown } | { error: { message: string; status: number } }>;
}
export function loadRouteData(
  routes: RouteTable,
  url: string,
  options?: { base?: string; timeout?: number; onError?: (error: unknown) => void },
): Promise<RouteData>;
