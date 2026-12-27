import { LayoutComponent, LiveComponent, LiveViewTemplate } from ".";
import { AsyncOutcome } from "../async";
import { SessionData } from "../session";
import { LiveViewSocket } from "../socket/liveSocket";
import { LiveViewStreams } from "../stream";
import { LiveTitleOptions } from "../templates";
import { UploadConfig } from "../upload/uploadConfig";

/**
 * LiveContext sets the minimum requirements for a `LiveView` context.
 */
export interface LiveContext {
  [key: string]: any;
}

/**
 * Generic LiveContext Type that can be used for any `LiveView` context.
 */
export interface AnyLiveContext extends LiveContext {
  [key: string]: any;
}

/**
 * LiveEvent is the minimal interface for a `LiveEvent` which requires a `type` field.
 */
export interface LiveEvent {
  type: string;
}

/**
 * Generic LiveEvent Type that can be used for any `LiveEvent`.
 */
export interface AnyLiveEvent extends LiveEvent {
  [key: string]: any;
}

/**
 * LiveInfo is the minimal interface for a `LiveInfo` which requires a `type` field.
 */
export interface LiveInfo {
  type: string;
}

/**
 * Generic LiveInfo Type that can be used for any `LiveInfo`.
 */
export interface AnyLiveInfo extends LiveInfo {
  [key: string]: any;
}

/**
 * AnyLivePushEvent is the minimal interface for events that can be pushed to the client.
 */
export interface AnyLivePushEvent extends LiveEvent {
  [key: string]: any;
}

/**
 * Parameter passed into the `mount` function of a LiveView.
 */
export type LiveViewMountParams<
  TParams extends Record<string, string | number | undefined> = Record<string, string | number | undefined>
> = TParams & {
  /**
   * The cross site request forgery token from the `LiveView` html page.
   */
  ["_csrf_token"]: string;
  /**
   * The number of mounts for this `LiveView`.
   */
  ["_mounts"]: number;
  /**
   * Client-reported URLs of `[phx-track-static]` `<link>` / `<script>` tags.
   */
  ["_track_static"]?: string[];
};

/**
 * Interface for `LiveView`s supporting the basic lifecycle of a `LiveView`.
 * The `Context` type is for defining the "shape" of the data / state that is
 * managed (updated, changed, etc) by the `LiveView`.
 * The `Params` type is for defining what route/query params are passed to `mount`.
 */
export interface LiveView<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo,
  TParams extends Record<string, string | number | undefined> = Record<string, string | number | undefined>
> {
  /**
   * `mount` is called both when the `LiveView` is rendered for the HTTP request
   * and upon the first time the `LiveView` is mounted (i.e. connected) via
   * the websocket.  This is where you should load data and set the initial
   * context of the `LiveView`.
   * @param socket the `LiveViewSocket` for this `LiveView`
   * @param session the `SessionData` for this session (i.e. the user)
   * @param params the `LiveViewMountParams` for this `LiveView`
   */
  mount(
    socket: LiveViewSocket<TContext, TInfos>,
    session: Partial<SessionData>,
    params: LiveViewMountParams<TParams>
  ): void | Promise<void>;

  /**
   * `handleParams` is called on initial loading of the `LiveView` (one-time, after `mount`) as well as on
   * `pushPatch` and `livePatch` events.  This is where you should handle any context (i.e. state)
   * changes that are based on the `LiveView`'s URL parameters.
   * @param params
   * @param url
   * @param socket
   */
  handleParams(
    url: URL,
    socket: LiveViewSocket<TContext, TInfos>,
    params?: TParams
  ): void | Promise<void>;

  /**
   * Events initiated by the client (i.e. user interactions with the `LiveView` elements
   * that have the attributes `phx-click`, `phx-change`, `phx-submit`, etc) will be
   * passed into this handler.
   * @param event the (string) event to handle
   * @param socket The `LiveViewSocket` for this `LiveView`
   */
  handleEvent(event: TEvents, socket: LiveViewSocket<TContext, TInfos>): void | Promise<void>;

  /**
   * Internal events, i.e. "Info" initiated by the `LiveView` or `LiveComponent`s that are childern of this
   * `LiveView` are passed into this handler.
   * @param event The info to handle
   * @param socket The `LiveViewSocket` for the `LiveView`
   */
  handleInfo(info: TInfos, socket: LiveViewSocket<TContext, TInfos>): void | Promise<void>;

  /**
   * Optional callback invoked when a task started via `socket.startAsync(name, fn)` settles.
   */
  handleAsync?(
    name: string,
    outcome: AsyncOutcome<any>,
    socket: LiveViewSocket<TContext, TInfos>
  ): void | Promise<void>;

  /**
   * `render` is where the user interface is generated based on the `LiveView`'s
   * context and meta data.  This is called every lifecycle of the `LiveView`,
   * that is when internal or external events occur.
   * @param context the current state for this `LiveView`
   * @param meta the `LiveViewMeta` for this `LiveView`
   */
  render(context: TContext, meta: LiveViewMeta<TEvents>): LiveViewTemplate | Promise<LiveViewTemplate>;

  /**
   * Optional per-view layout override:
   * - `false` opts out of all cascading directory layouts
   * - a `LayoutComponent` or array of `LayoutComponent`s wraps the view inside any inherited route layouts
   */
  layout?: false | LayoutComponent<any> | LayoutComponent<any>[];

  /**
   * `shutdown` is called when the `LiveView` is disconnected from the websocket. You can clean
   * up any resources or references here.
   */
  shutdown(id: string, content: TContext): void | Promise<void>;
}

/**
 * Meta data and helpers for `LiveView`s passed into the `render` function of a `LiveView`.
 * Provides readonly access to the `csrfToken`, `url`, and `uploads` for the `LiveView` along
 * with a helper for loading `LiveComponent`s within a `LiveView`.
 */
export interface LiveViewMeta<
  TEvents extends LiveEvent = AnyLiveEvent,
  TStreams extends Record<string, any> = Record<string, any>
> {
  /**
   * The cross site request forgery token from the `LiveView` html page which
   * should be used to validate form submissions.
   */
  readonly csrfToken: string;

  /**
   * The current url for this `LiveView`
   */
  readonly url: URL;
  /**
   * A helper for loading `LiveComponent`s within a `LiveView`.
   */
  live_component<
    TContext extends LiveContext = AnyLiveContext,
    TEvent extends LiveEvent = AnyLiveEvent,
    TInfo extends LiveInfo = AnyLiveInfo
  >(
    liveComponent: LiveComponent<TContext, TEvent, TInfo>,
    params?: Partial<TContext & { id: string | number }>
  ): Promise<LiveViewTemplate>;
  /**
   * Batch-loads multiple instances of the same `LiveComponent`, invoking `preload`
   * once for all items before running each component's lifecycle.
   */
  live_components?<
    TContext extends LiveContext = AnyLiveContext,
    TEvent extends LiveEvent = AnyLiveEvent,
    TInfo extends LiveInfo = AnyLiveInfo
  >(
    liveComponent: LiveComponent<TContext, TEvent, TInfo>,
    items: Array<Partial<TContext & { id: string | number }>>
  ): Promise<LiveViewTemplate[]>;
  /**
   * Get UploadConfig details about given key
   */
  readonly uploads: { [key: string]: UploadConfig };

  /**
   * Active flash messages for the current LiveView render (e.g. `{ info: "Saved" }`).
   */
  readonly flash?: Record<string, string>;

  /**
   * Active streams registered via `socket.stream(...)`, keyed by stream name.
   */
  readonly streams: LiveViewStreams<TStreams>;

  // TODO -typesafe way to get an event string for use in 'render'?
  // export type Event<TEvent extends LiveEvent> = TEvent["type"];
  // getEvent(event: Event<TEvents>): string;
}

/**
 * Abstract `LiveView` class that is easy to extend for any class-based `LiveView`
 */
export abstract class BaseLiveView<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo,
  TParams extends Record<string, string | number | undefined> = Record<string, string | number | undefined>
> implements LiveView<TContext, TEvents, TInfos, TParams>
{
  mount(socket: LiveViewSocket<TContext, TInfos>, session: Partial<SessionData>, params: LiveViewMountParams<TParams>) {
    // no-op
  }
  handleEvent(event: TEvents, socket: LiveViewSocket<TContext, TInfos>) {
    // istanbul ignore next
    console.warn(
      `handleEvent not implemented for ${this.constructor.name} but event received: ${JSON.stringify(event)}`
    );
  }
  handleInfo(info: TInfos, socket: LiveViewSocket<TContext, TInfos>) {
    // istanbul ignore next
    console.warn(`handleInfo not implemented for ${this.constructor.name} but info received: ${JSON.stringify(info)}`);
  }
  handleAsync?(
    name: string,
    outcome: AsyncOutcome<any>,
    socket: LiveViewSocket<TContext, TInfos>
  ): void | Promise<void>;
  layout?: false | LayoutComponent<any> | LayoutComponent<any>[];

  handleParams(url: URL, socket: LiveViewSocket<TContext, TInfos>, _params?: TParams) {
    // no-op
  }
  shutdown(id: string, context: TContext): void | Promise<void> {
    // no-op
  }

  abstract render(context: TContext, meta: LiveViewMeta<TEvents>): LiveViewTemplate | Promise<LiveViewTemplate>;
}

/**
 * Set of methods that can (or must be) defined when using the `createLiveView` factory function.
 * @see `createLiveView`, `LiveView`, `BaseLiveView`
 */
export interface BaseLiveViewParams<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo,
  TParams extends Record<string, string | number | undefined> = Record<string, string | number | undefined>
> {
  mount?: (
    socket: LiveViewSocket<TContext, TInfos>,
    session: Partial<SessionData>,
    params: LiveViewMountParams<TParams>
  ) => void | Promise<void>;
  handleParams?: (
    url: URL,
    socket: LiveViewSocket<TContext, TInfos>,
    params?: TParams
  ) => void | Promise<void>;
  handleEvent?: (event: TEvents, socket: LiveViewSocket<TContext, TInfos>) => void | Promise<void>;
  handleInfo?: (info: TInfos, socket: LiveViewSocket<TContext, TInfos>) => void | Promise<void>;
  handleAsync?: (
    name: string,
    outcome: AsyncOutcome<any>,
    socket: LiveViewSocket<TContext, TInfos>
  ) => void | Promise<void>;
  layout?: false | LayoutComponent<any> | LayoutComponent<any>[];
  shutdown?: (id: string, context: TContext) => void | Promise<void>;
  terminate?: (id: string, context: TContext) => void | Promise<void>;
  render(context: TContext, meta: LiveViewMeta<TEvents>): LiveViewTemplate | Promise<LiveViewTemplate>;
}

/**
 * Utility types for extracting typed context, events, infos, and event names from a LiveView.
 */
export type LiveViewContextOf<T> = T extends LiveView<infer TContext, any, any, any> ? TContext : never;
export type LiveViewEventOf<T> = T extends LiveView<any, infer TEvents, any, any> ? TEvents : never;
export type LiveViewInfoOf<T> = T extends LiveView<any, any, infer TInfos, any> ? TInfos : never;
export type EventName<TEvents extends LiveEvent> = TEvents["type"];

/**
 * Functional `LiveView` factory method for generating a `LiveView`.
 * @param params the BaseLiveViewParams with methods available to implement for a `LiveView`
 * @returns the `LiveView` instance
 * @example
 * ```tsx
 * import { createLiveView } from "liveviewjs";
 *
 * export const counterView = createLiveView<{ count: number }, { type: "inc" }>({
 *   mount(socket) {
 *     socket.assign({ count: 0 });
 *   },
 *   handleEvent(event, socket) {
 *     if (event.type === "inc") socket.assign({ count: socket.context.count + 1 });
 *   },
 *   render(ctx) {
 *     return <button type="button" phx-click="inc">Count: {ctx.count}</button>;
 *   },
 * });
 * ```
 */
export const createLiveView = <
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo,
  TParams extends Record<string, string | number | undefined> = Record<string, string | number | undefined>
>(
  params: BaseLiveViewParams<TContext, TEvents, TInfos, TParams>
): LiveView<TContext, TEvents, TInfos, TParams> => {
  const { shutdown, terminate, ...rest } = params;
  const resolvedShutdown = async (id: string, context: TContext) => {
    if (shutdown) {
      await shutdown(id, context);
    }
    if (terminate) {
      await terminate(id, context);
    }
  };
  return {
    // default imps
    mount: () => {},
    handleParams: () => {},
    handleEvent: (event) => {
      // istanbul ignore next
      console.warn(`handleEvent not implemented in LiveView but event received: ${JSON.stringify(event)}`);
    },
    handleInfo: (info) => {
      // istanbul ignore next
      console.warn(`handleInfo not implemented in LiveView but info received: ${JSON.stringify(info)}`);
    },
    // replace default impls with params if they are defined
    ...rest,
    shutdown: shutdown || terminate ? resolvedShutdown : () => {},
  };
};

/**
 * LiveViewTemplate renderer that lays out the html elements for all of
 * the `LiveView`.  It is required that this page sets the csrf meta tag using
 * the passed in `csrfToken` and  required that it embeds the passed in `LiveViewTemplate`
 * content.
 */
export type LiveViewHtmlPageTemplate = (
  pageTitleDefault: LiveTitleOptions,
  csrfToken: string,
  content: LiveViewTemplate
) => LiveViewTemplate | Promise<LiveViewTemplate>;

/**
 * Define a renderer that can embed a rendered `LiveView` and is given access to the
 * session data.  Often used to as a common container for `LiveView`s that adds "flash"
 * messages and other common UI elements.  It is required that this renderer embeds the
 * passed in `LiveViewTemplate` content.
 */
export type LiveViewWrapperTemplate = (
  sessionData: SessionData,
  content: LiveViewTemplate
) => LiveViewTemplate | Promise<LiveViewTemplate>;
