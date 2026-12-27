import { AsyncResult, createLiveView } from "liveviewjs";

export interface ProfileSummary {
  name: string;
  role: string;
}

export type TsxAsyncContext = {
  profile: AsyncResult<ProfileSummary>;
  auditStatus: string;
};

export type TsxAsyncEvents =
  | { type: "refresh-profile" }
  | { type: "run-audit" }
  | { type: "cancel-audit" };

export const tsxAsyncLiveView = createLiveView<TsxAsyncContext, TsxAsyncEvents>({
  mount(socket) {
    socket.assign({ auditStatus: "idle" });
    socket.assignAsync("profile", async (signal) => {
      if (signal.aborted) throw new Error("aborted");
      return { name: "Ada Lovelace", role: "Principal Engineer" };
    });
  },
  handleEvent(event, socket) {
    if (event.type === "refresh-profile") {
      socket.assignAsync("profile", async () => ({
        name: "Ada Lovelace",
        role: "Distinguished Engineer",
      }));
    } else if (event.type === "run-audit") {
      socket.assign({ auditStatus: "running" });
      socket.startAsync(
        "audit",
        async () => "passed",
        (outcome, socket) => {
          socket.assign({
            auditStatus: outcome.ok ? `complete:${outcome.result}` : `failed:${outcome.error}`,
          });
        }
      );
    } else if (event.type === "cancel-audit") {
      socket.cancelAsync("audit");
      socket.assign({ auditStatus: "cancelled" });
    }
  },
  render(ctx) {
    return (
      <section class="async-demo">
        <h1>Async Operations</h1>
        <div id="profile-panel">
          <AsyncResult
            of={ctx.profile}
            loading={<p class="loading">Loading profile...</p>}
            failed={(err) => <p class="error">Failed: {err}</p>}>
            {(profile, { reloading }) => (
              <p class="profile" aria-busy={reloading}>
                {profile.name} — {profile.role}
                {reloading ? " (Refreshing...)" : ""}
              </p>
            )}
          </AsyncResult>
        </div>
        <p id="audit-status">{ctx.auditStatus}</p>
        <button type="button" phx-click="refresh-profile">
          Refresh profile
        </button>
        <button type="button" phx-click="run-audit">
          Run audit
        </button>
        <button type="button" phx-click="cancel-audit">
          Cancel audit
        </button>
      </section>
    );
  },
});
