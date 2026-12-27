import { Parts } from "../templates";
import { UploadConfigOptions, UploadErrorPair } from "../upload";
import { Phx } from "./phx";

export const DEFAULT_LIVEVIEW_VERSION = "1.2.18";

/**
 * PhxReply is a namespace for Phx protocol related types and functions typically send from the server to the client.
 */
export namespace PhxReply {
  //TODO can we union multiple tuple types to make this more strict?
  /**
   * Reply are the messages typically send from the server to the client.
   */
  export type Reply = [
    joinRef: string | null,
    msgRef: string | null,
    topic: string,
    event: "phx_reply" | "phx_close" | "diff" | "live_redirect" | "live_patch" | "redirect",
    payload:
      | {
          status?: Status;
          response?: Response;
        }
      | Parts // for diff
      | Phx.LiveNavPushPayload // for live_redirect and live_patch
      | { to: string; flash?: string } // for redirect
  ];

  /**
   * Response contains different properties depending on the reply type.
   */
  export type Response = {
    rendered?: { [key: string]: unknown };
    liveview_version?: string;
    container?: [string, Record<string, string>];
    diff?: { [key: string]: unknown };
    config?: UploadConfigOptions;
    entries?: { [key: string]: unknown };
    errors?: Record<string, string[]>;
    error?: UploadErrorPair[];
    ref?: string;
    reason?: string;
    limit?: number;
    cids?: number[];
    live_redirect?: { to: string; kind: "push" | "replace"; flash?: string };
    redirect?: { to: string };
  };

  /**
   * Status is the status of the reply.
   */
  export type Status = "ok" | "error";

  /**
   * renderedReply builds a reply that contains the full rendered HTML for a LiveView.
   * @param msg the original, incoming message (used to get the joinRef, msgRef, and topic)
   * @param parts the "tree" of parts that will be used to render the client-side LiveView
   * @param liveViewVersion optional Phoenix LiveView version advertised to the client
   * @returns the reply message
   */
  export function renderedReply(
    msg: Phx.Msg,
    parts: Parts,
    liveViewVersion?: string,
    container?: [string, Record<string, string>]
  ): Reply {
    return [
      msg[Phx.MsgIdx.joinRef],
      msg[Phx.MsgIdx.msgRef],
      msg[Phx.MsgIdx.topic],
      "phx_reply",
      {
        status: "ok",
        response: {
          rendered: parts,
          ...(liveViewVersion ? { liveview_version: liveViewVersion } : {}),
          ...(container ? { container } : {}),
        },
      },
    ];
  }

  /**
   * diff builds a diff message which only contains the parts of the LiveView that have changed.
   * As opposed to "diffReply" messages, "diff" messages are sent without an original, incoming message but rather because of
   * a "server-side" event that triggers a change in the `LiveView`
   * @param joinRef optional joinRef
   * @param topic the topic (typically the LiveView's socket id)
   * @param diff the "diffed" parts of the LiveView that have changed
   * @returns a diff message
   */
  export function diff(joinRef: string | null, topic: string, diff: Parts): Reply {
    return [joinRef, null, topic, "diff", diff];
  }

  /**
   * diffReply builds a diff reply message which only contains the parts of the LiveView that have changed.
   * As opposed to "diff" messages, "diffReply" messages are sent in response to an incoming message from the client.
   * @param msg the original, incoming message (used to get the joinRef, msgRef, and topic)
   * @param diff the "diffed" parts of the LiveView that have changed
   * @returns a diff reply message
   */
  export function diffReply(msg: Phx.Msg, diff: Parts): Reply {
    return [
      msg[Phx.MsgIdx.joinRef],
      msg[Phx.MsgIdx.msgRef],
      msg[Phx.MsgIdx.topic],
      "phx_reply",
      {
        status: "ok",
        response: {
          diff,
        },
      },
    ];
  }

  /**
   * allowUploadReply builds a reply that contains the upload configuration, the entries to be uploaded,
   * and the "diff" of the LiveView that will be used to render the client-side LiveView.
   * It is part of the file upload messages flow.
   * @param msg the original, incoming message (used to get the joinRef, msgRef, and topic)
   * @param diff the "tree" of parts that will be used to render the client-side LiveView
   * @param config the upload configuration
   * @param entries the entries to be uploaded
   * @returns the reply message
   */
  export function allowUploadReply(
    msg: Phx.Msg,
    diff: Parts,
    ref: string,
    config: {
      chunk_size: number;
      chunk_timeout: number;
      max_entries: number;
      max_file_size: number;
    },
    entries: { [key: string]: unknown },
    errors: Record<string, string[]> = {}
  ): Reply {
    return [
      msg[Phx.MsgIdx.joinRef],
      msg[Phx.MsgIdx.msgRef],
      msg[Phx.MsgIdx.topic],
      "phx_reply",
      {
        status: "ok",
        response: {
          ...(Object.keys(diff).length > 0 ? { diff } : {}),
          config,
          entries,
          errors,
          ref,
        },
      },
    ];
  }

  /**
   * allowUploadErrorReply builds a preflight rejection reply matching Phoenix 1.2.18.
   */
  export function allowUploadErrorReply(
    msg: Phx.Msg,
    diff: Parts,
    ref: string,
    error: UploadErrorPair[]
  ): Reply {
    return [
      msg[Phx.MsgIdx.joinRef],
      msg[Phx.MsgIdx.msgRef],
      msg[Phx.MsgIdx.topic],
      "phx_reply",
      {
        status: "ok",
        response: {
          ...(Object.keys(diff).length > 0 ? { diff } : {}),
          ref,
          error,
        },
      },
    ];
  }

  /**
   * okReply builds a generic `phx_reply` with status `"ok"` and an arbitrary response payload.
   */
  export function okReply(msg: Phx.Msg, response: Response = {}): Reply {
    return [
      msg[Phx.MsgIdx.joinRef],
      msg[Phx.MsgIdx.msgRef],
      msg[Phx.MsgIdx.topic],
      "phx_reply",
      {
        status: "ok",
        response,
      },
    ];
  }

  /**
   * errorReply builds a generic `phx_reply` with status `"error"` and an error response payload.
   */
  export function errorReply(msg: Phx.Msg, response: Response = {}): Reply {
    return [
      msg[Phx.MsgIdx.joinRef],
      msg[Phx.MsgIdx.msgRef],
      msg[Phx.MsgIdx.topic],
      "phx_reply",
      {
        status: "error",
        response,
      },
    ];
  }

  /**
   * close builds a `phx_close` message for closing a joined channel (such as `lvu:*`).
   */
  export function close(joinRef: string | null, msgRef: string | null, topic: string): Reply {
    return [joinRef, msgRef, topic, "phx_close", {}];
  }

  /**
   * Pushes a server-initiated `live_patch` envelope.
   */
  export function livePatch(
    joinRef: string | null,
    topic: string,
    opts: { kind: "push" | "replace"; to: string }
  ): Reply {
    return [joinRef, null, topic, "live_patch", opts];
  }

  /**
   * Pushes a server-initiated `live_redirect` envelope (e.g. from `handleInfo`).
   */
  export function liveRedirect(
    joinRef: string | null,
    topic: string,
    opts: { kind: "push" | "replace"; to: string; flash?: string }
  ): Reply {
    return [joinRef, null, topic, "live_redirect", opts];
  }

  /**
   * Pushes a server-initiated full HTTP `redirect` envelope (e.g. from `handleInfo`).
   */
  export function redirect(joinRef: string | null, topic: string, opts: { to: string; flash?: string }): Reply {
    return [joinRef, null, topic, "redirect", opts];
  }

  /**
   * heartbeat builds a heartbeat reply message which is used to respond to a heartbeat message from the client.
   * @param msg the original, incoming message (used to get the joinRef, msgRef, and topic)
   * @returns a heartbeat reply message
   */
  export function heartbeat(msg: Phx.Msg): Reply {
    return [
      null,
      msg[Phx.MsgIdx.msgRef],
      "phoenix",
      "phx_reply",
      {
        status: "ok",
        response: {},
      },
    ];
  }

  /**
   * serialize serializes a reply message to a string.
   * @param msg the message to serialize
   * @returns a string representation of the message
   */
  export function serialize(msg: Reply): string {
    return JSON.stringify(msg);
  }
}
