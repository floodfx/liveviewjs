/**
 * Client-side Phoenix LiveView 1.2.x `ViewHook` runtime context (`this` inside hook callbacks).
 */
export interface ViewHookContext<TEl extends HTMLElement = HTMLElement> {
  el: TEl;
  liveSocket: unknown;
  pushEvent(
    event: string,
    payload?: Record<string, unknown>,
    onReply?: (reply: Record<string, unknown>, ref: number) => void
  ): void;
  pushEventTo(
    selectorOrTarget: string | HTMLElement,
    event: string,
    payload?: Record<string, unknown>,
    onReply?: (reply: Record<string, unknown>, ref: number) => void
  ): void;
  handleEvent<TPayload = Record<string, unknown>>(
    event: string,
    callback: (payload: TPayload) => void
  ): unknown;
  removeHandleEvent(callbackRef: unknown): void;
  upload(name: string, files: FileList | File[]): void;
  uploadTo(selectorOrTarget: string | HTMLElement, name: string, files: FileList | File[]): void;
  js(): Record<string, unknown>;
}

/**
 * Strongly typed Phoenix LiveView client hook definition.
 */
export interface ClientHook<TEl extends HTMLElement = HTMLElement> {
  mounted?(this: ViewHookContext<TEl> & Record<string, any>): void;
  beforeUpdate?(this: ViewHookContext<TEl> & Record<string, any>): void;
  updated?(this: ViewHookContext<TEl> & Record<string, any>): void;
  destroyed?(this: ViewHookContext<TEl> & Record<string, any>): void;
  disconnected?(this: ViewHookContext<TEl> & Record<string, any>): void;
  reconnected?(this: ViewHookContext<TEl> & Record<string, any>): void;
  [key: string]: unknown;
}

export type HooksOptions = Record<string, ClientHook<any>>;

/**
 * Identity helper for defining strongly typed Phoenix LiveView client hooks
 * to pass into `new LiveSocket("/live", Socket, { hooks: defineHooks({ ... }) })`.
 */
export function defineHooks<T extends HooksOptions>(hooks: T): T {
  return hooks;
}
