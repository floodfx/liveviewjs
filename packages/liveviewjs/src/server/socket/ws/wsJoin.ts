import { AsyncTaskCompletion } from "../../async";
import { AnyLiveInfo, AnyLivePushEvent, matchRoute } from "../../live";
import { Phx } from "../../protocol/phx";
import { PhxReply } from "../../protocol/reply";
import { UploadEntry } from "../../upload";
import { computeStaticChanged, Info, WsLiveViewSocket } from "../liveSocket";
import { PhxJoinPayload } from "../types";
import { WsHandlerConfig, WsHandlerContext } from "./wsContext";
import { cleanupPostReply, viewToRendered } from "./wsRenderPipeline";

export interface WsJoinHooks {
  createSocket(joinId: string, url: URL): WsLiveViewSocket;
  onContextCreated(ctx: WsHandlerContext): void;
  onSendInfo(info: Info<AnyLiveInfo>): void;
  onPushEvent(event: AnyLivePushEvent): void;
  onAsyncComplete(completion: AsyncTaskCompletion): void;
  onComponentAsyncComplete(cid: number, completion: AsyncTaskCompletion): void;
  onReplacedEntries(entries: UploadEntry[]): Promise<void>;
  send(reply: PhxReply.Reply): void;
}

/**
 * Handles a `phx_join` message for a LiveView (`lv:*`) topic:
 * validates route, session CSRF, signed static token, and optional flash transfer token,
 * initializes `WsHandlerContext`, runs `mount` -> `handleParams` -> `render`, and sends
 * the rendered `phx_reply`.
 *
 * Returns `true` when the join succeeded (so the caller can start the heartbeat monitor),
 * or `false` when the join was rejected (e.g., CSRF or static token mismatch).
 */
export async function handleLiveViewJoin(
  msg: Phx.Msg<unknown>,
  config: WsHandlerConfig,
  hooks: WsJoinHooks
): Promise<boolean> {
  const topic = msg[Phx.MsgIdx.topic];
  const payload = msg[Phx.MsgIdx.payload] as unknown as PhxJoinPayload;

  // figure out if we are using url or redirect for join URL
  const { url: urlString, redirect: redirectString } = payload;
  if (urlString === undefined && redirectString === undefined) {
    throw new Error("Join message must have either a url or redirect property");
  }

  const url = new URL((urlString || redirectString)!);

  // route to the LiveView based on the URL
  const matchResult = matchRoute(config.router, url.pathname);
  if (!matchResult) {
    throw Error(`no LiveView found for ${url}`);
  }
  const [liveView, pathParams] = matchResult;

  // extract params, session, static, and flash from payload
  const {
    params: payloadParams,
    session: payloadSession,
    static: payloadStatic,
    flash: payloadFlash,
  } = payload;

  // attempt to deserialize session
  const sessionData = await config.serDe.deserialize(payloadSession);
  // if session csrfToken does not match payload csrfToken, reject join
  if (sessionData._csrf_token !== payloadParams._csrf_token) {
    console.error(
      "Rejecting join due to mismatched csrfTokens",
      sessionData._csrf_token,
      payloadParams._csrf_token
    );
    return false;
  }

  // verify signed data-phx-static token when provided
  if (typeof payloadStatic === "string" && payloadStatic.length > 0) {
    try {
      await config.serDe.deserialize(payloadStatic);
    } catch (err) {
      console.error("Rejecting join due to invalid static token", err);
      return false;
    }
  }

  // deserialize transferred flash token on live_redirect join when provided
  if (typeof payloadFlash === "string" && payloadFlash.length > 0) {
    try {
      const decodedFlash = await config.serDe.deserialize(payloadFlash);
      sessionData.__flash = { ...(decodedFlash as Record<string, string>) };
    } catch (err) {
      console.error("Ignoring invalid flash token on join", err);
      sessionData.__flash = {};
    }
  } else if (redirectString !== undefined) {
    sessionData.__flash = {};
  }

  // success! now let's initialize this liveview
  const socket = hooks.createSocket(topic, url);
  const resolvedManifest =
    typeof config.staticManifest === "function" ? config.staticManifest() : config.staticManifest;
  const isStaticChanged = computeStaticChanged(
    (payloadParams as Record<string, unknown>)["_track_static"],
    resolvedManifest
  );
  socket.setConnectInfo(isStaticChanged, { ...(payloadParams as Record<string, unknown>) });

  const ctx = new WsHandlerContext(
    liveView,
    socket,
    topic, // aka joinId
    msg[Phx.MsgIdx.joinRef],
    payloadParams._csrf_token,
    url,
    sessionData,
    config.flashAdaptor,
    hooks.onSendInfo,
    hooks.onPushEvent,
    hooks.onAsyncComplete,
    hooks.onComponentAsyncComplete
  );
  ctx.routeParams = pathParams.params;
  ctx.routeLayouts = pathParams.layouts ?? [];
  ctx.onReplacedEntries = hooks.onReplacedEntries;
  hooks.onContextCreated(ctx);

  // run initial lifecycle steps for the liveview: mount => handleParams => render
  const queryParams = Object.fromEntries(url.searchParams.entries());
  await ctx.liveView.mount(ctx.socket, sessionData, {
    ...queryParams,
    ...payloadParams,
    ...pathParams.params,
  });
  await ctx.liveView.handleParams(url, ctx.socket, pathParams.params);
  const view = await ctx.liveView.render(ctx.socket.context, ctx.newMeta());

  // convert the view into a parts tree
  const rendered = await viewToRendered(ctx, config, view);

  // send the response and cleanup
  const container: [string, Record<string, string>] | undefined =
    redirectString !== undefined ? ["div", {}] : undefined;
  hooks.send(PhxReply.renderedReply(msg, rendered, config.liveViewVersion, container));
  cleanupPostReply(ctx);
  return true;
}
