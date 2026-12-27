import { Client, ReconnectionTimeMode, TickerStrategy } from "@stomp/stompjs";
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
  let stopped = false,
    resuming = false,
    connectingSince = null,
    lastServerActivity = 0,
    incomingInterval = 20000;
  const client = new Client({
    brokerURL: messagingSocketUrl(),
    connectionTimeout: 10000,
    heartbeatIncoming: 20000,
    heartbeatOutgoing: 20000,
    heartbeatToleranceMultiplier: 3,
    // Worker timers reduce background-tab throttling; suspended devices still reconnect.
    heartbeatStrategy: TickerStrategy.Worker,
    reconnectDelay: 1000,
    reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
    maxReconnectDelay: 30000,
    discardWebsocketOnCommFailure: true,
    // STOMP diagnostics can contain bearer headers and private text. Never enable frame logging.
    debug: () => {},
    logRawCommunication: false,
  });
  const block = () => {
    stopped = true;
    client.deactivate({ force: true });
    onBlocked();
  };
  client.beforeConnect = () => {
    if (!validMessagingToken(token)) {
      block();
      return;
    }
    client.connectHeaders = { Authorization: `Bearer ${token}`, siteId: String(siteId) };
    connectingSince = Date.now();
  };
  client.onHeartbeatReceived = () => {
    lastServerActivity = Date.now();
  };
  client.onConnect = (frame) => {
    connectingSince = null;
    lastServerActivity = Date.now();
    const serverOutgoing = Number(frame.headers["heart-beat"]?.split(",")[0]);
    incomingInterval = serverOutgoing > 0 ? Math.max(serverOutgoing, client.heartbeatIncoming) : 0;
    ["events", "acks", "errors"].forEach((queue) =>
      client.subscribe(
        `/user/queue/messaging.${queue}`,
        (frame) => {
          lastServerActivity = Date.now();
          try {
            onEvent(queue, JSON.parse(frame.body));
          } catch {
            block();
          }
        },
        { id: `messaging-${queue}`, ack: "auto" },
      ),
    );
    // Subscribe frames are sent before enabling the composer and restoring read tracking.
    onConnected();
  };
  client.onStompError = (frame) => {
    if (frame.headers.code === "HEARTBEAT_TIMEOUT" && validMessagingToken(token)) {
      // Close the unusable transport without deactivating STOMP's reconnect loop.
      client.forceDisconnect();
    } else block();
  };
  client.onWebSocketClose = (event) => {
    connectingSince = null;
    if (event.code === 1008 || !validMessagingToken(token)) block();
    else onClosed();
  };
  // Keep lifecycle recovery behind a small transport interface. Simultaneous focus,
  // visibility and online events share one restart; a healthy socket is left alone.
  return {
    get connected() {
      return client.connected;
    },
    activate: () => {
      stopped = false;
      client.activate();
    },
    deactivate: (options) => {
      stopped = true;
      return client.deactivate(options);
    },
    publish: (frame) => client.publish(frame),
    resume: async () => {
      if (stopped || resuming) return;
      if (!validMessagingToken(token)) {
        block();
        return;
      }
      if (
        client.connected &&
        (!incomingInterval || Date.now() - lastServerActivity <= incomingInterval * client.heartbeatToleranceMultiplier)
      )
        return;
      if (connectingSince != null && Date.now() - connectingSince < client.connectionTimeout) return;
      resuming = true;
      try {
        // Cancel a delayed reconnect or discard a half-open connection after device sleep.
        // This does not reset the hook's outbox/read state. onConnect triggers HTTP recovery.
        await client.deactivate({ force: true });
        if (!stopped && validMessagingToken(token)) client.activate();
      } finally {
        resuming = false;
      }
    },
  };
}
