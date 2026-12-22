// Shared DOM/JSX types. Types only: there is no jsx.js.

/** A value, or a function returning it. A function makes the binding reactive. */
export type MaybeReactive<T> = T | (() => T);

/** Anything that can be rendered. A function is a reactive region. */
export type Child =
  | Node
  | string
  | number
  | bigint
  | boolean
  | null
  | undefined
  | readonly Child[]
  | (() => Child);

export type Component<P = {}> = (props: P) => Child;

/** Not called during server rendering. */
export type Ref<T> = ((element: T) => void) | { current: T | null };

export type EventHandler<E extends Event, T> = (event: E & { currentTarget: T }) => void;

/** camelCase names accepted in addition to the native lowercase ones (onclick, ...). */
interface CamelEventNames {
  Click: "click"; DoubleClick: "dblclick"; DblClick: "dblclick"; ContextMenu: "contextmenu";
  MouseDown: "mousedown"; MouseUp: "mouseup"; MouseMove: "mousemove"; MouseEnter: "mouseenter";
  MouseLeave: "mouseleave"; MouseOver: "mouseover"; MouseOut: "mouseout"; Wheel: "wheel";
  PointerDown: "pointerdown"; PointerUp: "pointerup"; PointerMove: "pointermove";
  PointerEnter: "pointerenter"; PointerLeave: "pointerleave"; PointerCancel: "pointercancel";
  TouchStart: "touchstart"; TouchMove: "touchmove"; TouchEnd: "touchend"; TouchCancel: "touchcancel";
  KeyDown: "keydown"; KeyUp: "keyup"; KeyPress: "keypress";
  Input: "input"; BeforeInput: "beforeinput"; Change: "change"; Submit: "submit"; Reset: "reset";
  Invalid: "invalid"; Focus: "focus"; Blur: "blur"; FocusIn: "focusin"; FocusOut: "focusout";
  CompositionStart: "compositionstart"; CompositionUpdate: "compositionupdate"; CompositionEnd: "compositionend";
  Copy: "copy"; Cut: "cut"; Paste: "paste";
  Drag: "drag"; DragStart: "dragstart"; DragEnd: "dragend"; DragEnter: "dragenter";
  DragLeave: "dragleave"; DragOver: "dragover"; Drop: "drop";
  Scroll: "scroll"; Load: "load"; Error: "error"; Toggle: "toggle";
  AnimationStart: "animationstart"; AnimationEnd: "animationend"; TransitionEnd: "transitionend";
  Play: "play"; Pause: "pause"; Ended: "ended"; TimeUpdate: "timeupdate"; VolumeChange: "volumechange";
}

type CamelEvents<T> = {
  [K in keyof CamelEventNames as `on${K}`]?: EventHandler<HTMLElementEventMap[CamelEventNames[K]], T>;
};
type NativeEvents<T> = {
  [K in keyof HTMLElementEventMap as `on${K}`]?: EventHandler<HTMLElementEventMap[K], T>;
};

type Attr<V> = MaybeReactive<V | null | undefined>;
type Str = Attr<string>;
type Num = Attr<number | string>;
type Bool = Attr<boolean>;

type CSSName = {
  [K in keyof CSSStyleDeclaration]: K extends string
    ? CSSStyleDeclaration[K] extends string ? K : never
    : never;
}[keyof CSSStyleDeclaration];

/** Numbers are assigned as is: no "px" is added. */
export type StyleObject = { [K in CSSName]?: string | number | false | null } & {
  [custom: `--${string}`]: string | number | false | null | undefined;
};

export interface DOMAttributes<T> extends CamelEvents<T>, NativeEvents<T> {
  children?: Child;
  ref?: Ref<T>;
  /** Accepted and ignored: use <For by> for keyed lists. */
  key?: string | number;
}

/** Augment this to add attributes or custom events. data-* and aria-* already work in TSX. */
export interface HTMLAttributes<T = HTMLElement> extends DOMAttributes<T> {
  accessKey?: Str; autoCapitalize?: Str; autoFocus?: Bool; class?: Str; className?: Str;
  contentEditable?: Attr<boolean | "true" | "false" | "plaintext-only">;
  dir?: Str; draggable?: Attr<boolean | "true" | "false">; enterKeyHint?: Str; hidden?: Bool;
  id?: Str; inert?: Bool; inputMode?: Str; lang?: Str; popover?: Attr<boolean | string>;
  role?: Str; slot?: Str; spellcheck?: Bool; spellCheck?: Bool; tabIndex?: Num; tabindex?: Num;
  style?: MaybeReactive<string | StyleObject | null | undefined>;
  title?: Str; translate?: Attr<"yes" | "no">; xmlns?: string;
}

interface FormOwned { form?: Str; name?: Str; disabled?: Bool; }
interface FormSubmit { formAction?: Str; formEnctype?: Str; formMethod?: Str; formNoValidate?: Bool; formTarget?: Str; }
interface Loading { src?: Str; crossOrigin?: Str; referrerPolicy?: Str; }
interface Sized { width?: Num; height?: Num; }
interface Media extends Loading {
  autoPlay?: Bool; controls?: Bool; loop?: Bool; muted?: Bool; preload?: Str; playsInline?: Bool;
}
interface Cell { colSpan?: Num; rowSpan?: Num; headers?: Str; scope?: Str; }

interface ElementExtras {
  a: { href?: Str; target?: Str; rel?: Str; download?: Attr<string | boolean>; hreflang?: Str; type?: Str; referrerPolicy?: Str; };
  area: { href?: Str; alt?: Str; coords?: Str; shape?: Str; target?: Str; rel?: Str; };
  audio: Media;
  video: Media & Sized & { poster?: Str };
  base: { href?: Str; target?: Str };
  blockquote: { cite?: Str };
  q: { cite?: Str };
  button: FormOwned & FormSubmit & { type?: Attr<"button" | "submit" | "reset">; value?: Num; popoverTarget?: Str };
  canvas: Sized;
  col: { span?: Num };
  colgroup: { span?: Num };
  data: { value?: Num };
  del: { cite?: Str; dateTime?: Str };
  ins: { cite?: Str; dateTime?: Str };
  details: { open?: Bool; name?: Str };
  dialog: { open?: Bool };
  embed: Sized & { src?: Str; type?: Str };
  fieldset: FormOwned;
  form: { action?: Str; method?: Str; enctype?: Str; target?: Str; name?: Str; noValidate?: Bool; autoComplete?: Str; "accept-charset"?: Str };
  iframe: Sized & { src?: Str; srcdoc?: Str; name?: Str; allow?: Str; allowFullScreen?: Bool; sandbox?: Str; loading?: Str; referrerPolicy?: Str };
  img: Loading & Sized & { alt?: Str; srcset?: Str; srcSet?: Str; sizes?: Str; loading?: Attr<"eager" | "lazy">; decoding?: Str; fetchPriority?: Str; useMap?: Str };
  input: FormOwned & FormSubmit & Sized & {
    type?: Str; value?: Num; defaultValue?: Num; checked?: Bool; defaultChecked?: Bool; indeterminate?: Bool;
    accept?: Str; alt?: Str; autoComplete?: Str; capture?: Attr<boolean | string>; list?: Str; max?: Num; min?: Num;
    maxLength?: Num; minLength?: Num; multiple?: Bool; pattern?: Str; placeholder?: Str; readOnly?: Bool;
    required?: Bool; size?: Num; src?: Str; step?: Num;
  };
  label: { for?: Str; htmlFor?: Str };
  li: { value?: Num };
  link: { href?: Str; rel?: Str; as?: Str; type?: Str; media?: Str; sizes?: Str; crossOrigin?: Str; integrity?: Str };
  meta: { name?: Str; content?: Str; charset?: Str; "http-equiv"?: Str };
  meter: { value?: Num; min?: Num; max?: Num; low?: Num; high?: Num; optimum?: Num };
  object: Sized & { data?: Str; type?: Str; name?: Str; form?: Str };
  ol: { start?: Num; reversed?: Bool; type?: Str };
  optgroup: { label?: Str; disabled?: Bool };
  option: { value?: Num; label?: Str; selected?: Bool; disabled?: Bool };
  output: { for?: Str; htmlFor?: Str; form?: Str; name?: Str };
  progress: { value?: Num; max?: Num };
  script: Loading & { type?: Str; async?: Bool; defer?: Bool; integrity?: Str; noModule?: Bool };
  select: FormOwned & { value?: Num; defaultValue?: Num; multiple?: Bool; required?: Bool; size?: Num; autoComplete?: Str };
  source: Sized & { src?: Str; type?: Str; srcset?: Str; srcSet?: Str; sizes?: Str; media?: Str };
  style: { media?: Str };
  td: Cell;
  th: Cell & { abbr?: Str };
  textarea: FormOwned & {
    value?: Num; defaultValue?: Num; rows?: Num; cols?: Num; maxLength?: Num; minLength?: Num;
    placeholder?: Str; readOnly?: Bool; required?: Bool; wrap?: Str; autoComplete?: Str;
  };
  time: { dateTime?: Str };
  track: { src?: Str; kind?: Str; srclang?: Str; label?: Str; default?: Bool };
}

export type HTMLProps<K extends keyof HTMLElementTagNameMap> =
  HTMLAttributes<HTMLElementTagNameMap[K]> &
  (K extends keyof ElementExtras ? ElementExtras[K] : {});

/** Hyphenated names (stroke-width, ...) are also accepted by TSX. */
export interface SVGAttributes<T = SVGElement> extends DOMAttributes<T> {
  id?: Str; class?: Str; className?: Str; style?: MaybeReactive<string | StyleObject | null | undefined>;
  role?: Str; tabIndex?: Num; lang?: Str; xmlns?: string; xmlnsXlink?: Str; xmlSpace?: Str; xmlLang?: Str;
  href?: Str; xlinkHref?: Str; target?: Str; type?: Str; media?: Str;
  viewBox?: Str; preserveAspectRatio?: Str; transform?: Str; transformOrigin?: Str;
  x?: Num; y?: Num; x1?: Num; y1?: Num; x2?: Num; y2?: Num; cx?: Num; cy?: Num; r?: Num; rx?: Num; ry?: Num;
  dx?: Num; dy?: Num; fx?: Num; fy?: Num; width?: Num; height?: Num; d?: Str; points?: Str; pathLength?: Num;
  fill?: Str; fillOpacity?: Num; fillRule?: Str; stroke?: Str; strokeWidth?: Num; strokeOpacity?: Num;
  strokeLinecap?: Str; strokeLinejoin?: Str; strokeDasharray?: Num; strokeDashoffset?: Num; strokeMiterlimit?: Num;
  color?: Str; opacity?: Num; display?: Str; visibility?: Str; overflow?: Str; pointerEvents?: Str;
  clipPath?: Str; clipRule?: Str; clipPathUnits?: Str; mask?: Str; maskUnits?: Str; filter?: Str; filterUnits?: Str;
  offset?: Num; stopColor?: Str; stopOpacity?: Num; gradientUnits?: Str; gradientTransform?: Str;
  patternUnits?: Str; patternTransform?: Str; spreadMethod?: Str;
  markerStart?: Str; markerMid?: Str; markerEnd?: Str; markerWidth?: Num; markerHeight?: Num;
  refX?: Num; refY?: Num; orient?: Str; vectorEffect?: Str;
  textAnchor?: Str; dominantBaseline?: Str; alignmentBaseline?: Str; baselineShift?: Num;
  fontFamily?: Str; fontSize?: Num; fontWeight?: Num; fontStyle?: Str; letterSpacing?: Num; textDecoration?: Str;
  in?: Str; in2?: Str; result?: Str; stdDeviation?: Num; mode?: Str; operator?: Str; values?: Str;
  attributeName?: Str; from?: Num; to?: Num; dur?: Str; begin?: Str; repeatCount?: Num;
}

type SVGOnly = Exclude<keyof SVGElementTagNameMap, keyof HTMLElementTagNameMap>;

export type IntrinsicElementMap =
  { [K in keyof HTMLElementTagNameMap]: HTMLProps<K> } &
  { [K in SVGOnly]: SVGAttributes<SVGElementTagNameMap[K]> } &
  { [customElement: `${string}-${string}`]: any };
