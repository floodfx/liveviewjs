import { AsyncResult, createLiveView } from "liveviewjs";

export type AsyncOperationsContext = {
  connection: "connected" | "disconnected";
  greeting: AsyncResult<string>;
  jobStatus: string;
};

export type AsyncOperationsEvents =
  | { type: "load-greeting" }
  | { type: "start-slow" }
  | { type: "cancel-slow" }
  | { type: "run-task-ok" }
  | { type: "load-failing" };

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function errorText(reason: unknown): string {
  if (reason && typeof reason === "object" && "message" in reason) {
    return String((reason as { message: unknown }).message);
  }
  return String(reason);
}

export const asyncOperationsLiveView = createLiveView<AsyncOperationsContext, AsyncOperationsEvents>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      greeting: AsyncResult.ok("idle"),
      jobStatus: "idle",
    });
  },
  handleEvent(event, socket) {
    if (event.type === "load-greeting") {
      socket.assignAsync(
        "greeting",
        async (signal) => {
          await delay(25, signal);
          return "Hello async";
        },
        { reset: true }
      );
    } else if (event.type === "start-slow") {
      socket.assign({ jobStatus: "running" });
      socket.startAsync("slow_job", async (signal) => {
        await delay(10_000, signal);
        return "late";
      });
    } else if (event.type === "cancel-slow") {
      socket.cancelAsync("slow_job");
      socket.assign({ jobStatus: "cancelled" });
    } else if (event.type === "run-task-ok") {
      socket.assign({ jobStatus: "computing" });
      socket.startAsync("summary_job", async (signal) => {
        await delay(25, signal);
        return "42";
      });
    } else if (event.type === "load-failing") {
      socket.assignAsync(
        "greeting",
        async (signal) => {
          await delay(25, signal);
          throw new Error("service_unavailable");
        },
        { reset: true }
      );
    }
  },
  handleAsync(name, outcome, socket) {
    if (name === "summary_job") {
      socket.assign({ jobStatus: outcome.ok ? `done:${outcome.result}` : "failed" });
    } else if (name === "slow_job") {
      socket.assign({ jobStatus: outcome.ok ? `slow:${outcome.result}` : "slow-failed" });
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="async.operations">
        <h1>Async operations</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="greeting-state" data-oracle-state="greeting">
          <AsyncResult
            of={ctx.greeting}
            loading="Loading greeting..."
            failed={(reason) => `Failed: ${errorText(reason)}`}>
            {(val) => val}
          </AsyncResult>
        </p>
        <p id="job-status" data-oracle-state="jobStatus">
          {ctx.jobStatus}
        </p>
        <button id="load-greeting" type="button" phx-click="load-greeting">
          Load greeting
        </button>
        <button id="start-slow" type="button" phx-click="start-slow">
          Start slow
        </button>
        <button id="cancel-slow" type="button" phx-click="cancel-slow">
          Cancel slow
        </button>
        <button id="run-task-ok" type="button" phx-click="run-task-ok">
          Run task
        </button>
        <button id="load-failing" type="button" phx-click="load-failing">
          Load failing
        </button>
      </main>
    );
  },
});
