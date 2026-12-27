import { SingleProcessPubSub } from "liveviewjs";

export const sharedPubSub = new SingleProcessPubSub({ isolated: true });
