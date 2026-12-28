import type { HtmlSafeString, JS } from "../server";

export type JSXChild =
  | HtmlSafeString
  | string
  | number
  | boolean
  | null
  | undefined
  | JSXChild[];

export type PhxEventAttr = string | JS | undefined;

export interface PhxAttributes {
  "phx-click"?: PhxEventAttr;
  "phx-click-away"?: PhxEventAttr;
  "phx-change"?: PhxEventAttr;
  "phx-submit"?: PhxEventAttr;
  "phx-blur"?: PhxEventAttr;
  "phx-focus"?: PhxEventAttr;
  "phx-keydown"?: PhxEventAttr;
  "phx-keyup"?: PhxEventAttr;
  "phx-window-keydown"?: PhxEventAttr;
  "phx-window-keyup"?: PhxEventAttr;
  "phx-window-blur"?: PhxEventAttr;
  "phx-window-focus"?: PhxEventAttr;
  "phx-debounce"?: string | number;
  "phx-throttle"?: string | number;
  "phx-target"?: string | number;
  "phx-hook"?: string;
  "phx-update"?: "replace" | "stream" | "ignore" | "append" | "prepend" | string;
  "phx-remove"?: PhxEventAttr;
  "phx-mounted"?: PhxEventAttr;
  "phx-viewport-top"?: PhxEventAttr;
  "phx-viewport-bottom"?: PhxEventAttr;
  "phx-page-loading"?: boolean | string;
  "phx-auto-recover"?: string;
  "phx-trigger-action"?: boolean | string;
  "phx-disable-with"?: string;
  "phx-feedback-for"?: string;
  "phx-track-static"?: boolean | string;
  "phx-key"?: string;
  "phx-connected"?: PhxEventAttr;
  "phx-disconnected"?: PhxEventAttr;
  "phx-drop-target"?: string;
  "phx-live-file-input"?: string;
  [key: `phx-value-${string}`]: string | number | boolean | undefined;
}

export interface HTMLAttributes extends PhxAttributes {
  key?: string | number;
  children?: JSXChild;

  // Global HTML attributes
  id?: string;
  class?: string;
  className?: string;
  style?: string;
  title?: string;
  role?: string;
  tabIndex?: number | string;
  tabindex?: number | string;
  hidden?: boolean;
  draggable?: boolean | "true" | "false";
  dir?: string;
  lang?: string;
  slot?: string;
  contentEditable?: boolean | "true" | "false" | "inherit";
  spellCheck?: boolean | "true" | "false";
  accessKey?: string;
  inert?: boolean;
  popover?: boolean | "auto" | "manual";

  // Form / Input / Label / Button
  for?: string;
  htmlFor?: string;
  name?: string;
  value?: string | number | boolean;
  defaultValue?: string | number;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
  checked?: boolean;
  selected?: boolean;
  label?: string;
  readonly?: boolean;
  readOnly?: boolean;
  required?: boolean;
  multiple?: boolean;
  min?: string | number;
  max?: string | number;
  step?: string | number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  accept?: string;
  capture?: boolean | string;
  autocomplete?: string;
  autoComplete?: string;
  autofocus?: boolean;
  autoFocus?: boolean;
  action?: string;
  method?: string;
  enctype?: string;
  encType?: string;
  noValidate?: boolean;
  novalidate?: boolean;
  form?: string;
  list?: string;
  rows?: number;
  cols?: number;
  wrap?: string;
  open?: boolean;

  // Links / Media / Meta
  href?: string;
  target?: string;
  rel?: string;
  download?: boolean | string;
  src?: string;
  srcSet?: string;
  srcset?: string;
  sizes?: string;
  alt?: string;
  width?: string | number;
  height?: string | number;
  loading?: "eager" | "lazy" | string;
  decoding?: "async" | "auto" | "sync" | string;
  controls?: boolean;
  loop?: boolean;
  muted?: boolean;
  poster?: string;
  preload?: string;
  playsInline?: boolean;
  charset?: string;
  charSet?: string;
  content?: string;
  httpEquiv?: string;
  "http-equiv"?: string;
  media?: string;
  defer?: boolean;
  async?: boolean;
  crossOrigin?: string;
  crossorigin?: string;
  integrity?: string;
  nonce?: string;
  as?: string;

  // Table
  colSpan?: number;
  colspan?: number;
  rowSpan?: number;
  rowspan?: number;
  scope?: string;
  headers?: string;

  // SVG
  xmlns?: string;
  viewBox?: string;
  fill?: string;
  stroke?: string;
  "stroke-width"?: string | number;
  strokeWidth?: string | number;
  "stroke-linecap"?: string;
  strokeLinecap?: string;
  "stroke-linejoin"?: string;
  strokeLinejoin?: string;
  d?: string;
  cx?: string | number;
  cy?: string | number;
  r?: string | number;
  rx?: string | number;
  ry?: string | number;
  x?: string | number;
  y?: string | number;
  x1?: string | number;
  y1?: string | number;
  x2?: string | number;
  y2?: string | number;
  points?: string;
  transform?: string;
  opacity?: string | number;
  preserveAspectRatio?: string;

  // Data and ARIA attributes
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
}

export interface IntrinsicElementsMap {
  // Document & Metadata
  html: HTMLAttributes;
  head: HTMLAttributes;
  title: HTMLAttributes;
  base: HTMLAttributes;
  link: HTMLAttributes;
  meta: HTMLAttributes;
  style: HTMLAttributes;
  script: HTMLAttributes;
  noscript: HTMLAttributes;
  body: HTMLAttributes;

  // Sectioning
  header: HTMLAttributes;
  footer: HTMLAttributes;
  main: HTMLAttributes;
  nav: HTMLAttributes;
  section: HTMLAttributes;
  article: HTMLAttributes;
  aside: HTMLAttributes;
  address: HTMLAttributes;
  h1: HTMLAttributes;
  h2: HTMLAttributes;
  h3: HTMLAttributes;
  h4: HTMLAttributes;
  h5: HTMLAttributes;
  h6: HTMLAttributes;
  hgroup: HTMLAttributes;

  // Grouping
  div: HTMLAttributes;
  p: HTMLAttributes;
  hr: HTMLAttributes;
  pre: HTMLAttributes;
  blockquote: HTMLAttributes;
  ol: HTMLAttributes;
  ul: HTMLAttributes;
  li: HTMLAttributes;
  dl: HTMLAttributes;
  dt: HTMLAttributes;
  dd: HTMLAttributes;
  figure: HTMLAttributes;
  figcaption: HTMLAttributes;
  menu: HTMLAttributes;
  search: HTMLAttributes;

  // Text-level semantics
  a: HTMLAttributes;
  em: HTMLAttributes;
  strong: HTMLAttributes;
  small: HTMLAttributes;
  s: HTMLAttributes;
  cite: HTMLAttributes;
  q: HTMLAttributes;
  dfn: HTMLAttributes;
  abbr: HTMLAttributes;
  ruby: HTMLAttributes;
  rt: HTMLAttributes;
  rp: HTMLAttributes;
  data: HTMLAttributes;
  time: HTMLAttributes;
  code: HTMLAttributes;
  var: HTMLAttributes;
  samp: HTMLAttributes;
  kbd: HTMLAttributes;
  sub: HTMLAttributes;
  sup: HTMLAttributes;
  i: HTMLAttributes;
  b: HTMLAttributes;
  u: HTMLAttributes;
  mark: HTMLAttributes;
  bdi: HTMLAttributes;
  bdo: HTMLAttributes;
  span: HTMLAttributes;
  br: HTMLAttributes;
  wbr: HTMLAttributes;
  ins: HTMLAttributes;
  del: HTMLAttributes;

  // Embedded content
  picture: HTMLAttributes;
  source: HTMLAttributes;
  img: HTMLAttributes;
  iframe: HTMLAttributes;
  embed: HTMLAttributes;
  object: HTMLAttributes;
  param: HTMLAttributes;
  video: HTMLAttributes;
  audio: HTMLAttributes;
  track: HTMLAttributes;
  map: HTMLAttributes;
  area: HTMLAttributes;
  canvas: HTMLAttributes;

  // Tabular data
  table: HTMLAttributes;
  caption: HTMLAttributes;
  colgroup: HTMLAttributes;
  col: HTMLAttributes;
  tbody: HTMLAttributes;
  thead: HTMLAttributes;
  tfoot: HTMLAttributes;
  tr: HTMLAttributes;
  td: HTMLAttributes;
  th: HTMLAttributes;

  // Forms
  form: HTMLAttributes;
  label: HTMLAttributes;
  input: HTMLAttributes;
  button: HTMLAttributes;
  select: HTMLAttributes;
  datalist: HTMLAttributes;
  optgroup: HTMLAttributes;
  option: HTMLAttributes;
  textarea: HTMLAttributes;
  output: HTMLAttributes;
  progress: HTMLAttributes;
  meter: HTMLAttributes;
  fieldset: HTMLAttributes;
  legend: HTMLAttributes;

  // Interactive
  details: HTMLAttributes;
  summary: HTMLAttributes;
  dialog: HTMLAttributes;
  template: HTMLAttributes;
  slot: HTMLAttributes;

  // SVG
  svg: HTMLAttributes;
  g: HTMLAttributes;
  path: HTMLAttributes;
  circle: HTMLAttributes;
  ellipse: HTMLAttributes;
  rect: HTMLAttributes;
  line: HTMLAttributes;
  polyline: HTMLAttributes;
  polygon: HTMLAttributes;
  text: HTMLAttributes;
  tspan: HTMLAttributes;
  defs: HTMLAttributes;
  use: HTMLAttributes;
  symbol: HTMLAttributes;
  clipPath: HTMLAttributes;
  mask: HTMLAttributes;
  linearGradient: HTMLAttributes;
  radialGradient: HTMLAttributes;
  stop: HTMLAttributes;
  pattern: HTMLAttributes;
  foreignObject: HTMLAttributes;

  // Custom web components (contain a hyphen)
  [elemName: `${string}-${string}`]: HTMLAttributes;
}

export namespace JSX {
  export type Element = HtmlSafeString;
  export interface ElementChildrenAttribute {
    children: {};
  }
  export interface IntrinsicAttributes {
    key?: string | number;
  }
  export type IntrinsicElements = IntrinsicElementsMap;
}
