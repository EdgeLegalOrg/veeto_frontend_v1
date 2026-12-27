import { useCallback, useEffect, useRef, useState } from "react";
import { getConversation, getHistory, messagingError, messagingStatus } from "./api";
import { mergeMessages } from "./messageState";

const initial = () => ({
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

/** Keep an HTTP high-water mark independently of live events so reconnect cannot skip a history gap. */
export default function useMessageHistory(id, { epoch, onConfirmed, onDenied, onReadState, onArchiveState, archivedOnly = false }) {
  const [state, setState] = useState(initial);
  const current = useRef(state);
  const callbacks = useRef({ onConfirmed, onDenied, onReadState, onArchiveState });
  callbacks.current = { onConfirmed, onDenied, onReadState, onArchiveState };
  const request = useRef({ generation: 0, controller: null, busy: false });
  const change = useCallback((fn) => {
    current.current = fn(current.current);
    setState(current.current);
  }, []);

  const load = useCallback(
    async (cursor = null) => {
      const older = cursor != null;
      if (older && request.current.busy) return false;
      request.current.controller?.abort();
      const generation = ++request.current.generation;
      const controller = new AbortController();
      request.current.controller = controller;
      request.current.busy = true;
      const before = current.current;
      const anchor = before.messages.length ? before.messages[0].sequence : 0;
      change((value) => ({ ...value, loading: !older, loadingOlder: older, error: "", olderError: "" }));
      try {
        const [details, first] = await Promise.all([getConversation(id, controller.signal), getHistory(id, cursor, controller.signal, archivedOnly)]);
        let page = first.data;
        const archiveStates = [...(page.archiveStates || [])];
        let incoming = mergeMessages([], page.messages);
        // Refresh the loaded interval, including personal archive changes made in another tab.
        // Immutable messages stay ordered by sequence; filtered archive history can also lose restored rows.
        while (!older && before.loaded && page.hasMore && incoming.length && incoming[0].sequence > anchor) {
          const next = page.nextBeforeSequence;
          if (!Number.isSafeInteger(next) || next <= 0 || next >= incoming[0].sequence + 1)
            throw new Error("Message history could not be recovered. Please retry.");
          const body = await getHistory(id, next, controller.signal, archivedOnly);
          const added = mergeMessages([], body.data.messages);
          archiveStates.push(...(body.data.archiveStates || []));
          if (!added.length || added[added.length - 1].sequence >= next)
            throw new Error("Message history could not be recovered. Please retry.");
          incoming = mergeMessages(incoming, added);
          page = body.data;
        }
        if (generation !== request.current.generation || controller.signal.aborted) return false;
        change((value) => {
          const preserveCursor = !older && value.messages.length && incoming.length && value.messages[0].sequence < incoming[0].sequence;
          return {
            conversation: details.data,
            messages: older ? mergeMessages(value.messages, incoming) : incoming,
            hasMore: preserveCursor ? value.hasMore : page.hasMore,
            cursor: preserveCursor ? value.cursor : page.nextBeforeSequence,
            loading: false,
            loadingOlder: false,
            loaded: true,
            error: "",
            olderError: "",
          };
        });
        callbacks.current.onArchiveState?.(archiveStates);
        callbacks.current.onConfirmed(incoming);
        callbacks.current.onReadState?.([details.data]);
        return true;
      } catch (error) {
        if (generation !== request.current.generation || controller.signal.aborted) return false;
        const status = messagingStatus(error);
        const denied = [401, 403, 404].includes(status);
        change((value) => ({
          ...value,
          ...(denied ? { conversation: null, messages: [], hasMore: false, cursor: null } : {}),
          loading: false,
          loadingOlder: false,
          loaded: true,
          error: !older || denied ? messagingError(error) : "",
          olderError: older && !denied ? messagingError(error) : "",
        }));
        if (denied) callbacks.current.onDenied(id, status);
        return false;
      } finally {
        if (generation === request.current.generation) request.current.busy = false;
      }
    },
    [id, change, archivedOnly],
  );

  useEffect(() => {
    load();
    return () => {
      request.current.controller?.abort();
      request.current.generation += 1;
      request.current.busy = false;
    };
  }, [load, epoch]);

  return {
    ...state,
    refresh: useCallback(() => load(), [load]),
    loadOlder: useCallback(
      () => (current.current.hasMore && current.current.cursor != null ? load(current.current.cursor) : Promise.resolve(false)),
      [load],
    ),
  };
}
