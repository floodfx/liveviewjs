using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (
  services = [
    (name = "main", worker = .liveviewWorker),
  ],
  sockets = [
    (name = "http", address = "127.0.0.1:4105", http = (), service = "main"),
  ],
);

const liveviewWorker :Workerd.Worker = (
  modules = [
    (name = "worker", esModule = embed "server-workerd.mjs"),
  ],
  compatibilityDate = "2026-12-01",
  compatibilityFlags = ["nodejs_compat"],
);
