export function liveViewVersionFromEvents(events) {
  const joinReply = events.find(
    (event) =>
      event.direction === "server-to-client" &&
      typeof event.payload?.[2] === "string" &&
      event.payload[2].startsWith("lv:") &&
      event.payload?.[3] === "phx_reply"
  );
  return joinReply?.payload?.[4]?.response?.liveview_version;
}
