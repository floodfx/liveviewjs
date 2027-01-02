// LiveView & LiveComponent core
export { BaseLiveView, createLiveView } from "./server/live/liveView";
export type {
  AnyLiveContext,
  AnyLiveEvent,
  AnyLiveInfo,
  AnyLivePushEvent,
  BaseLiveViewParams,
  EventName,
  LiveContext,
  LiveEvent,
  LiveInfo,
  LiveView,
  LiveViewContextOf,
  LiveViewEventOf,
  LiveViewHtmlPageTemplate,
  LiveViewInfoOf,
  LiveViewMeta,
  LiveViewMountParams,
  LiveViewWrapperTemplate,
} from "./server/live/liveView";

export {
  BaseLiveComponent,
  createLiveComponent,
  hashLiveComponent,
  HttpLiveComponentSocket,
  WsLiveComponentSocket,
} from "./server/live/liveComponent";
export type { LiveComponent, LiveComponentMeta, LiveComponentSocket } from "./server/live/liveComponent";
export type { LiveViewTemplate } from "./server/live/types";

// Routing & Layouts
export {
  applyLayouts,
  compareRouteSpecificity,
  createModuleMapRouter,
  createRoutesRouter,
  defineRoute,
  isIgnoredRouteFile,
  isModuleRouter,
  matchRoute,
  mergeRouters,
  MODULE_ROUTER_SYMBOL,
  normalizeFilePathToRoute,
  resolveCascadingLayout,
  sortRoutes,
} from "./server/live/router";
export type {
  CompiledRouteEntry,
  CreateModuleMapRouterOptions,
  DefineRouteOptions,
  ExtractRouteParams,
  LayoutComponent,
  LayoutProps,
  LiveViewModuleRouter,
  LiveViewRouter,
  LiveViewRouterInput,
  MatchResult,
  PathParams,
  RouteDefinition,
  RouteModule,
} from "./server/live/router";

// Socket & Static Tracking
export {
  computeStaticChanged,
  createConsumeUploadedEntriesMeta,
  getConnectParams,
  HttpLiveViewSocket,
  staticChanged,
  WsLiveViewSocket,
} from "./server/socket/liveSocket";
export type {
  ConsumeUploadedEntriesMeta,
  Info,
  LiveViewSocket,
  StaticAssetManifest,
  WsSocketHost,
} from "./server/socket/liveSocket";

// WebSocket Handler & Protocol
export {
  DEFAULT_HEARTBEAT_TIMEOUT_MS,
  DEFAULT_MAX_WS_BINARY_MESSAGE_BYTES,
  DEFAULT_MAX_WS_MESSAGE_BYTES,
  WS_CLOSE_HEARTBEAT_TIMEOUT,
  WsHandler,
  WsHandlerContext,
} from "./server/socket/ws/wsHandler";
export type { PendingNavigation, WsHandlerConfig } from "./server/socket/ws/wsHandler";
export { decodeFormParams, isFieldUsed } from "./server/socket/ws/wsEventHandler";
export { DEFAULT_LIVEVIEW_VERSION, Phx } from "./server/protocol/phx";

// Templates, Diffing & JS Commands
export {
  encodeTemplateStatics,
  escapehtml,
  html,
  htmlFromString,
  HtmlSafeString,
  join,
  preserveEmptyComprehensions,
  safe,
  StreamHtmlSafeString,
  stripStreamPayloadsForStorage,
} from "./server/templates/htmlSafeString";
export type { Parts, StreamTemplateInfo } from "./server/templates/htmlSafeString";
export { deepDiff, diffArrays, diffArrays2 } from "./server/templates/diff";
export { JS } from "./server/templates/jsCommands";
export type {
  AttributeOptions,
  ClassOptions,
  DispatchOptions,
  ExecOptions,
  FocusOptions,
  HideOptions,
  JsCommandOp,
  JsSelector,
  NavigationOptions,
  PushOptions,
  ShowOptions,
  ToggleOptions,
  Transition,
  TransitionBodyCmd,
  TransitionOptions,
} from "./server/templates/jsCommands";

// Template Helpers
export { form_for } from "./server/templates/helpers/form_for";
export { error_tag, telephone_input, text_input } from "./server/templates/helpers/inputs";
export { buildLiveFileInputAttrs, live_file_input, resolveAcceptAttr } from "./server/templates/helpers/live_file_input";
export { live_img_preview } from "./server/templates/helpers/live_img_preview";
export { live_patch } from "./server/templates/helpers/live_patch";
export type { LiveTitleOptions } from "./server/templates/helpers/live_title";
export { live_title_tag } from "./server/templates/helpers/live_title_tag";
export { options_for_select } from "./server/templates/helpers/options_for_select";
export { submit } from "./server/templates/helpers/submit";

// Forms & Changesets
export { fieldError, newChangesetFactory, visibleErrors } from "./server/changeset/changeset";
export type {
  LiveViewChangeset,
  LiveViewChangesetErrors,
  LiveViewChangesetFactory,
} from "./server/changeset/changeset";
export { bindInputs, createFormFactory, fieldAttrs, toForm } from "./server/changeset/form";
export type {
  BoundInputAttrs,
  CreateFormFactoryOptions,
  LiveForm,
  LiveFormFactory,
  ToFormOptions,
} from "./server/changeset/form";

// Streams
export { LiveStream, LiveStreamRegistry } from "./server/stream/liveStream";
export type {
  LiveStreamInsertEntry,
  LiveViewStreams,
  StreamConfigureOptions,
  StreamInsertOptions,
  StreamInsertTuple,
  StreamOptions,
  StreamWireAnnotation,
} from "./server/stream/liveStream";

// Async
export { AsyncResult, formatAsyncError, toCloneableFailure } from "./server/async/asyncResult";
export type {
  AsyncRenderMeta,
  AsyncResultFailedEmpty,
  AsyncResultFailedStale,
  AsyncResultIdle,
  AsyncResultLoading,
  AsyncResultOk,
  AsyncResultProps,
  AsyncResultReloading,
  AsyncStatus,
} from "./server/async/asyncResult";
export {
  applyStreamAsyncCompletion,
  AsyncTaskManager,
  buildAssignAsyncLoadingPatch,
  buildAssignAsyncSettledPatch,
} from "./server/async/asyncManager";
export type {
  AssignAsyncOptions,
  AsyncOutcome,
  AsyncSettleHandler,
  AsyncTaskCompletion,
  StreamAsyncOptions,
  StreamAsyncPayload,
  UnwrapAsyncResult,
} from "./server/async/asyncManager";

// Uploads
export { UploadConfig, uploadErrors, uploadErrorToString } from "./server/upload/uploadConfig";
export type {
  ExternalUploadMeta,
  UploadConfigOptions,
  UploadErrorCode,
  UploadErrorPair,
} from "./server/upload/uploadConfig";
export { UploadEntry } from "./server/upload/uploadEntry";
export type { UploadEntryInput } from "./server/upload/uploadEntry";

// Client Hooks
export { defineHooks } from "./server/hooks";
export type { ClientHook, HooksOptions, ViewHookContext } from "./server/hooks";

// PubSub
export { BroadcastChannelPubSub } from "./server/pubsub/broadcastChannelPubSub";
export type { BroadcastChannelPubSubOptions } from "./server/pubsub/broadcastChannelPubSub";
export { createDistributedPubSub } from "./server/pubsub/adapter";
export type {
  DistributedPubSub,
  DistributedPubSubOptions,
  PubSubAdapter,
  RemoteUnsubscribe,
} from "./server/pubsub/adapter";
export { SingleProcessPubSub } from "./server/pubsub/singleProcessPubSub";
export type { SingleProcessPubSubOptions } from "./server/pubsub/singleProcessPubSub";
export type {
  Publisher,
  PubSub,
  PubSubPayload,
  Subscriber,
  SubscriberFunction,
  SubscriberId,
} from "./server/pubsub/pubSub";

// Adaptors, Server & Session
export { handleHttpLiveView } from "./server/adaptor/http";
export type { HttpRequestAdaptor } from "./server/adaptor/http";
export { MemoryFileSystemAdaptor } from "./server/adaptor/files";
export type { FileSystemAdaptor, MemoryFileSystemAdaptorOptions } from "./server/adaptor/files";
export { SessionFlashAdaptor } from "./server/adaptor/sessionFlashAdaptor";
export type { CsrfGenerator } from "./server/adaptor/csrfGen";
export type { FlashAdaptor } from "./server/adaptor/flash";
export type { IdGenerator } from "./server/adaptor/idGen";
export type { SerDe } from "./server/adaptor/serDe";
export type { WsAdaptor, WsCloseListener, WsMsgListener } from "./server/adaptor/websocket";
export type { LiveViewServerAdaptor } from "./server/server";
export type { SessionData } from "./server/session";

// MIME
export { mime } from "./server/mime";
export type { MimeSource } from "./server/mime";

// JSX Components, Helpers & Types
export { __jsxAttr, __jsxChild, __jsxComponent, __jsxSpread, CsrfInput, Link } from "./jsx/helpers";
export type { CsrfInputProps, FunctionComponent, LinkProps, LiveViewFC } from "./jsx/helpers";
export { Checkbox, ErrorTag, Form, Input, Select, Textarea } from "./jsx/form";
export type {
  CheckboxProps,
  ErrorTagProps,
  FormProps,
  InputProps,
  SelectOption,
  SelectOptions,
  SelectProps,
  TextareaProps,
} from "./jsx/form";
export { LiveFileInput, LiveImgPreview } from "./jsx/upload";
export type { LiveFileInputProps, LiveImgPreviewProps } from "./jsx/upload";
export type { HTMLAttributes, IntrinsicElementsMap, JSXChild, PhxAttributes, PhxEventAttr } from "./jsx/types";
