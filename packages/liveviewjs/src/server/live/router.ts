import { AnyLiveContext, AnyLiveEvent, AnyLiveInfo, LiveView } from "./liveView";

/**
 * Maps a route to a LiveView.
 * e.g. `"/users": UserListLiveView`
 * Routes can be optionally contain parameters which LiveViewJS will automatically
 * extract from the URL path and pass to the LiveView's `mount` method as part
 * of the `params` object.
 * e.g. `"/users/:id": UserLiveView` => `{ id: "123" }`
 */
export interface LiveViewRouter {
  [key: string]: LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any>;
}

/**
 * Type representing parameters extracted from a URL path.
 */
export type PathParams = { [key: string]: string };

export interface MatchResult<P extends object = PathParams> {
  path: string;
  index: number;
  params: P;
}

const patterns = new Map<string, URLPattern>();

/**
 * Helper function that returns a tuple containing the `LiveView` and
 * the `MatchResult` object containing the parameters extracted from the URL path
 * if there is a match.  Returns `undefined` if there is no match.
 * Used internally to match a URL path to a LiveView class for both HTTP and WS
 * requests.
 * @param router the `LiveViewRouter` object
 * @param path the URL path to match
 * @returns a tuple containing the `LiveView` and the `MatchResult` object or `undefined`
 */
export function matchRoute(
  router: LiveViewRouter,
  path: string
): [LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any>, MatchResult<PathParams>] | undefined {
  for (const route in router) {
    let pattern = patterns.get(route);
    if (!pattern) {
      pattern = new URLPattern({ pathname: route });
      patterns.set(route, pattern);
    }
    const execResult = pattern.exec({ pathname: path });
    if (execResult) {
      const params: PathParams = {};
      for (const [key, rawVal] of Object.entries(execResult.pathname.groups)) {
        if (rawVal !== undefined) {
          params[key] = decodeURIComponent(rawVal);
        }
      }
      return [router[route], { path, index: 0, params }];
    }
  }
  return undefined;
}
