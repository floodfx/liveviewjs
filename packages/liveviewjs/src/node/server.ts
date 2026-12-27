import { NextFunction, Request, RequestHandler, Response } from "express";
import { nanoid } from "nanoid";
import WebSocket from "ws";
import {
  DEFAULT_LIVEVIEW_VERSION,
  FileSystemAdaptor,
  FlashAdaptor,
  handleHttpLiveView,
  HttpRequestAdaptor,
  LiveTitleOptions,
  LiveViewHtmlPageTemplate,
  LiveViewRouter,
  LiveViewServerAdaptor,
  LiveViewWrapperTemplate,
  matchRoute,
  PubSub,
  SerDe,
  SessionData,
  SessionFlashAdaptor,
  SingleProcessPubSub,
  StaticAssetManifest,
  WsHandler,
  WsHandlerConfig,
} from "../server";
import { NodeFileSystemAdaptor } from "./fsAdaptor";
import { NodeJwtSerDe } from "./jwtSerDe";
import { NodeWsAdaptor } from "./wsAdaptor";

export interface NodeExpressLiveViewServerOptions {
  serDe?: SerDe;
  pubSub?: PubSub;
  flashAdaptor?: FlashAdaptor;
  fileSystemAdaptor?: FileSystemAdaptor;
  wrapperTemplate?: LiveViewWrapperTemplate;
  /** Phoenix LiveView protocol version advertised in successful join replies. */
  liveViewVersion?: string;
  /** Latest tracked static asset manifest for Phoenix 1.2.18 `staticChanged` detection. */
  staticManifest?: StaticAssetManifest;
  onError?: (err: any) => void;
  debug?: (msg: string) => void;
}

type WsRequestHandler = (ws: WebSocket) => WsHandler;

export class NodeExpressLiveViewServer implements LiveViewServerAdaptor<RequestHandler, WsRequestHandler> {
  private router: LiveViewRouter;
  private serDe: SerDe;
  private flashAdapter: FlashAdaptor;
  private pubSub: PubSub;
  private fileSystem: FileSystemAdaptor;
  private htmlPageTemplate: LiveViewHtmlPageTemplate;
  private liveTitleOptions: LiveTitleOptions;
  private wrapperTemplate?: LiveViewWrapperTemplate;
  #config: WsHandlerConfig;

  constructor(
    router: LiveViewRouter,
    htmlPageTemplate: LiveViewHtmlPageTemplate,
    signingSecret: string,
    liveTitleOptions: LiveTitleOptions,
    options?: NodeExpressLiveViewServerOptions
  ) {
    this.router = router;
    this.serDe = options?.serDe ?? new NodeJwtSerDe(signingSecret);
    this.flashAdapter = options?.flashAdaptor ?? new SessionFlashAdaptor();
    this.pubSub = options?.pubSub ?? new SingleProcessPubSub();
    this.fileSystem = options?.fileSystemAdaptor ?? new NodeFileSystemAdaptor();
    this.htmlPageTemplate = htmlPageTemplate;
    this.liveTitleOptions = liveTitleOptions;
    this.wrapperTemplate = options?.wrapperTemplate;
    this.#config = {
      router: this.router,
      fileSysAdaptor: this.fileSystem,
      serDe: this.serDe,
      wrapperTemplate: this.wrapperTemplate,
      flashAdaptor: this.flashAdapter,
      pubSub: this.pubSub,
      liveViewVersion: options?.liveViewVersion ?? DEFAULT_LIVEVIEW_VERSION,
      staticManifest: options?.staticManifest,
      onError: options?.onError,
      debug: options?.debug,
    };
  }

  get wsMiddleware(): WsRequestHandler {
    return (ws) => new WsHandler(new NodeWsAdaptor(ws), this.#config);
  }

  get httpMiddleware(): RequestHandler {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const adaptor = new ExpressRequestAdaptor(req, res, this.serDe);
        const { getRequestPath } = adaptor;

        // look up LiveView for route
        const matchResult = matchRoute(this.router, getRequestPath());
        if (!matchResult) {
          // no LiveView found for route so call next() to
          // let a possible downstream route handle the request
          next();
          return;
        }
        const [liveview, mr] = matchResult;

        // defer to liveviewjs to handle the request
        const rootViewHtml = await handleHttpLiveView(
          nanoid,
          nanoid,
          liveview,
          adaptor,
          this.htmlPageTemplate,
          mr.params,
          this.liveTitleOptions,
          this.wrapperTemplate
        );

        // check if LiveView calls for a redirect and if so, do it
        if (adaptor.redirect) {
          res.redirect(adaptor.redirect);
          return;
        }

        // otherwise render the LiveView HTML
        res.format({
          html: () => {
            res.send(rootViewHtml);
          },
        });
      } catch (error) {
        next(error);
      }
    };
  }
}

/**
 * Express specific adaptor for mapping HTTP requests to LiveViews
 */
class ExpressRequestAdaptor implements HttpRequestAdaptor {
  redirect: string | undefined;
  private req: Request;
  private res: Response;
  private serDe: SerDe;
  constructor(req: Request, res: Response, serDe: SerDe) {
    this.req = req;
    this.res = res;
    this.serDe = serDe;
  }

  getSessionData = (): SessionData => {
    // note: req.session is added by express-session middleware
    return (this.req as Request & { session?: SessionData }).session ?? {};
  };
  getRequestParameters = (): { [key: string]: any } => {
    return this.req.query;
  };
  getRequestUrl = (): URL => {
    // build the URL from the request
    const fullUrl = this.req.protocol + "://" + this.req.get("host") + this.req.originalUrl;
    return new URL(fullUrl);
  };
  getRequestPath = (): string => {
    return this.req.path;
  };
  onRedirect = (to: string) => {
    this.redirect = to;
  };
  getSerDe = (): SerDe => {
    return this.serDe;
  };
}
