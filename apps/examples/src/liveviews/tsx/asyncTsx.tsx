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
      <section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1>Async Operations</h1>
        <div
          id="profile-panel"
          class="my-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm text-slate-800"
        >
          <AsyncResult
            of={ctx.profile}
            loading={<p class="text-slate-500">Loading profile...</p>}
            failed={(err) => <p class="font-medium text-rose-600">Failed: {err}</p>}>
            {(profile, { reloading }) => (
              <p class="font-medium text-slate-900" aria-busy={reloading}>
                {profile.name} — {profile.role}
                {reloading ? " (Refreshing...)" : ""}
              </p>
            )}
          </AsyncResult>
        </div>
        <p id="audit-status" class="mb-4 font-mono text-sm text-slate-600">
          {ctx.auditStatus}
        </p>
        <div class="flex flex-wrap gap-2">
          <button type="button" phx-click="refresh-profile">
            Refresh profile
          </button>
          <button type="button" phx-click="run-audit">
            Run audit
          </button>
          <button type="button" phx-click="cancel-audit">
            Cancel audit
          </button>
        </div>
      </section>
    );
  },
});
