import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { confirmsPending, mergeMessages, normalizeMessage } from "./messageState";
import { createMessagingSocket, validMessagingToken } from "./messagingSocket";
import useReadTracking from "./useReadTracking";
import useUnreadSummary from "./useUnreadSummary";
import useMessageArchiving from "./useMessageArchiving";

const empty = () => ({ live: {}, pending: [], latest: {} });
const ACK_TIMEOUT = 15000;

/** One in-memory outbox/socket per authenticated session; page navigation does not discard sends. */
export default function useMessagingSocket(scope) {
  const [data, setData] = useState(empty);
  const [connection, setConnection] = useState({ status: "connecting", epoch: 0 });
  const [attempt, setAttempt] = useState(0);
  const current = useRef(data);
  const transport = useRef(null);
  const readTracking = useReadTracking(scope, transport);
  const archiving = useMessageArchiving();
  const { ingestArchives, resetArchives, forgetArchives } = archiving;
  const {
    receive: receiveReadState,
    error: receiveReadError,
    connected: readConnected,
    closed: readClosed,
    reset: resetReads,
    forget: forgetReadState,
  } = readTracking;
  const unreadReady = useUnreadSummary(scope, connection, receiveReadState, resetReads);
  const unreadTotal = Object.values(readTracking.readStates).reduce((total, state) => total + state.unreadCount, 0);
  const blocked = useRef(false);
  const timers = useRef(new Map());
  const update = useCallback((change) => {
    current.current = change(current.current);
    setData(current.current);
  }, []);
  const clearTimer = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  }, []);
  const block = useCallback(() => {
    blocked.current = true;
    resetReads();
    resetArchives();
    transport.current?.deactivate({ force: true });
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    update(() => empty());
    setConnection((value) => ({ ...value, status: "blocked" }));
  }, [update, resetReads, resetArchives]);

  const confirm = useCallback(
    (rows, announce = false) => {
      const messages = rows.map(normalizeMessage).filter(Boolean);
      if (!messages.length) return;
      const settled = current.current.pending.filter((pending) => messages.some((message) => confirmsPending(message, pending)));
      settled.forEach((pending) => clearTimer(pending.clientRequestId));
      update((value) => {
        const live = { ...value.live },
          latest = { ...value.latest };
        messages.forEach((message) => {
          const id = String(message.conversationId);
          // The owner now survives navigation: bound background events, then recover older
          // history over HTTP when opening a thread or detecting a sequence gap.
          if (announce) live[id] = mergeMessages(live[id] || [], [message]).slice(-200);
          if (announce && (!latest[id] || message.sequence > latest[id].sequence)) latest[id] = message;
        });
        return { live, latest, pending: value.pending.filter((pending) => !messages.some((message) => confirmsPending(message, pending))) };
      });
    },
    [clearTimer, update],
  );

  const publish = useCallback(
    (pending) => {
      const client = transport.current;
      if (!client?.connected || !validMessagingToken(scope.token)) return false;
      clearTimer(pending.clientRequestId);
      update((value) => ({
        ...value,
        pending: value.pending.map((row) =>
          row.clientRequestId === pending.clientRequestId ? { ...row, status: "sending", error: "" } : row,
        ),
      }));
      try {
        client.publish({
          destination: `/app/messaging/conversations/${pending.conversationId}/messages`,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            clientRequestId: pending.clientRequestId,
            text: pending.text,
            attachmentIds: pending.attachmentIds || [],
          }),
        });
      } catch {
        update((value) => ({
          ...value,
          pending: value.pending.map((row) =>
            row.clientRequestId === pending.clientRequestId
              ? { ...row, status: "failed", error: "Could not confirm sending. The message may already be saved. Retry safely." }
              : row,
          ),
        }));
        return false;
      }
      timers.current.set(
        pending.clientRequestId,
        setTimeout(() => {
          timers.current.delete(pending.clientRequestId);
          update((value) => ({
            ...value,
            pending: value.pending.map((row) =>
              row.clientRequestId === pending.clientRequestId && row.status === "sending"
                ? { ...row, status: "failed", error: "Could not confirm sending. The message may already be saved. Retry safely." }
                : row,
            ),
          }));
        }, ACK_TIMEOUT),
      );
      return true;
    },
    [scope.token, clearTimer, update],
  );

  useEffect(() => {
    let disposed = false,
      terminal = false;
    blocked.current = false;
    const markDisconnected = () => {
      if (disposed || terminal || blocked.current) return;
      readClosed();
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      update((value) => ({
        ...value,
        pending: value.pending.map((row) =>
          row.status === "sending"
            ? {
                ...row,
                status: "failed",
                error: "Connection interrupted. The message may already be saved. Reconnect to check history or retry safely.",
              }
            : row,
        ),
      }));
      setConnection((value) => ({ ...value, status: "reconnecting" }));
    };
    setConnection((value) => ({ ...value, status: "connecting" }));
    let client;
    const resume = () => {
      if (disposed || terminal || blocked.current || document.visibilityState === "hidden") return;
      // No reconnect on blur/hidden. Returning checks only transport health; healthy
      // connections keep their subscriptions and do not issue extra HTTP requests.
      client?.resume().catch(() => {
        if (!disposed && !terminal && !blocked.current) markDisconnected();
      });
    };
    try {
      client = createMessagingSocket({
        siteId: scope.siteId,
        token: scope.token,
        onConnected: () => {
          if (disposed || terminal || blocked.current) return;
          setConnection((value) => ({ status: "connected", epoch: value.epoch + 1 }));
          // Reconnection refreshes HTTP history through the epoch; never resend text
          // automatically. A saved row settles the outbox, otherwise retry is manual.
          readConnected();
        },
        onEvent: (queue, event) => {
          if (disposed || terminal || blocked.current) return;
          if (queue === "events" && event.type === "MESSAGE_ARCHIVE_UPDATED") {
            ingestArchives([event.archiveState]);
          } else if (queue === "events" && event.type === "READ_STATE_UPDATED") {
            receiveReadState(event.readState);
          } else if (queue === "errors" && event.type === "READ_POSITION_ERROR") {
            receiveReadError(event);
          } else if ((queue === "events" && event.type === "MESSAGE_CREATED") || (queue === "acks" && event.type === "MESSAGE_ACK")) {
            const message = normalizeMessage(event.message);
            if (!message) throw new Error("Invalid messaging event");
            confirm([message], true);
          } else if (queue === "errors" && event.type === "MESSAGE_ERROR") {
            const pending = current.current.pending.find(
              (row) => row.clientRequestId === event.clientRequestId && String(row.conversationId) === String(event.conversationId),
            );
            if (!pending) return;
            clearTimer(pending.clientRequestId);
            update((value) => ({
              ...value,
              pending: value.pending.map((row) =>
                row.clientRequestId === pending.clientRequestId
                  ? { ...row, status: "failed", error: event.message || "Message could not be sent." }
                  : row,
              ),
            }));
          }
        },
        onClosed: markDisconnected,
        onBlocked: () => {
          if (disposed || terminal) return;
          terminal = true;
          block();
        },
      });
      transport.current = client;
      client.activate();
      window.addEventListener("focus", resume);
      window.addEventListener("online", resume);
      document.addEventListener("visibilitychange", resume);
    } catch {
      terminal = true;
      block();
    }
    return () => {
      disposed = true;
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      readClosed();
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      client?.deactivate({ force: true });
      if (transport.current === client) transport.current = null;
    };
  }, [
    scope.siteId,
    scope.token,
    attempt,
    block,
    clearTimer,
    confirm,
    update,
    readConnected,
    readClosed,
    receiveReadState,
    ingestArchives,
    receiveReadError,
  ]);

  const send = useCallback(
    (conversationId, text, attachments = []) => {
      if (!text.trim() || text.length > 10000 || !transport.current?.connected || !validMessagingToken(scope.token)) return false;
      const pending = {
        conversationId,
        clientRequestId: uuidv4(),
        text,
        attachments: attachments.map((file) => ({ ...file })),
        attachmentIds: attachments.map((file) => file.id),
        senderUserId: scope.userId,
        createdAt: new Date().toISOString(),
        status: "sending",
        error: "",
      };
      update((value) => ({ ...value, pending: [...value.pending, pending] }));
      publish(pending);
      return true;
    },
    [scope.token, scope.userId, publish, update],
  );
  const retry = useCallback(
    (id) => {
      const pending = current.current.pending.find((row) => row.clientRequestId === id);
      if (pending && pending.status === "failed") publish(pending);
    },
    [publish],
  );
  const forgetConversation = useCallback(
    (id) => {
      forgetReadState(id);
      forgetArchives(id);
      current.current.pending.filter((row) => String(row.conversationId) === String(id)).forEach((row) => clearTimer(row.clientRequestId));
      update((value) => {
        const live = { ...value.live },
          latest = { ...value.latest };
        delete live[id];
        delete latest[id];
        return { live, latest, pending: value.pending.filter((row) => String(row.conversationId) !== String(id)) };
      });
    },
    [clearTimer, update, forgetReadState, forgetArchives],
  );
  return {
    ...data,
    ...connection,
    ...archiving,
    readStates: readTracking.readStates,
    unreadReady,
    unreadTotal,
    readErrors: readTracking.readErrors,
    ingestConversations: readTracking.ingestConversations,
    markRead: readTracking.markRead,
    retryRead: readTracking.retryRead,
    send,
    retry,
    confirm,
    forgetConversation,
    block,
    reconnect: useCallback(() => setAttempt((value) => value + 1), []),
  };
}
