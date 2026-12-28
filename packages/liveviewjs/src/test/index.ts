/**
 * Zero-dependency in-memory test harness for LiveViewJS (`liveviewjs/test`).
 *
 * Drives the real `WsHandler` Phoenix LiveView 1.2.x protocol engine in-memory with zero
 * HTTP servers, zero ports, zero browsers, and zero `node:*` imports — compatible with
 * Node, Bun, Cloudflare `workerd`, Vitest, Jest, `node --test`, and browsers.
 *
 * @example
 * ```tsx
 * import { createLiveView } from "liveviewjs";
 * import { mountTestLiveView } from "liveviewjs/test";
 *
 * const view = await mountTestLiveView(myLiveView, { url: "/items" });
 * await view.click("button#add");
 * expect(view.hasElement("li.item")).toBe(true);
 * expect(view.lastDiff()?.bytes).toBeLessThan(128);
 * await view.close();
 * ```
 *
 * @module liveviewjs/test
 */

export {
  mountTestLiveView,
  type FlushOptions,
  type FollowRedirectResult,
  type MountTestLiveViewOptions,
  type PendingRedirect,
  type PushedClientEvent,
  type TestLiveViewHandle,
  type WireDiffRecord,
} from "./mountTestLiveView";

export {
  decodeHtmlEntities,
  parseHtml,
  querySelector,
  querySelectorAll,
  type HtmlElementNode,
  type HtmlNode,
  type HtmlTextNode,
  type TestElement,
} from "./selector";
