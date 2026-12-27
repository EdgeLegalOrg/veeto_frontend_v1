import { useEffect, useState } from "react";
import { getUnreadSummary, messagingStatus } from "./api";
import { normalizeReadState } from "./readState";

/** Bootstrap all conversations once per connection, then private socket snapshots maintain the badge. */
export default function useUnreadSummary(scope, connection, receive, resetReads) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (connection.status === "blocked") {
      setReady(false);
      return;
    }
    if (connection.status !== "connected") return;
    const controller = new AbortController();
    let timer;
    const load = async (attempt = 0) => {
      try {
        const body = await getUnreadSummary(controller.signal);
        if (controller.signal.aborted) return;
        if (!Array.isArray(body.data) || body.data.some((row) => !normalizeReadState(row, scope.userId)))
          throw new Error("Invalid unread summary");
        // Merge by both server coordinates: a slow HTTP response must not undo a newer live read.
        body.data.forEach(receive);
        setReady(true);
      } catch (error) {
        if (controller.signal.aborted) return;
        if ([401, 403].includes(messagingStatus(error))) {
          resetReads();
          setReady(false);
        } else if (attempt < 2) {
          timer = setTimeout(() => load(attempt + 1), attempt === 0 ? 1000 : 3000);
        }
      }
    };
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [scope.userId, connection.epoch, connection.status, receive, resetReads]);
  return ready && connection.status !== "blocked";
}
