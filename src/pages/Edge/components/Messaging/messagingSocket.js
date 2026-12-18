import { Client, ReconnectionTimeMode } from "@stomp/stompjs";
import { jwtDecode } from "jwt-decode";
import { API_BASE_URL } from "../../apis";

export function validMessagingToken(token, userId) {
  try {
    const claims = jwtDecode(token);
    return claims.exp * 1000 > Date.now() && (userId == null || String(claims.sub) === String(userId));
  } catch {
    return false;
  }
}

/** Match REST's configured backend origin/path, without ever placing credentials in the URL. */
export function messagingSocketUrl() {
  const url = new URL(`${API_BASE_URL.replace(/\/$/, "")}/api/messaging/ws`, window.location.origin);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    (window.location.protocol === "https:" && url.protocol !== "https:")
  )
    throw new Error("Messaging requires a secure backend connection.");
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}

/** Own just the transport. Application ACKs, outbox state and history recovery live in the hook. */
export function createMessagingSocket({ siteId, token, onConnected, onEvent, onClosed, onBlocked }) {
  const client = new Client({
    brokerURL: messagingSocketUrl(),
    connectionTimeout: 10000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    reconnectDelay: 1000,
    reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
    maxReconnectDelay: 30000,
    discardWebsocketOnCommFailure: true,
    // STOMP diagnostics can contain bearer headers and private text. Never enable frame logging.
    debug: () => {},
    logRawCommunication: false,
  });
  const block = () => {
    client.deactivate({ force: true });
    onBlocked();
  };
  client.beforeConnect = () => {
    if (!validMessagingToken(token)) {
      block();
      return;
    }
    client.connectHeaders = { Authorization: `Bearer ${token}`, siteId: String(siteId) };
  };
  client.onConnect = () => {
    ["events", "acks", "errors"].forEach((queue) =>
      client.subscribe(
        `/user/queue/messaging.${queue}`,
        (frame) => {
          try {
            onEvent(queue, JSON.parse(frame.body));
          } catch {
            block();
          }
        },
        { id: `messaging-${queue}`, ack: "auto" },
      ),
    );
    // Subscribe frames are sent before enabling the composer or retrying any pending message.
    onConnected();
  };
  client.onStompError = block;
  client.onWebSocketClose = (event) => {
    if (event.code === 1008 || !validMessagingToken(token)) block();
    else onClosed();
  };
  return client;
}
