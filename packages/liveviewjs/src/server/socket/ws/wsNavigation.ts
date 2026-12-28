import { matchRoute } from "../../live";
import { Phx } from "../../protocol/phx";
import { PhxReply } from "../../protocol/reply";
import { WsHandlerConfig, WsHandlerContext } from "./wsContext";
import { cleanupPostReply, viewToDiff } from "./wsRenderPipeline";

export type SendReplyFn = (reply: PhxReply.Reply) => void;

export function setPendingNav(
  ctx: WsHandlerContext | undefined,
  navEvent: "live_redirect" | "live_patch",
  path: string,
  params?: URLSearchParams,
  replaceHistory: boolean = false
): void {
  const to = params && params.toString().length > 0 ? `${path}?${params}` : path;
  const kind: "push" | "replace" = replaceHistory ? "replace" : "push";
  if (ctx) {
    ctx.pendingNav = { type: navEvent, to, kind };
  }
}

export async function finalizePendingNav(
  ctx: WsHandlerContext,
  config: WsHandlerConfig,
  replyMsg: Phx.Msg | null,
  send: SendReplyFn
): Promise<void> {
  const nav = ctx.pendingNav;
  if (!nav) {
    return;
  }
  ctx.pendingNav = undefined;

  if (nav.type === "live_patch") {
    const prevUrl = ctx.url;
    const prevRouteParams = ctx.routeParams;
    const prevRouteLayouts = ctx.routeLayouts;
    try {
      const nextUrl = new URL(nav.to, ctx.url);
      ctx.url = nextUrl;
      ctx.socket.setUrl(nextUrl);
      const patchedMatch = matchRoute(config.router, nextUrl.pathname);
      if (patchedMatch) {
        ctx.routeParams = patchedMatch[1].params;
        if (patchedMatch[0] === ctx.liveView && patchedMatch[1].layouts) {
          ctx.routeLayouts = patchedMatch[1].layouts;
        }
      }
      await ctx.liveView.handleParams(nextUrl, ctx.socket, ctx.routeParams);
      if (ctx.pendingNav) {
        await finalizePendingNav(ctx, config, replyMsg, send);
        return;
      }
      const view = await ctx.liveView.render(ctx.socket.context, ctx.newMeta());
      const diff = await viewToDiff(ctx, config, view);
      send(PhxReply.livePatch(ctx.joinRef, ctx.joinId, { kind: nav.kind, to: nav.to }));
      if (replyMsg) {
        send(Object.keys(diff).length > 0 ? PhxReply.diffReply(replyMsg, diff) : PhxReply.okReply(replyMsg, {}));
      } else if (Object.keys(diff).length > 0) {
        send(PhxReply.diff(ctx.joinRef, ctx.joinId, diff));
      }
      cleanupPostReply(ctx);
      return;
    } catch (err) {
      ctx.url = prevUrl;
      ctx.socket.setUrl(prevUrl);
      ctx.routeParams = prevRouteParams;
      ctx.routeLayouts = prevRouteLayouts;
      throw err;
    }
  }

  if (nav.type === "live_redirect") {
    const flashMap = ctx.getFlashMap();
    const opts: { kind: "push" | "replace"; to: string; flash?: string } = {
      kind: nav.kind,
      to: nav.to,
    };
    if (Object.keys(flashMap).length > 0) {
      opts.flash = await config.serDe.serialize(flashMap);
    }
    if (replyMsg) {
      send(PhxReply.okReply(replyMsg, { live_redirect: opts }));
    } else {
      send(PhxReply.liveRedirect(ctx.joinRef, ctx.joinId, opts));
    }
    return;
  }

  if (nav.type === "redirect") {
    const opts = { to: nav.to };
    if (replyMsg) {
      send(PhxReply.okReply(replyMsg, { redirect: opts }));
    } else {
      send(PhxReply.redirect(ctx.joinRef, ctx.joinId, opts));
    }
  }
}

export async function handleLivePatchMessage(
  ctx: WsHandlerContext,
  config: WsHandlerConfig,
  msg: Phx.Msg<unknown>,
  send: SendReplyFn
): Promise<void> {
  // two cases of live_patch: client-side (click on link / popstate) or legacy server-side
  const payload = msg[Phx.MsgIdx.payload] as Phx.LivePatchPayload | Phx.LiveNavPushPayload;
  const prevUrl = ctx.url;
  const prevRouteParams = ctx.routeParams;
  const prevRouteLayouts = ctx.routeLayouts;
  try {
    if (Object.prototype.hasOwnProperty.call(payload, "url")) {
      ctx.clearAllFlash();
      const url = new URL((payload as Phx.LivePatchPayload).url);
      ctx.url = url;
      ctx.socket.setUrl(url);
      const patchedMatch = matchRoute(config.router, url.pathname);
      if (patchedMatch) {
        ctx.routeParams = patchedMatch[1].params;
        if (patchedMatch[0] === ctx.liveView && patchedMatch[1].layouts) {
          ctx.routeLayouts = patchedMatch[1].layouts;
        }
      }
      await ctx.liveView.handleParams(url, ctx.socket, ctx.routeParams);
      if (ctx.pendingNav) {
        await finalizePendingNav(ctx, config, msg, send);
        return;
      }
      const view = await ctx.liveView.render(ctx.socket.context, ctx.newMeta());
      const diff = await viewToDiff(ctx, config, view);
      send(Object.keys(diff).length > 0 ? PhxReply.diffReply(msg, diff) : PhxReply.okReply(msg, {}));
      cleanupPostReply(ctx);
    } else {
      const { to } = payload as Phx.LiveNavPushPayload;
      ctx.url = new URL(to, ctx.url);
      ctx.socket.setUrl(ctx.url);
      await ctx.liveView.handleParams(ctx.url, ctx.socket);
      send(msg as PhxReply.Reply);
    }
  } catch (err) {
    ctx.url = prevUrl;
    ctx.socket.setUrl(prevUrl);
    ctx.routeParams = prevRouteParams;
    ctx.routeLayouts = prevRouteLayouts;
    throw err;
  }
}

export async function handleLiveRedirectMessage(
  ctx: WsHandlerContext,
  msg: Phx.Msg<unknown>,
  send: SendReplyFn
): Promise<void> {
  const payload = msg[Phx.MsgIdx.payload] as Phx.LiveNavPushPayload;
  const { to } = payload;
  const prevUrl = ctx.url;
  try {
    // to is relative so need to provide the urlBase determined on initial join
    ctx.url = new URL(to, ctx.url);
    ctx.socket.setUrl(ctx.url);
    // let the `LiveView` update its context based on the new url
    await ctx.liveView.handleParams(ctx.url, ctx.socket);
    // send the message on to the client
    send(msg as PhxReply.Reply);
  } catch (err) {
    ctx.url = prevUrl;
    ctx.socket.setUrl(prevUrl);
    throw err;
  }
}
