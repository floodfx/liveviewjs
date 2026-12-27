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
  bindings = [
    (name = "ORACLE_ROOM", durableObjectNamespace = "OracleRoom"),
  ],
  durableObjectNamespaces = [
    (className = "OracleRoom", uniqueKey = "liveviewjs-oracle-room"),
  ],
  durableObjectStorage = (inMemory = void),
  compatibilityDate = "2026-12-01",
  compatibilityFlags = ["nodejs_compat"],
);
