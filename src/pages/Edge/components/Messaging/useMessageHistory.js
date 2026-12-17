import { useCallback, useEffect, useRef, useState } from "react";
import { getConversation, getHistory, messagingError, messagingStatus } from "./api";

/** One mounted instance per conversation: no history or cursor is shared between conversations. */
export default function useMessageHistory(id) {
  const [state, setState] = useState({
    conversation: null,
    messages: [],
    hasMore: false,
    cursor: null,
    loading: true,
    loadingOlder: false,
    loaded: false,
    error: "",
    olderError: "",
  });
  const request = useRef({ generation: 0, controller: null, busy: false });

  const load = useCallback(
    async (cursor = null) => {
      if (request.current.busy) return false;
      const older = cursor != null;
      const generation = ++request.current.generation;
      const controller = new AbortController();
      request.current.controller = controller;
      request.current.busy = true;
      setState((current) => ({ ...current, loading: !older, loadingOlder: older, error: "", olderError: "" }));
      try {
        // Refresh participant eligibility as well as content; availability is not online presence.
        const [details, history] = await Promise.all([getConversation(id, controller.signal), getHistory(id, cursor, controller.signal)]);
        if (generation !== request.current.generation || controller.signal.aborted) return false;
        setState((current) => {
          const previous = older ? current.messages : [];
          const seen = new Set(previous.map((message) => String(message.id)));
          const incoming = [...history.data.messages].reverse().filter((message) => !seen.has(String(message.id)));
          return {
            conversation: details.data,
            messages: [...incoming, ...previous],
            hasMore: history.data.hasMore,
            cursor: history.data.nextBeforeSequence,
            loading: false,
            loadingOlder: false,
            loaded: true,
            error: "",
            olderError: "",
          };
        });
        return true;
      } catch (error) {
        if (generation !== request.current.generation || controller.signal.aborted) return false;
        const denied = [401, 403, 404].includes(messagingStatus(error));
        setState((current) => ({
          ...current,
          ...(denied ? { conversation: null, messages: [], hasMore: false, cursor: null } : {}),
          loading: false,
          loadingOlder: false,
          loaded: true,
          error: !older || denied ? messagingError(error) : "",
          olderError: older && !denied ? messagingError(error) : "",
        }));
        return false;
      } finally {
        if (generation === request.current.generation) request.current.busy = false;
      }
    },
    [id],
  );

  useEffect(() => {
    load();
    return () => {
      request.current.controller?.abort();
      request.current.generation += 1;
      request.current.busy = false;
    };
  }, [load]);

  return {
    ...state,
    refresh: useCallback(() => load(), [load]),
    loadOlder: useCallback(
      () => (state.hasMore && state.cursor != null ? load(state.cursor) : Promise.resolve(false)),
      [load, state.hasMore, state.cursor],
    ),
  };
}
