# Internal messaging — browsing, composer and live updates (Parts 4A–4B)

Open **Messages** from the main sidebar, or navigate to `/messages`. Conversations are private to two eligible staff members in one company/site. Administrator status does not grant access to other people's conversations.

## Browsing and composing

- **Chats** shows conversations ordered by latest activity. Search filters loaded names; **More conversations** loads additional pages. Incoming events update loaded previews/order and fetch metadata for previously unloaded conversations. Reconnecting refreshes the conversation list; manual list Refresh also reloads its first page.
- **Staff** (or **+**) searches eligible staff after two trimmed characters with a 300 ms debounce. Selecting a colleague creates or reopens the existing one-to-one conversation. Availability means eligibility, not online presence.
- Opening a conversation loads its current participants and latest 50 saved messages. **Load older messages** uses the exclusive sequence cursor and preserves the reading position. History Refresh updates/fills the latest interval while retaining previously loaded history.
- The composer accepts 1–10,000 UTF-16 code units, preserving whitespace/newlines; whitespace-only input is blocked. **Enter** sends, **Shift+Enter** adds a line, and IME composition does not submit. Repeated immediate submit events are guarded. Message text is rendered as React text, never HTML.
- Drafts and pending sends belong to the workspace, so switching conversations or using mobile Back does not discard them. Users can continue drafting during a network interruption, but new sends are disabled until connected. An unavailable participant keeps readable history with sending disabled.
- The desktop conversation list remains beside the thread. On mobile only one pane is shown, with Back to conversations. Incoming messages scroll to the bottom when the user is already near it. When reading older content, the view stays in place and offers **Jump to latest messages**. Loading older history keeps its scroll anchor; resizing near the bottom keeps the newest content visible.

## Connection and delivery states

The connection indicator describes this screen's transport, not the other participant's online status:

| State | Behaviour |
| --- | --- |
| Connecting | Establish STOMP authentication and subscribe before enabling sends |
| Connected | Send text and receive private acknowledgements, errors and live events |
| Reconnecting | Retry transport with exponential backoff from 1 second to a 30-second cap; retain drafts and unconfirmed sends |
| Blocked | Stop automatic reconnect, clear private messaging state and show a session/admin message with an explicit connection retry |

Each outgoing message has its own state:

| State | Meaning |
| --- | --- |
| Pending | Submitted; waiting for a saved-message confirmation |
| Sent | Confirmed saved by an ACK, own live event or history result; it does **not** mean received/read |
| Unconfirmed | Acknowledgement timed out after 15 seconds, transport disconnected, or the server could not confirm the outcome; the message might already be saved |
| Failed | A definite operation rejection, such as an unavailable conversation/recipient or conflicting request identity |

**Retry message** resubmits the same UUID and unchanged text. Reconnect automatically retries pending/unconfirmed messages across conversations after restoring subscriptions; definite failures require an explicit retry. A new message, including text edited in the composer, receives a new UUID. ACKs and creation events may both arrive, or arrive out of order: records are deduplicated by saved message ID, optimistic entries are matched by conversation/sender/request UUID/text, and saved rows are ordered by conversation sequence.

All drafts, message windows, previews, outbox entries and retry timers are in memory only. Leaving/reloading the messaging page discards local drafts and unconfirmed-send identities. Committed messages remain available through history. No private chat content or bearer token is added to browser storage. The existing login cookie/profile storage supplies authentication and reset boundaries.

## Reconnect and history recovery

The screen uses one native WebSocket at the configured REST backend's `/api/messaging/ws` path. HTTP(S) becomes WS(S); an HTTPS page refuses an insecure backend configuration. Credentials are passed only in STOMP CONNECT (`Authorization` and validated `siteId`), never in the URL. Subscribe to `/user/queue/messaging.events`, `.acks` and `.errors` before sending to `/app/messaging/conversations/{id}/messages`. Frame/raw STOMP logging is disabled.

On reconnect, the selected thread refreshes participant eligibility and fetches the latest history window. If it was already loaded, it follows older-history cursors until reaching the last **HTTP-confirmed** sequence, or exhausting a previously empty conversation. Live events do not advance this anchor, which would risk hiding a missed interval. Recovery then merges the fetched pages with existing history and concurrently received events. Fetching just the latest 50 messages would miss a larger gap. A failed recovery remains visible and can be retried; delayed/aborted responses cannot populate another conversation.

A normal network/heartbeat failure reconnects automatically. A protocol ERROR, policy close, expired token or access denial stops automatic reconnect; the server's generic protocol error does not distinguish every cause, so the UI offers an explicit retry for a valid session. A successful retry reloads lists and history. Account/site changes and logout disconnect the previous socket and reset the workspace. Existing `siteChanged`/storage/focus events are used, with a one-second **local** cookie/expiry check because cookies have no change event; this sends no periodic backend request. Backend idle revocation checks remain the separate Part 5 mechanism.

HTTP 401/403 history denials clear the workspace and stop its connection. A conversation-specific 404 clears its displayed content and pending entries. No frontend-only state can override backend participant/site checks.

Live delivery is best effort. Offline events are not durable, and no read receipts, unread counts, typing indicators, attachments or messaging notifications are included in 4B.

## Implementation

The feature stays under `src/pages/Edge/components/Messaging`, separate from demo chat Redux state:

| File | Responsibility |
| --- | --- |
| `MessagesPage.js` | Scope reset, workspace drafts, conversation selection and live list metadata/order |
| `ConversationSidebar.js` | Chats/Staff search, pages, names, previews and availability |
| `ConversationThread.js` | Merge history/live/outbox rows, escaped content, send states and scroll behaviour |
| `MessageComposer.js` | Text input, length checks, keyboard/IME handling and duplicate-submit guard |
| `messagingSocket.js` | STOMP.js configuration, secure URL construction, subscriptions, heartbeats and reconnect policy |
| `useMessagingSocket.js` | Workspace socket/outbox, acknowledgement timers, private errors, safe replay and cleanup |
| `messageState.js` | Saved-message normalisation/deduplication/order and optimistic-message matching |
| `useMessageHistory.js` | HTTP history, cursor pages, reconnect gap recovery, denial and abort/generation guards |
| `useMessagingList.js` | List pagination, debounce, refresh/retry, metadata upsert and private clearing |
| `api.js` | Existing authenticated Axios calls and unsuccessful-envelope handling |
| `messaging.css` | Feature-scoped responsive layout and send/connection states |

Dependency: `@stomp/stompjs` 7.5.0, pinned in package.json and package-lock.json. No SockJS or HTTP send fallback is added. No new environment setting is required: reuse `REACT_APP_API_BASE_URL`. Backend Parts 1–3 and 5–6 must be deployed with their existing conversation/message migrations. Reverse proxies must support WebSocket upgrades and the frontend origin must be allowed by the backend. The current broker remains single-instance; 4B does not introduce cross-instance delivery.

## Verification and manual acceptance

A production build passes, with the pre-existing Autoprefixer `color-adjust` warning. Temporary headless Chrome checks use the real components and STOMP.js client with synthetic local HTTP/WebSocket fixtures; no database, real account or external service is used. They cover connection/subscriptions, composer/ACK/event merging, escaped content, keyboard/IME handling, failed retries, acknowledgement timeout, reconnect replay across threads, recovery across a 130-message gap, live duplicates/order, stale responses, scope/access cleanup and desktop/mobile layout. Temporary fixtures are not shipped as application endpoints or repository test files.

For acceptance with the deployed backend:

1. Sign in as two eligible staff at the same site, open Messages and start/reopen their conversation. Check live replies in both browsers without refreshing.
2. Send text, multiline content, markup-looking text and the length boundary. Confirm Pending becomes Sent once, and Sent does not imply read.
3. Switch threads with a draft and with a pending send. Return and confirm the draft/result is retained while the page remains open.
4. Disconnect the network while a send is awaiting confirmation. Reconnect and confirm one saved message and the same request identity on retry. Try an unavailable recipient and its explicit retry.
5. Disconnect a loaded thread, add more than 50 messages from the other browser, then reconnect. Confirm the entire missed interval is recovered without duplicates.
6. Read older messages while new ones arrive; verify the scroll position and jump action. Load older history, resize and check mobile Back/composer layout.
7. Switch office, sign out, expire/revoke access and retry denied history. Confirm previous private content disappears and revoked sessions do not reconnect indefinitely.
8. Check an offline recipient can later load saved messages. Drafts/unconfirmed-send identities are intentionally not retained after a full page reload.

See the [backend sending contract](../../veeto_backend_v1/docs/messaging-websocket.md) for persistence, routing, errors, retries and deployment requirements.
