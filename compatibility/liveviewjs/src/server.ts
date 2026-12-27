import { createServer } from "node:http";
import { resolve } from "node:path";
import express from "express";
import session from "express-session";
import { WebSocketServer } from "ws";
import { NodeExpressLiveViewServer } from "liveviewjs/node";
import { LIVEVIEW_VERSION, pageTemplate, routes, signingSecret, titleOptions } from "./scenarios";
import { sharedPubSub } from "./sharedPubSub";

// Serves shared compatibility scenarios including protocol.lifecycle.basic.
const liveServer = new NodeExpressLiveViewServer(
  routes,
  pageTemplate,
  signingSecret,
  titleOptions,
  {
    liveViewVersion: LIVEVIEW_VERSION,
    pubSub: sharedPubSub,
    staticManifest: {
      "assets/app.js": "assets/app.js",
      "assets/oracle-track.css": "assets/oracle-track-v2.css",
    },
  }
);

const app = express();
app.get("/assets/oracle-track-v1.css", (_req, res) => {
  res.type("text/css; charset=utf-8").send("/* v1 */\n");
});
app.get("/assets/oracle-track-v2.css", (_req, res) => {
  res.type("text/css; charset=utf-8").send("/* v2 */\n");
});
app.use(express.static(resolve(__dirname, "../public")));
app.use(
  session({
    secret: signingSecret,
    resave: false,
    saveUninitialized: true,
    cookie: { httpOnly: true, sameSite: "lax" },
  })
);
app.use(liveServer.httpMiddleware);

const server = createServer(app);
const webSockets = new WebSocketServer({ server });
webSockets.on("connection", liveServer.wsMiddleware);

const port = Number.parseInt(process.env.PORT ?? "4103", 10);
server.listen(port, "127.0.0.1", () => {
  console.log(`LiveViewJS compatibility target listening at http://localhost:${port}`);
});
