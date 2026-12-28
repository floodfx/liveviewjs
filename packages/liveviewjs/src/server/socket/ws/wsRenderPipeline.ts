import { applyLayouts, LiveViewTemplate } from "../../live";
import {
  deepDiff,
  encodeTemplateStatics,
  Parts,
  preserveEmptyComprehensions,
  safe,
  stripStreamPayloadsForStorage,
} from "../../templates";
import { WsHandlerConfig, WsHandlerContext } from "./wsContext";
import { ComponentDiffFlush } from "./wsLiveComponents";

export async function maybeWrapView(
  ctx: WsHandlerContext,
  config: WsHandlerConfig,
  view: LiveViewTemplate
): Promise<LiveViewTemplate> {
  if (ctx.routeLayouts.length > 0) {
    view = await applyLayouts(view, ctx.routeLayouts, {
      url: ctx.url,
      params: ctx.routeParams,
      session: ctx.sessionData,
      flash: ctx.getFlashMap(),
    });
  }
  if (config.wrapperTemplate) {
    view = await config.wrapperTemplate(ctx.sessionData, safe(view));
  }
  return view;
}

export function maybeAddEventsToParts(ctx: WsHandlerContext, parts: Parts): Parts {
  if (ctx.pushEvents.length > 0) {
    const events = structuredClone(ctx.pushEvents);
    ctx.pushEvents = []; // reset
    // map events to tuples of [type, values]
    const e = events.map((event) => {
      const { type, ...values } = event;
      return [type, values];
    });
    return {
      ...parts,
      e,
    };
  }
  return parts;
}

export function maybeAddTitleToView(ctx: WsHandlerContext, parts: Parts): Parts {
  if (ctx.hasPageTitleChanged) {
    const t = ctx.pageTitle; // resets changed flag
    parts = {
      ...parts,
      t,
    };
  }
  return parts;
}

export async function viewToRendered(
  ctx: WsHandlerContext,
  config: WsHandlerConfig,
  view: LiveViewTemplate
): Promise<Parts> {
  // step 1: if provided, wrap the rendered `LiveView` inside route layouts / root template
  view = await maybeWrapView(ctx, config, view);

  // step 2: store raw root parts (without transient c/e/t keys or retained stream item payloads) for later diffing
  const rawParts = view.partsTree(true);
  ctx.parts = stripStreamPayloadsForStorage(rawParts);

  // step 3: add any `LiveComponent` renderings to the parts tree
  let parts: Parts = rawParts;
  const { c } = ctx.components.flushDiffs();
  if (c) {
    parts = { ...parts, c };
  }

  // step 4: add any push events to the parts tree
  parts = maybeAddEventsToParts(ctx, parts);

  // step 5: if set, add the page title to the parts tree
  parts = maybeAddTitleToView(ctx, parts);

  return encodeTemplateStatics(parts, true);
}

export async function viewToDiff(
  ctx: WsHandlerContext,
  config: WsHandlerConfig,
  view: LiveViewTemplate
): Promise<Parts> {
  // wrap in route layouts / root template if configured
  view = await maybeWrapView(ctx, config, view);

  // diff the new view with the old view
  const prevParts = ctx.parts;
  const newParts = preserveEmptyComprehensions(prevParts, view.partsTree(true));
  let diff = deepDiff(prevParts, newParts);
  // store newParts (without transient c/e/t keys or old stream item payloads) for future diffs
  ctx.parts = stripStreamPayloadsForStorage(newParts, prevParts);

  // now add the changed components, events, and title parts
  const { c, previousComponents } = ctx.components.flushDiffs();
  if (c) {
    for (const [slotKey, slotVal] of Object.entries(newParts)) {
      if (typeof slotVal === "number" && c[String(slotVal)] !== undefined) {
        diff[slotKey] = slotVal;
      }
    }
    diff = { ...diff, c };
  }
  diff = maybeAddEventsToParts(ctx, diff);
  diff = maybeAddTitleToView(ctx, diff);
  const prevForEncoding =
    Object.keys(previousComponents).length > 0 ? { ...prevParts, c: previousComponents } : prevParts;
  return encodeTemplateStatics(diff, Array.isArray(diff.s), prevForEncoding);
}

export function componentDiffToWire(ctx: WsHandlerContext, result: ComponentDiffFlush): Parts {
  let compDiff: Parts = result.c ? { c: result.c } : {};
  compDiff = maybeAddEventsToParts(ctx, compDiff);
  compDiff = maybeAddTitleToView(ctx, compDiff);
  return encodeTemplateStatics(
    compDiff,
    false,
    Object.keys(result.previousComponents).length > 0 ? { c: result.previousComponents } : undefined
  );
}

export function cleanupPostReply(ctx: WsHandlerContext): void {
  // do post-send lifecycle step
  ctx.socket.updateContextWithTempAssigns();
  ctx.socket.pruneStreams();
  ctx.components.pruneStreams();
}
