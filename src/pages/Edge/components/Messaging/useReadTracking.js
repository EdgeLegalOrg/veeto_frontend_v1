import { useCallback, useEffect, useRef, useState } from "react";
import { validMessagingToken } from "./messagingSocket";
import { newerReadState, normalizeReadState } from "./readState";

/** One caller-private read-state cache and idempotent retry set across all open threads in this workspace. */
export default function useReadTracking(scope, transport) {
  const [state, setState] = useState({ readStates: {}, readErrors: {} });
  const current = useRef(state);
  const desired = useRef(new Map());
  const timers = useRef(new Map());
  const update = useCallback((change) => {
    current.current = change(current.current);
    setState(current.current);
  }, []);
  const clearTimer = useCallback((id) => {
    clearTimeout(timers.current.get(String(id)));
    timers.current.delete(String(id));
  }, []);
  const closed = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
  }, []);
  useEffect(() => () => closed(), [closed]);

  const receive = useCallback(
    (value) => {
      const next = normalizeReadState(value, scope.userId);
      if (!next) return;
      const id = String(next.conversationId);
      const previous = current.current.readStates[id];
      const accepted = newerReadState(previous, next);
      const actual = accepted ? next : previous;
      const target = desired.current.get(id);
      const confirmed = target != null && actual?.lastReadSequence >= target;
      if (confirmed) {
        desired.current.delete(id);
        clearTimer(id);
      }
      const errorResolved = current.current.readErrors[id] && actual?.lastReadSequence >= current.current.readErrors[id].sequence;
      if (accepted || confirmed || errorResolved)
        update((old) => {
          const readErrors = { ...old.readErrors };
          if (confirmed || errorResolved) delete readErrors[id];
          return { readStates: accepted ? { ...old.readStates, [id]: next } : old.readStates, readErrors };
        });
    },
    [scope.userId, clearTimer, update],
  );

  const ingestConversations = useCallback(
    (rows) =>
      rows.forEach((row) =>
        receive({
          conversationId: row.id,
          userId: scope.userId,
          lastReadSequence: row.lastReadSequence,
          latestMessageSequence: row.latestMessageSequence,
          unreadCount: row.unreadCount,
        }),
      ),
    [scope.userId, receive],
  );

  const publish = useCallback(
    (id, sequence) => {
      const client = transport.current;
      if (!client?.connected || !validMessagingToken(scope.token)) return false;
      clearTimer(id);
      if (current.current.readErrors[id])
        update((old) => {
          const readErrors = { ...old.readErrors };
          delete readErrors[id];
          return { ...old, readErrors };
        });
      try {
        client.publish({
          destination: `/app/messaging/conversations/${id}/read-position`,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lastReadSequence: sequence }),
        });
      } catch {
        update((old) => ({
          ...old,
          readErrors: { ...old.readErrors, [id]: { sequence, message: "Read status could not be confirmed. Retry or refresh history." } },
        }));
        return false;
      }
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          update((old) => ({
            ...old,
            readErrors: { ...old.readErrors, [id]: { sequence, message: "Read status could not be confirmed. Retry or refresh history." } },
          }));
        }, 8000),
      );
      return true;
    },
    [scope.token, transport, clearTimer, update],
  );

  const markRead = useCallback(
    (conversationId, sequence) => {
      const id = String(conversationId);
      if (
        !Number.isSafeInteger(sequence) ||
        sequence <= 0 ||
        current.current.readErrors[id] ||
        sequence <= (current.current.readStates[id]?.lastReadSequence || 0) ||
        sequence <= (desired.current.get(id) || 0)
      )
        return;
      desired.current.set(id, sequence);
      publish(id, sequence);
    },
    [publish],
  );
  const error = useCallback(
    (event) => {
      const id = String(event.conversationId);
      const target = desired.current.get(id);
      if (
        target == null ||
        (Number.isSafeInteger(event.requestedSequence) && event.requestedSequence < target) ||
        (current.current.readStates[id]?.lastReadSequence || 0) >= target
      )
        return;
      desired.current.delete(id);
      clearTimer(id);
      update((old) => ({
        ...old,
        readErrors: {
          ...old.readErrors,
          [id]: {
            sequence: target,
            message: typeof event.message === "string" ? event.message : "Read status could not be updated. Refresh and retry.",
          },
        },
      }));
    },
    [clearTimer, update],
  );
  const retryRead = useCallback(
    (conversationId) => {
      const id = String(conversationId),
        sequence = desired.current.get(id);
      if (sequence != null) publish(id, sequence);
      else
        update((old) => {
          const readErrors = { ...old.readErrors };
          delete readErrors[id];
          return { ...old, readErrors };
        });
    },
    [publish, update],
  );
  const connected = useCallback(() => desired.current.forEach((sequence, id) => publish(id, sequence)), [publish]);
  const reset = useCallback(() => {
    closed();
    desired.current.clear();
    update(() => ({ readStates: {}, readErrors: {} }));
  }, [closed, update]);
  const forget = useCallback(
    (conversationId) => {
      const id = String(conversationId);
      desired.current.delete(id);
      clearTimer(id);
      update((old) => {
        const readStates = { ...old.readStates },
          readErrors = { ...old.readErrors };
        delete readStates[id];
        delete readErrors[id];
        return { readStates, readErrors };
      });
    },
    [clearTimer, update],
  );
  return { ...state, receive, ingestConversations, markRead, retryRead, error, connected, closed, reset, forget };
}
