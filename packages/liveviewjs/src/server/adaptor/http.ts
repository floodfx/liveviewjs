import {
  AnyLiveContext,
  applyLayouts,
  HttpLiveComponentSocket,
  LayoutComponent,
  LiveComponent,
  LiveView,
  LiveViewHtmlPageTemplate,
  LiveViewTemplate,
  LiveViewWrapperTemplate,
  PathParams,
  resolveCascadingLayout,
} from "../live";
import { SessionData } from "../session";
import { DEFAULT_LIVEVIEW_VERSION } from "../protocol/reply";
import { HttpLiveViewSocket } from "../socket/liveSocket";
import { html, HtmlSafeString, safe } from "../templates";
import { LiveTitleOptions } from "../templates/helpers/live_title";
import { CsrfGenerator } from "./csrfGen";
import { IdGenerator } from "./idGen";
import { SerDe } from "./serDe";

/**
 * An interface that represents how to extract required data from an HTTP server request (such as Express, Koa, etc in the
 * Node ecosystem or Oak on the Deno ecosystem) for handling a LiveView http request.
 */
export interface HttpRequestAdaptor {
  /**
   * Make available SessionData from the HTTP request
   */
  getSessionData: () => SessionData;
  /**
   * Expose the HTTP request URL
   */
  getRequestUrl: () => URL;
  /**
   * Expose the path of the HTTP request URL
   */
  getRequestPath: () => string;
  /**
   * Callback to the adaptor that a redirect should be perfermed with the given url
   */
  onRedirect: (toUrl: string) => void;
  /**
   * Make available the SerDe for serializing and deserializing session data.
   */
  getSerDe: () => SerDe;
}

function injectPhxComponentAttr(view: LiveViewTemplate, cid: number): LiveViewTemplate {
  if (!(view instanceof HtmlSafeString) || view.statics.length === 0) {
    return view;
  }
  const first = view.statics[0];
  if (/\bdata-phx-component=/.test(first)) {
    return view;
  }
  const updatedFirst = first.replace(/^(\s*<[a-zA-Z][a-zA-Z0-9-]*)(?=[\s>\/]|$)/, `$1 data-phx-component="${cid}"`);
  if (updatedFirst === first) {
    return view;
  }
  return new HtmlSafeString([updatedFirst, ...view.statics.slice(1)], view.dynamics, view.isLiveComponent, view.isRoot);
}

/**
 * Use the given inputs to handle (e.g. generate the HTML) for the requested LiveView. Usually this
 * is called via HTTP server middleware that determines if a request is to a LiveView and if so,
 * creates and passes all of the required inputs to this function
 * @param idGenerator the @{IdGenerator} to use to generate unique IDs for the HTTP request and web socket connection
 * @param csrfGenerator the @{CsrfGenerator} to use to generate unique CSRF tokens to protect against CSRF attacks
 * @param liveView the @{LiveView} to render
 * @param adaptor the @{HttpRequestAdaptor} to use to extract required data from the HTTP request
 * @param rootTemplateRenderer the @{LiveViewTemplate} which this @{LiveView} is rendered within (typically reused across all LiveViews)
 * @param pageTitleDefaults optional @{PageTitleDefaults} to use to set the page title for the LiveView
 * @param liveViewTemplateRenderer optional @{LiveViewTemplate} used for adding additional content to the LiveView (typically reused across all LiveViews)
 * @returns the HTML for the HTTP server to return to the client
 */
export const handleHttpLiveView = async (
  idGenerator: IdGenerator,
  csrfGenerator: CsrfGenerator,
  liveView: LiveView,
  adaptor: HttpRequestAdaptor,
  pageRenderer: LiveViewHtmlPageTemplate,
  pathParams: PathParams,
  pageTitleDefaults?: LiveTitleOptions,
  rootRenderer?: LiveViewWrapperTemplate,
  layouts?: readonly LayoutComponent[]
) => {
  const { getSessionData, getRequestUrl, onRedirect } = adaptor;
  // new LiveViewId for each request
  const liveViewId = idGenerator();

  // extract csrf token from session data or generate it if it doesn't exist
  const sessionData = getSessionData();
  if (sessionData._csrf_token === undefined) {
    sessionData._csrf_token = csrfGenerator();
  }

  // prepare a http socket for the `LiveView` render lifecycle: mount => handleParams => render
  const url = getRequestUrl();
  const initialFlash =
    sessionData.__flash && typeof sessionData.__flash === "object" ? { ...sessionData.__flash } : {};
  const liveViewSocket = new HttpLiveViewSocket<AnyLiveContext>(liveViewId, url, initialFlash);
  const queryParams = Object.fromEntries(url.searchParams.entries());

  // execute the `LiveView`'s `mount` function, passing in the data from the HTTP request
  await liveView.mount(
    liveViewSocket,
    { ...sessionData },
    { ...queryParams, ...pathParams, _csrf_token: sessionData._csrf_token, _mounts: -1 }
  );

  // check for redirects in `mount`
  if (liveViewSocket.redirect) {
    const { to } = liveViewSocket.redirect;
    onRedirect(to);
    return;
  }

  // execute the `LiveView`'s `handleParams` function, passing in the data from the HTTP request
  await liveView.handleParams(url, liveViewSocket, pathParams);

  // check for redirects in `handleParams`
  if (liveViewSocket.redirect) {
    const { to } = liveViewSocket.redirect;
    onRedirect(to);
    return;
  }

  // now render the `LiveView` including running the lifecycle of any `LiveComponent`s it contains
  let myself = 1; // counter for stateful live_component calls
  const renderOneComponent = async (
    liveComponent: LiveComponent<any, any, any>,
    rawParams: Partial<any> & { id?: string | number } = {},
    skipPreload: boolean = false
  ): Promise<LiveViewTemplate> => {
    const incoming = { ...rawParams };
    const isStateful = incoming.id !== undefined;
    delete incoming.id;

    let incomingAssigns = incoming;
    if (!skipPreload && liveComponent.preload) {
      const preloaded = await liveComponent.preload([incomingAssigns]);
      if (Array.isArray(preloaded) && preloaded.length === 1) {
        incomingAssigns = { ...incomingAssigns, ...preloaded[0] };
      }
    }

    const cid = isStateful ? myself++ : undefined;
    const lcSocket = new HttpLiveComponentSocket(liveViewId, { ...incomingAssigns });
    await liveComponent.mount(lcSocket);
    await liveComponent.update(lcSocket, { ...incomingAssigns });

    const componentMeta = {
      myself: cid,
      streams: lcSocket.getStreams(),
      uploads: lcSocket.uploadConfigs,
      live_component: async (
        childComponent: LiveComponent<any, any, any>,
        childParams?: Partial<any> & { id?: string | number }
      ) => await renderOneComponent(childComponent, childParams, false),
      live_components: async (
        childComponent: LiveComponent<any, any, any>,
        items: Array<Partial<any> & { id?: string | number }>
      ) => await renderManyComponents(childComponent, items),
    };

    if (cid !== undefined) {
      const newView = await liveComponent.render(lcSocket.context, componentMeta);
      lcSocket.pruneStreams();
      return injectPhxComponentAttr(newView, cid);
    }
    const statelessView = await liveComponent.render(lcSocket.context, componentMeta);
    lcSocket.pruneStreams();
    return statelessView;
  };

  const renderManyComponents = async (
    liveComponent: LiveComponent<any, any, any>,
    items: Array<Partial<any> & { id?: string | number }>
  ): Promise<LiveViewTemplate[]> => {
    if (items.length === 0) return [];
    const pids = items.map((item) => item.id);
    const assignsList = items.map((item) => {
      const copy = { ...item };
      delete copy.id;
      return copy;
    });
    let preloadedList = assignsList;
    if (liveComponent.preload) {
      const result = await liveComponent.preload(assignsList);
      if (Array.isArray(result) && result.length === assignsList.length) {
        preloadedList = assignsList.map((orig, idx) => ({ ...orig, ...result[idx] }));
      }
    }
    const rendered: LiveViewTemplate[] = [];
    for (let i = 0; i < preloadedList.length; i++) {
      const pid = pids[i];
      rendered.push(
        await renderOneComponent(
          liveComponent,
          pid !== undefined ? { ...preloadedList[i], id: pid } : preloadedList[i],
          true
        )
      );
    }
    return rendered;
  };

  const view = await liveView.render(liveViewSocket.context, {
    csrfToken: sessionData._csrf_token,
    async live_component(liveComponent, params) {
      return await renderOneComponent(liveComponent, params, false);
    },
    async live_components(liveComponent, items) {
      return await renderManyComponents(liveComponent, items);
    },
    url,
    uploads: liveViewSocket.uploadConfigs,
    flash: liveViewSocket.flash,
    streams: liveViewSocket.getStreams(),
  });
  liveViewSocket.pruneStreams();

  // now that we've rendered the `LiveView` and its `LiveComponent`s, we can serialize the session data
  // to be passed into the websocket connection
  const serDe = adaptor.getSerDe();
  const serializedSession = await serDe.serialize({ ...sessionData });

  const serializedStatics = await serDe.serialize({
    v: DEFAULT_LIVEVIEW_VERSION,
    id: `phx-${liveViewId}`,
  });

  // Apply cascading route/view layouts before the optional global wrapperTemplate
  const effectiveLayouts =
    layouts !== undefined ? layouts : resolveCascadingLayout([], liveView.layout);
  const layoutWrappedView =
    effectiveLayouts.length > 0
      ? await applyLayouts(view, effectiveLayouts, {
          url,
          params: pathParams,
          session: { ...sessionData },
          flash: liveViewSocket.flash,
        })
      : view;

  // optionally render the `LiveView` inside another template passing the session data
  // and the rendered `LiveView` to the template renderer
  let liveViewContent = safe(layoutWrappedView);
  if (rootRenderer) {
    liveViewContent = await rootRenderer({ ...sessionData }, safe(layoutWrappedView));
  }

  // wrap `LiveView` content inside the `phx-main` template along with the serialized
  // session data and the generated live view ID for the websocket connection
  const rootContent = html`
    <div
      data-phx-main="true"
      data-phx-session="${serializedSession}"
      data-phx-static="${serializedStatics}"
      id="phx-${liveViewId}">
      ${safe(liveViewContent)}
    </div>
  `;

  // finally render the `LiveView` root template passing any pageTitle data, the CSRF token,  and the rendered `LiveView`
  const resolvedPageTitle: LiveTitleOptions = {
    ...(pageTitleDefaults ?? { title: "" }),
    ...(liveViewSocket.currentPageTitle !== undefined ? { title: liveViewSocket.currentPageTitle } : {}),
  };
  const rootView = await pageRenderer(resolvedPageTitle, sessionData._csrf_token, rootContent);
  return rootView.toString();
};
