import { SessionFlashAdaptor } from "../../adaptor";
import { JsonSerDe } from "../../adaptor/jsonSerDe";
import { createLiveView } from "../../live";
import { Phx } from "../../protocol/phx";
import { SingleProcessPubSub } from "../../pubsub";
import { html } from "../../templates";
import { TestNodeFileSystemAdatptor } from "../../adaptor/testFilesAdatptor";
import { TestWsAdaptor } from "../../test/wsAdaptor";
import { decodeFormParams, isFieldUsed } from "./wsEventHandler";
import { WsHandler } from "./wsHandler";

describe("decodeFormParams & isFieldUsed", () => {
  it("decodes flat keys, Plug bracket notation, repeated keys, _target, and _unused_* markers", () => {
    expect(decodeFormParams("seats=3&_target=seats")).toEqual({
      seats: "3",
      _target: ["seats"],
    });

    expect(
      decodeFormParams(
        "user%5Bname%5D=Alice&user%5Broles%5D%5B%5D=admin&user%5Broles%5D%5B%5D=editor&user%5B_unused_email%5D=&user%5Bemail%5D=&_target=user%5Bname%5D"
      )
    ).toEqual({
      user: {
        name: "Alice",
        roles: ["admin", "editor"],
        _unused_email: "",
        email: "",
      },
      _target: ["user", "name"],
    });

    expect(decodeFormParams("tag=a&tag=b&tag=c")).toEqual({
      tag: ["a", "b", "c"],
    });
  });

  it("blocks prototype pollution and bounds nesting depth and parameter count via qs", () => {
    const protoAttempt = decodeFormParams(
      "__proto__%5Bpolluted%5D=yes&constructor%5Bprototype%5D%5Bpolluted%5D=yes&safe=ok"
    );
    expect((Object.prototype as any).polluted).toBeUndefined();
    expect(({} as any).polluted).toBeUndefined();
    expect(protoAttempt.safe).toBe("ok");

    // Nesting deeper than depth: 5 is bounded rather than recursing arbitrarily
    const deep = decodeFormParams("a[b][c][d][e][f][g][h]=val");
    expect(deep.a.b.c.d.e.f).toEqual({ "[g][h]": "val" });

    // Large parameter counts are capped at parameterLimit: 1000
    const many = Array.from({ length: 1200 }, (_, i) => `k${i}=${i}`).join("&");
    const parsedMany = decodeFormParams(many);
    expect(Object.keys(parsedMany)).toHaveLength(1000);
    expect(parsedMany.k0).toBe("0");
    expect(parsedMany.k999).toBe("999");
    expect(parsedMany.k1000).toBeUndefined();

    // Repeated _target uses the last target value
    expect(decodeFormParams("_target=first&_target=user%5Bemail%5D")).toEqual({
      _target: ["user", "email"],
    });
  });

  it("tracks used vs _unused_* fields across flat, bracket, dot, and array paths", () => {
    const changeParams = decodeFormParams(
      "profile%5Bname%5D=Alice&profile%5B_unused_email%5D=&profile%5Bemail%5D=&_unused_bio=&bio="
    );

    expect(isFieldUsed(changeParams, ["profile", "name"])).toBe(true);
    expect(isFieldUsed(changeParams, ["profile", "email"])).toBe(false);
    expect(isFieldUsed(changeParams, "profile[email]")).toBe(false);
    expect(isFieldUsed(changeParams, "profile.email")).toBe(false);
    expect(isFieldUsed(changeParams, "bio")).toBe(false);
    expect(isFieldUsed(changeParams, ["missing", "field"])).toBe(false);
    expect(isFieldUsed(undefined, "email")).toBe(false);

    // On phx-submit, Phoenix omits _unused_* markers so all fields are considered used
    const submitParams = decodeFormParams("profile%5Bname%5D=Alice&profile%5Bemail%5D=");
    expect(isFieldUsed(submitParams, ["profile", "name"])).toBe(true);
    expect(isFieldUsed(submitParams, ["profile", "email"])).toBe(true);
  });

  it("strictly validates _csrf_token when present, allows omission without warning, and merges payload.meta._target", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const sent: string[] = [];
    const wsa = new TestWsAdaptor((msg) => sent.push(msg));
    const receivedEvents: any[] = [];

    const lv = createLiveView<{ name: string }>({
      mount(socket) {
        socket.assign({ name: "" });
      },
      handleEvent(event, socket) {
        receivedEvents.push(event);
        if (event.type === "validate" && event.profile?.name) {
          socket.assign({ name: event.profile.name });
        }
      },
      render(ctx) {
        return html`<form><input name="profile[name]" value="${ctx.name}" /></form>`;
      },
    });

    new WsHandler(wsa, {
      router: { "/form": lv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      serDe: new JsonSerDe(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    const joinId = "lv:phx-form-1";
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "1",
        "1",
        joinId,
        "phx_join",
        {
          url: "http://localhost:4001/form",
          params: { _csrf_token: "valid-csrf", _mounts: 0 },
          session: JSON.stringify({ _csrf_token: "valid-csrf" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );

    // 1. Omitted _csrf_token succeeds cleanly with no console.warn and merges meta._target
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "1",
        "2",
        joinId,
        "event",
        {
          type: "form",
          event: "validate",
          value: "profile%5Bname%5D=Alice&profile%5B_unused_email%5D=&profile%5Bemail%5D=",
          meta: { _target: "profile[name]" },
        },
      ])
    );
    expect(warnSpy).not.toHaveBeenCalled();
    expect(receivedEvents).toHaveLength(1);
    expect(receivedEvents[0]).toEqual({
      type: "validate",
      profile: { name: "Alice", _unused_email: "", email: "" },
      _target: ["profile", "name"],
    });

    // 2. Valid _csrf_token passes
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "1",
        "3",
        joinId,
        "event",
        {
          type: "form",
          event: "validate",
          value: "_csrf_token=valid-csrf&profile%5Bname%5D=Bob",
        },
      ])
    );
    expect(receivedEvents).toHaveLength(2);

    // 3. Mismatched _csrf_token is strictly rejected
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "1",
        "4",
        joinId,
        "event",
        {
          type: "form",
          event: "validate",
          value: "_csrf_token=tampered&profile%5Bname%5D=Mallory",
        },
      ])
    );
    expect(receivedEvents).toHaveLength(2);
    expect(errSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
    errSpy.mockRestore();
  });
});
