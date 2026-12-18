import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { confirmsPending, mergeMessages, normalizeMessage } from "./messageState";
import { createMessagingSocket, validMessagingToken } from "./messagingSocket";

const empty = () => ({ live: {}, pending: [], latest: {} });
const ACK_TIMEOUT = 15000;

/** One in-memory outbox/socket per authenticated workspace; changing threads does not discard sends. */
export default function useMessagingSocket(scope) {
  const [data, setData] = useState(empty);
  const [connection, setConnection] = useState({ status: "connecting", epoch: 0 });
  const [attempt, setAttempt] = useState(0);
  const current = useRef(data);
  const transport = useRef(null);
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
    transport.current?.deactivate({ force: true });
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    update(() => empty());
    setConnection((value) => ({ ...value, status: "blocked" }));
  }, [update]);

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
          if (announce) live[id] = mergeMessages(live[id] || [], [message]);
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
          row.clientRequestId === pending.clientRequestId ? { ...row, status: "pending", error: "" } : row,
        ),
      }));
      try {
        client.publish({
          destination: `/app/messaging/conversations/${pending.conversationId}/messages`,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ clientRequestId: pending.clientRequestId, text: pending.text }),
        });
      } catch {
        update((value) => ({
          ...value,
          pending: value.pending.map((row) =>
            row.clientRequestId === pending.clientRequestId
              ? { ...row, status: "unconfirmed", error: "Delivery is unconfirmed. Retry with the same message." }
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
              row.clientRequestId === pending.clientRequestId && row.status === "pending"
                ? { ...row, status: "unconfirmed", error: "No confirmation received. The message may already be saved; retry safely." }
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
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      update((value) => ({
        ...value,
        pending: value.pending.map((row) =>
          row.status === "pending"
            ? { ...row, status: "unconfirmed", error: "Connection interrupted. Confirmation will be checked after reconnecting." }
            : row,
        ),
      }));
      setConnection((value) => ({ ...value, status: "reconnecting" }));
    };
    setConnection((value) => ({ ...value, status: "connecting" }));
    let client;
    try {
      client = createMessagingSocket({
        siteId: scope.siteId,
        token: scope.token,
        onConnected: () => {
          if (disposed || terminal || blocked.current) return;
          setConnection((value) => ({ status: "connected", epoch: value.epoch + 1 }));
          // Replays are safe even if an earlier send committed but its acknowledgement was lost.
          current.current.pending.filter((row) => row.status !== "failed").forEach(publish);
        },
        onEvent: (queue, event) => {
          if (disposed || terminal || blocked.current) return;
          if ((queue === "events" && event.type === "MESSAGE_CREATED") || (queue === "acks" && event.type === "MESSAGE_ACK")) {
            const message = normalizeMessage(event.message);
            if (!message) throw new Error("Invalid messaging event");
            confirm([message], true);
          } else if (queue === "errors" && event.type === "MESSAGE_ERROR") {
            const pending = current.current.pending.find(
              (row) => row.clientRequestId === event.clientRequestId && String(row.conversationId) === String(event.conversationId),
            );
            if (!pending) return;
            clearTimer(pending.clientRequestId);
            const uncertain = event.code === "SEND_FAILED";
            update((value) => ({
              ...value,
              pending: value.pending.map((row) =>
                row.clientRequestId === pending.clientRequestId
                  ? { ...row, status: uncertain ? "unconfirmed" : "failed", error: event.message || "Message could not be sent." }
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
    } catch {
      terminal = true;
      block();
    }
    return () => {
      disposed = true;
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      client?.deactivate({ force: true });
      if (transport.current === client) transport.current = null;
    };
  }, [scope.siteId, scope.token, attempt, block, clearTimer, confirm, publish, update]);

  const send = useCallback(
    (conversationId, text) => {
      if (!text.trim() || text.length > 10000 || !transport.current?.connected || !validMessagingToken(scope.token)) return false;
      const pending = {
        conversationId,
        clientRequestId: uuidv4(),
        text,
        senderUserId: scope.userId,
        createdAt: new Date().toISOString(),
        status: "pending",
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
      if (pending && pending.status !== "pending") publish(pending);
    },
    [publish],
  );
  const forgetConversation = useCallback(
    (id) => {
      current.current.pending.filter((row) => String(row.conversationId) === String(id)).forEach((row) => clearTimer(row.clientRequestId));
      update((value) => {
        const live = { ...value.live },
          latest = { ...value.latest };
        delete live[id];
        delete latest[id];
        return { live, latest, pending: value.pending.filter((row) => String(row.conversationId) !== String(id)) };
      });
    },
    [clearTimer, update],
  );
  return {
    ...data,
    ...connection,
    send,
    retry,
    confirm,
    forgetConversation,
    block,
    reconnect: useCallback(() => setAttempt((value) => value + 1), []),
  };
}
