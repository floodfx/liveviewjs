import {
  createWorkerdDurableObjectClass,
  createWorkerdHandler,
  routeWorkerdToDurableObject,
  type WorkerdDurableObjectNamespace,
} from "liveviewjs/workerd";
import { handler, handleStaticFallback } from "./webTarget";

const directWorker = createWorkerdHandler(handler, {
  onFallback: handleStaticFallback,
});

export const OracleRoom = createWorkerdDurableObjectClass(() => handler, {
  onFallback: handleStaticFallback,
});

export default {
  async fetch(req: Request, env?: { ORACLE_ROOM?: WorkerdDurableObjectNamespace }): Promise<Response> {
    if (env?.ORACLE_ROOM) {
      return routeWorkerdToDurableObject(req, env.ORACLE_ROOM, "oracle");
    }
    return directWorker.fetch(req);
  },
};
