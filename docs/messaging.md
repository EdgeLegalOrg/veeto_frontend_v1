# Internal messaging — staff chat, attachments and matter copies

Open **Messages** from the main sidebar, or navigate to `/messages`. Conversations are private to two eligible staff members in one company/site. Administrator status does not grant access to other people's conversations.

The sidebar uses a compact Chats title with inline refresh/new-chat controls, a smaller search field and inset Chats/Staff tabs. The redundant Direct messages heading is omitted to leave more room for the list.

Conversation pagination is independent of the complete unread summary. Opening Messages loads its first page without fetching details for every badge-summary entry. Only live message activity for a missing conversation fetches an additional detail row, after the list load finishes. The same activity sequence is handled once, so list refreshes and read-state updates do not repeatedly fetch that row.

The Staff tab groups loaded staff alphabetically under A–Z headings with subtle separators. Accented Latin initials share their base letter; blank or other initials appear under #. Grouping applies to searched results and additional loaded pages. Chats retain their existing activity order.

The text composer uses one rounded input container with compact attachment/send buttons. It grows with multiline drafts up to a fixed maximum height, keeps the keyboard hint beneath the field and displays the character count only while text is present. Container-width changes, including opening or closing Shared files, recalculate the draft height through a ResizeObserver; height-only observations are ignored to avoid resize loops. Enter-to-send and Shift+Enter behaviour are unchanged.

## Browsing and composing

- **Chats** shows conversations ordered by latest activity. Search filters loaded names; **More conversations** loads additional pages. Incoming events update loaded previews/order and fetch metadata for previously unloaded conversations. Page entry loads the conversation list once after the socket has authenticated and subscribed. Opening Messages with an already-connected socket also loads it once. A later reconnection refreshes the list while retaining its visible rows; manual list Refresh also reloads its first page.
- **Staff** (or **+**) immediately lists eligible staff alphabetically in pages of 25. Typing filters the full eligible directory by name with a 300 ms debounce; clearing the search restores the directory. **More staff** loads the next page of the current directory/search. Selecting a colleague creates or reopens the existing one-to-one conversation. Availability means eligibility, not online presence.
- Opening a conversation loads its current participants and latest 50 saved messages. **Load older messages** uses the exclusive sequence cursor and preserves the reading position. History Refresh updates/fills the latest interval while retaining previously loaded history.
- The composer accepts 1–10,000 UTF-16 code units, preserving whitespace/newlines; whitespace-only input is blocked. **Enter** sends, **Shift+Enter** adds a line, and IME composition does not submit. Repeated immediate submit events are guarded. Message text is rendered as React text, never HTML.
- Drafts and pending sends belong to the authenticated messaging provider, so switching conversations, using mobile Back, or navigating to other authenticated pages does not discard them. Users can continue drafting during a network interruption, but new sends are disabled until connected. An unavailable participant keeps readable history with sending disabled.
- The messaging layout fills the available viewport below the page heading and above the application footer, with independently scrolling conversations and history. Compact contact rows, message bubbles and headers leave more room for content. The desktop conversation list remains beside the thread. On mobile only one pane is shown, with Back to conversations. Incoming messages scroll to the bottom when the user is already near it. When reading older content, the view stays in place and offers **Jump to latest messages**. Loading older history keeps its scroll anchor; resizing near the bottom keeps the newest content visible.

Click the colleague’s name or avatar in the thread header to open a compact staff profile card. It shows the participant’s full name, initials, occupation (work role), primary staff email, primary staff phone, conversation office and messaging availability from the existing conversation response. Blank contact fields are hidden; permission roles and personal details are not displayed. Availability does not indicate online presence. Opening the card makes no additional API request. Close the card with its close button, Escape or a click outside.

## Connection and delivery states

Healthy connections have no banner or status dot. Connecting/reconnecting feedback appears beside the composer only while needed; drafts remain editable and sending waits for a connection. Blocked connections retain the page warning and explicit Retry connection button. These states describe the messaging transport, not the other participant's online status:

| State | Behaviour |
| --- | --- |
| Connecting | Establish STOMP authentication and subscribe before enabling sends |
| Connected | Send text and receive private acknowledgements, errors and live events |
| Reconnecting | Retry transport with exponential backoff from 1 second to a 30-second cap; retain drafts and failed-send identities |
| Blocked | Stop automatic reconnect, clear private messaging state and show a session/admin message with an explicit connection retry |

Each outgoing message has its own state. The **Sent** label has a tooltip explaining that it means saved, not read:

| State | Meaning |
| --- | --- |
| Sending | Submitted; waiting for a saved-message confirmation |
| Sent | Confirmed saved by an ACK, own live event or history result; it does **not** mean received/read |
| Failed | Sending was rejected, interrupted or not confirmed within 15 seconds. The explanation distinguishes a definite rejection from an uncertain outcome; a timed-out/interrupted message may already be saved. |

**Retry message** resubmits the same UUID and unchanged text. Reconnection restores subscriptions and refreshes HTTP history, but never automatically resends text. History, a late ACK or an own live event can still confirm a previously failed send. Anything not confirmed remains Failed with a manual Retry message action; timeout/interruption explanations explicitly state that the message may already be saved. Retrying switches that same entry back to Sending without adding another optimistic row. This text-message policy is separate from automatic replay of idempotent read-position updates. A new message, including text edited in the composer, receives a new UUID. ACKs and creation events may both arrive, or arrive out of order: records are deduplicated by saved message ID, optimistic entries are matched by conversation/sender/request UUID/text, and saved rows are ordered by conversation sequence.

All drafts, message windows, previews, outbox entries and retry timers are in memory only. Navigating away from Messages retains drafts, pending-send identities and the shared connection; conversation lists/history are page-local and reload on return. A full reload, logout, public/admin-portal navigation, or an account/company/site/token scope change discards local state. Access denial clears socket data and drafts. Background live-message caches retain at most 200 saved events per conversation; older messages remain in database history and HTTP gap recovery prevents reading across a truncated interval. Committed messages remain available through history. No private chat content or bearer token is added to browser storage. The existing login cookie/profile storage supplies authentication and reset boundaries.

## Reconnect and history recovery

A provider on the common authenticated route owns one native WebSocket per browser tab at the configured REST backend's `/api/messaging/ws` path. HTTP(S) becomes WS(S); an HTTPS page refuses an insecure backend configuration. Credentials are passed only in STOMP CONNECT (`Authorization` and validated `siteId`), never in the URL. Subscribe to `/user/queue/messaging.events`, `.acks` and `.errors` before sending to `/app/messaging/conversations/{id}/messages`. Frame/raw STOMP logging is disabled.

On reconnect, the selected thread refreshes participant eligibility and fetches the latest history window. If it was already loaded, it follows older-history cursors until reaching the last **HTTP-confirmed** sequence, or exhausting a previously empty conversation. Live events do not advance this anchor, which would risk hiding a missed interval. Recovery then merges the fetched pages with existing history and concurrently received events. Fetching just the latest 50 messages would miss a larger gap. A failed recovery remains visible and can be retried; delayed/aborted responses cannot populate another conversation.

A normal network failure or a server ERROR explicitly labelled `code:HEARTBEAT_TIMEOUT` reconnects automatically while the JWT remains valid. Other protocol ERRORs, policy closes, expired tokens and access denials stop automatic reconnect; the UI offers an explicit retry for a valid session. The client requests 20-second incoming/outgoing heartbeats, tolerates three negotiated incoming intervals, and uses STOMP.js worker-based outgoing heartbeat timers where available. The backend's default heartbeat interval is also 20 seconds. Worker timers reduce background-tab throttling but cannot prevent device sleep/browser suspension; missed connections recover through reconnect and HTTP history. Deployments with a restrictive Content Security Policy must permit the library's blob worker (`worker-src 'self' blob:`). Where Workers are unavailable, STOMP.js uses interval timers. A successful retry reloads lists and history. Account/site changes and logout disconnect the previous socket and reset the workspace. Existing `siteChanged`/storage/focus events, visibility changes and route changes are used, with a one-second **local** cookie/expiry check because cookies have no change event; this sends no periodic backend request. Backend idle revocation checks remain the separate Part 5 mechanism.

The provider stays mounted across authenticated routes, including pages outside the usual layout. Login/reset-password and the independent system-admin portal are outside its lifetime. Neither blur nor hiding a tab deliberately closes the socket. Focus, visible-tab return and network-online events inspect its health: a healthy connection is unchanged, an in-progress handshake gets its normal timeout, and a stale or disconnected transport restarts immediately. Concurrent resume events share one restart, and cleanup/policy denial prevents a queued restart from reopening the old connection. A successful reconnection increments the shared epoch and triggers the mounted page's list/history refresh. Returning to Messages after browsing elsewhere loads fresh HTTP history normally. This adds no periodic API polling or background history/list requests.

HTTP 401/403 history denials clear the workspace and stop its connection. A conversation-specific 404 clears its displayed content and pending entries. No frontend-only state can override backend participant/site checks.

Live delivery is best effort. Offline events are not durable; caller-private read positions and unread counts are implemented as described below; recipient-facing read receipts and typing indicators remain deferred, and attachment uploads/downloads are described below. Workflow-style messaging notifications are out of scope.

## Implementation

The feature stays under `src/pages/Edge/components/Messaging`, separate from demo chat Redux state:

| File | Responsibility |
| --- | --- |
| `MessagingProvider.js` | Authenticated-tab connection owner, session reset boundaries and shared in-memory drafts/read state |
| `MessagesPage.js` | Page-local conversation selection, lists and live metadata/order; consumes the shared provider |
| `ConversationSidebar.js` | Chats/Staff search, pages, names, previews and availability |
| `ConversationThread.js` | Merge history/live/outbox rows, escaped content, send states and scroll behaviour |
| `StaffProfileCard.js` | Header profile disclosure using authorised participant details; outside-click and keyboard dismissal |
| `MessageActions.js` | Accessible three-dot Archive/Restore menu, portalled outside the scrolling history |
| `MessageComposer.js` | Text input, length checks, keyboard/IME handling and duplicate-submit guard |
| `messagingSocket.js` | STOMP.js configuration, secure URL construction, subscriptions, heartbeats and reconnect policy |
| `useMessageArchiving.js` | Caller-private archive states, revision ordering, mutations, per-message feedback and scope cleanup |
| `UnreadMessageBadge.js` | Shared menu unread indicator with visual cap and full accessible count |
| `useUnreadSummary.js` | Complete baseline after connection/reconnect, stale-response protection and bounded startup retries |
| `useReadTracking.js` | Caller-private authoritative snapshots, monotonic merging, pending read proposals, replay and errors |
| `useVisibleReadPosition.js` | Debounced focus/visibility/scroll gating for saved-message read updates |
| `readState.js` | Snapshot validation/version comparison and contiguous saved-sequence calculation |
| `useMessagingSocket.js` | Shared session socket/outbox, resume listeners, acknowledgement timers, private errors, manual retries and cleanup |
| `messageState.js` | Saved-message normalisation/deduplication/order and optimistic-message matching |
| `useMessageHistory.js` | HTTP history, cursor pages, reconnect gap recovery, denial and abort/generation guards |
| `useMessagingList.js` | List pagination, debounce, refresh/retry, metadata upsert and private clearing |
| `api.js` | Existing authenticated Axios calls and unsuccessful-envelope handling |
| `messaging.css` | Feature-scoped responsive layout and send/connection states |

Dependency: `@stomp/stompjs` 7.5.0, pinned in package.json and package-lock.json. No SockJS or HTTP send fallback is added. No new environment setting is required: reuse `REACT_APP_API_BASE_URL`. Backend Parts 1–3 and 5–6 must be deployed with their existing conversation/message migrations. Reverse proxies must support WebSocket upgrades and the frontend origin must be allowed by the backend. The current broker remains single-instance; 4B does not introduce cross-instance delivery.

## Verification and manual acceptance

A production build passes, with the pre-existing Autoprefixer `color-adjust` warning. Temporary headless Chrome checks use the real components and STOMP.js client with synthetic local HTTP/WebSocket fixtures; no database, real account or external service is used. They cover connection/subscriptions, composer/ACK/event merging, escaped content, keyboard/IME handling, failed retries, acknowledgement timeout, reconnect/history recovery across threads, recovery across a 130-message gap, live duplicates/order, stale responses, scope/access cleanup and desktop/mobile layout. Temporary fixtures are not shipped as application endpoints or repository test files.

For acceptance with the deployed backend:

1. Sign in as two eligible staff at the same site, open Messages and start/reopen their conversation. Check live replies in both browsers without refreshing.
2. Send text, multiline content, markup-looking text and the length boundary. Confirm Sending becomes Sent once, and Sent does not imply read.
3. Switch threads with a draft and with a pending send. Navigate to another authenticated page and a full-page preview, then return and confirm the draft/result is retained without another socket opening.
4. Disconnect the network while a send is awaiting confirmation. Reconnect and confirm one saved message and the same request identity on retry. Try an unavailable recipient and its explicit retry.
5. Disconnect a loaded thread, add more than 50 messages from the other browser, then reconnect. Confirm the entire missed interval is recovered without duplicates.
6. Read older messages while new ones arrive; verify the scroll position and jump action. Load older history, resize and check mobile Back/composer layout.
7. Switch office, sign out, expire/revoke access and retry denied history. Confirm previous private content disappears and revoked sessions do not reconnect indefinitely.
8. Check an offline recipient can later load saved messages. Drafts/failed-send identities are intentionally not retained after a full page reload.

See the [backend sending contract](../../veeto_backend_v1/docs/messaging-websocket.md) for persistence, routing, errors, retries and deployment requirements.


## Part 8 — read positions and unread badges

Chats show each conversation's authoritative unread count, excluding the caller's own messages. Values over 99 display `99+`; accessible labels retain the full number. No total across the partially loaded list is presented, and read positions are not displayed to the other participant.

A focused, visible thread proposes its highest contiguous saved sequence only after history/recovery finishes and the user reaches the end with that message visible. Proposals wait 350 ms to coalesce updates. Opening a background/unfocused thread, receiving a live event, reading older history or rendering a pending optimistic message does not mark new incoming messages read. Reaching a saved position treats earlier conversation messages as read; it is not proof of viewing each earlier message individually.

The server broadcasts a caller-private `READ_STATE_UPDATED` snapshot to that user's connected clients in the same site. Counts use server values rather than local increments, and updates with either an older read sequence or older latest-message sequence are ignored. Normal listing/details also ingest snapshots, making reconnect recovery authoritative. A missing live sequence triggers a debounced HTTP history recovery before the client can mark through the gap.

Read requests use `/app/messaging/conversations/{id}/read-position` with `{ "lastReadSequence": number }`. Pending proposals replay after reconnect. Read-operation errors and an 8-second confirmation timeout show **Retry read status** without blocking the composer or starting a retry storm. Older request errors cannot override newer proposals; a later confirming snapshot clears an obsolete read error.

Deploy the backend Part 8 migration **before starting the new backend**; existing conversations start read on first rollout and new conversations start at zero. It was applied and verified on local Docker `veeto_demo` on 18 December 2026; UAT/production still require deployment migration. See the [backend contract/migration](../../veeto_backend_v1/docs/messaging-websocket.md#part-8--read-positions-and-unread-counts).

Acceptance: open two tabs as the same staff member, receive a message in an unopened conversation, then view it at the bottom in one focused tab. Both badges should clear. Repeat while the tab is hidden, unfocused or scrolled up; the badge should remain until viewing the latest message. Own sends must not add unread counts. Verify delayed updates, reconnect, read-error retry, unread gaps and site reset. Temporary two-tab browser fixtures verify these cases without real user data; deployed-backend acceptance remains a deployment check.


## Shared connection lifecycle — Part 7

Temporary headless Chrome checks use the actual route component, provider, messaging UI and STOMP client, with synthetic localhost HTTP/WebSocket fixtures and lightweight layout/route fixtures. They verify opening the socket outside Messages; one connection across normal and outside-layout navigation; retained drafts and pending sends; acknowledgements received off-page; healthy focus/visibility/online events without reconnects or HTTP refreshes; no intentional close on blur/hidden; automatic heartbeat-timeout recovery; stale-connection recovery with concurrent resume events; network-return recovery; lost-acknowledgement handling without a duplicate save (the composer simplification below replaces automatic text replay with manual retries); recovery across 130 missed messages; terminal policy denials; office-scope reset; cookie-expiry cleanup; and teardown on public-route navigation. All 14 lifecycle scenarios pass without browser runtime errors. The production frontend build passes. No database or external SharePoint/account data is used by these checks.

## Completed navigation and matter-copy features

1. **Messages navigation badge (implemented).** Show the caller's unread total on the Messages menu/tab option, including while browsing other pages. Reuse this provider's private read events, but obtain an authoritative all-conversation baseline on connection/reconnection; do not sum only a loaded list page or treat a socket event as a read. Clear it on logout/scope changes. Implemented through `GET /api/messaging/conversations/unread` and the shared provider; the badge is visible across authenticated pages.
2. **Save a message attachment to a matter — implemented.** Use the saved message’s ellipsis menu → Add to matter. Select files, a same-site active matter and its destination folder. Source participation and destination permissions are checked independently. The copy becomes visible to authorised matter users; the original conversation file remains unchanged. See the Add attachments to a matter section below for retry and deployment details.


## Composer and recovery simplification

Outgoing messages now expose only **Sending**, **Sent** and **Failed**. A send exception, 15-second acknowledgement timeout or interrupted connection produces Failed with a safe-retry explanation; this does not assert that the backend failed to save it. Known operation rejections retain their specific explanation. Only explicit user retries republish text, always with the original UUID and unchanged text. Reconnection triggers HTTP history recovery without sending outbox text again, including for conversations not currently open. Those conversations retain failed entries until opened/history-refreshed, confirmed by a late ACK/event, or retried manually. Read-position replay is unchanged.

An ACK, own message event or matching HTTP history row settles the same entry regardless of its local Sending/Failed state. Duplicate events do not create duplicate messages, and a late error cannot recreate a settled entry. Retry is offered only for Failed entries, is disabled while disconnected/unavailable, and repeated immediate retry clicks cannot publish the same in-flight entry twice. No message persistence or backend schema changes are required.


Verification: a temporary DOM harness exercises the actual composer, conversation thread, socket/outbox hook, read tracking and HTTP history hook with controlled transport/API fixtures. Thirteen scenarios pass: duplicate-submit protection; Sending/Sent rendering; ACK/event deduplication and late errors; acknowledgement timeout explanations; same-UUID/text manual retry and double-retry prevention; definite/indeterminate errors; disconnect/reconnect without text replay; HTTP confirmation of failed sends; lost-ACK recovery; a 130-message recovery gap; publication exceptions; unopened-conversation failures; and failed HTTP recovery. Unmount also releases all acknowledgement timers. The production frontend build passes. Fixtures are temporary and do not contact databases or external services.


## Accepted limitation — uncertain matter-copy uploads

If SharePoint saves a copied file but its success response is lost, Add to matter can report failure before Veeto registers the destination attachment. Retry may leave an extra, unregistered physical file in SharePoint. The original chat file is unchanged; successfully registered copies remain protected against duplicate retries with the same request ID.

This is an accepted limitation for now: extra storage and occasional manual cleanup are tolerable. The messaging abandoned-upload cleanup does not cover these destination copies. Stable destination reservation/recovery and extending the cleanup queue are deferred, not current implementation work. Check the matter attachments after an uncertain copy result and ask an authorised administrator to review SharePoint if necessary. Revisit the decision if timeouts or leftovers become frequent.

## Deferred — immediate access-change UI

There are no company-wide access-change socket events, access-revision tracking or immediate availability refreshes. The existing socket policy-close handling, private-state cleanup, backend eligibility checks and periodic access sweep remain. Staff search excludes unavailable staff on its next search/refresh. Existing conversations remain readable to the eligible participant, with sending disabled when refreshed metadata shows the colleague as unavailable. Manual refresh/reopening and normal reconnect recovery continue to load current metadata. Immediate updates are deferred because staff removal is infrequent; saved history is retained.

## Personal message/task archive

Each saved message has a vertical three-dot menu containing **Archive** (or **Restore** in the archive view). The **Active / Archived** toggle buttons are in the selected conversation's header beside Refresh. They change that conversation's message view, not which staff are eligible. On narrow screens the toggle wraps within the header, so the view can change without returning to the contact panel. **Active** hides that user's archived messages; **Archived** lists them with **Restore**. This is a personal task list, not a shared completion status or conversation archive. Either participant can archive their own copy of a sent or received message. The other participant's view and unread counts remain unchanged. Shared message text, identity, sequence, timestamps and attachment references are retained. New messages remain active independently.

The archive view has its own server-side cursor pagination and hides the composer. Switching views preserves the draft. Active uses complete paged history internally so sequence-gap recovery/read tracking remain correct; a page containing only archived messages can show an empty active window with **Load older messages** still available. Refresh/reconnect rechecks the loaded history interval, including archive changes on older loaded messages. Archived views never advance read positions. Archiving itself does not mark a message read.

HTTP PUT/DELETE `/api/messaging/conversations/{conversationId}/messages/{messageId}/archive` archive/restore the authenticated user's copy. History returns caller-private `archiveStates`; `archivedOnly=true` requests the archive view. Mutations wait for success, show per-message errors and can be retried. Saved revisions ensure delayed HTTP/socket results cannot undo a newer restore. `MESSAGE_ARCHIVE_UPDATED` reaches only that user's private company/office connections, synchronising their tabs. Normal reconnect/history loading recovers missed events. Opening another user's copy never receives these archive states.

Backend deployment must first apply `2026-12-21-messaging-message-archives.sql`. No SharePoint operation or read-receipt feature is introduced.

Manual acceptance: archive one received message and one sent message, check Active/Archived and Restore, reload, switch threads, reconnect after changing an older loaded message in another tab, and verify a second participant still sees the unchanged messages with their own independent archive list. Check long archived lists with **Load older messages**, failed mutation retry, retained drafts and unavailable participants' readable history.

## Messages navigation unread badge

The **Messages** menu item shows the current user's total unread incoming messages across all conversations in the selected office, including conversations beyond the first list page. It is hidden at zero and visually capped at `99+`; its accessible label/title contains the full count. Vertical, horizontal and two-column navigation use the same badge component. The provider stays connected while users browse other authenticated pages.

After subscriptions are established, `GET /api/messaging/conversations/unread` loads every caller-private read snapshot in one aggregate query. The frontend merges this baseline with live `READ_STATE_UPDATED` events using monotonic sequence coordinates, so late HTTP responses cannot undo newer reads. Reading in another tab updates the count everywhere. Reconnect reloads the baseline. Logout, user/site changes and blocked access clear/hide the old badge. Failed baseline requests retry twice with short delays, then wait for the next connection; there is no periodic API polling. No incomplete list-page sum is displayed before the initial baseline succeeds. Own messages and archive actions do not add unread messages; background receipt does not mark them read.

By product decision, workflow-style in-system messaging notifications, notification records and email alerts are not required. The unread badge supplies the background message indicator.


## Attachments — uploads, downloads and Shared files

### Add attachments to a matter

Matter copies use short physical storage filenames, preserving the original full filename and extension in matter metadata. This allows accepted messaging filenames up to 255 characters to copy without the destination's UUID suffix exceeding its physical-name limit.

The dialog separates attachment selection from destination details. File cards show name, size and selection count; longer lists and the dialog body scroll while footer actions stay visible. The matter-number controls stack on small screens. Desktop and 390px mobile synthetic previews were checked without horizontal overflow or browser runtime errors.

On a saved message with files, open its **⋮ → Add to matter** action. A single file is preselected; when several files are attached, tick the files to copy. Enter the complete matter number and click **Load matter** (or press Enter), then choose a destination folder. The lookup matches that number exactly within the current site; there are no search suggestions or description matching. The matter's configured default root is selected when present. Protected email folders are excluded. If no registered folders exist, open the matter's Attachments tab and configure storage first.

Click **Add to matter** to copy the files. Original conversation files stay available. Each result shows whether the file was added; the matter link opens its details so you can view the Attachments tab. Partial failures offer **Retry**, using the same request ID and skipping files already saved. Selection/destination stay fixed after an attempt. Closing/reopening the same selection or navigating away retains the retry ID within the signed-in session; a reload/sign-out clears client memory, so check the destination before starting a new copy after an uncertain result.

Backend deployment requires `2026-12-22-messaging-matter-copy.sql`. Source conversation membership and destination matter-edit rights are checked independently; access to a chat does not grant permission to modify a matter. Files are new copies, with the current user recorded as uploader; existing files are not overwritten. This action does not parse email files or change the originals.

Filenames ending in a dot (including before trailing whitespace) are rejected in the upload selection and by the backend. This prevents executable extensions being hidden by trailing dots on Windows. Ordinary filenames with multiple dots and extensionless files remain supported.

Open **Messages → a staff conversation**. Use the **paperclip** beside the composer or drag files anywhere into the active conversation pane. A clear **Drop files to attach** overlay appears. Dropping selects and uploads files; it never sends a message automatically. The review tray shows filenames, sizes, waiting/uploading/ready/failed states, progress, removal and explicit **Retry upload** controls. Add message text, then click Send (or press Enter) when every selected file is ready. Text is still required by the backend. Sending is disabled during file validation, uploads, upload failures or expiry.

Rules are loaded lazily from the backend attachment-policy API. Maximum **10 files per message**, including repeated selections/drops; the configured file-size limit is currently 40 MB. Empty files, folders and executable/script types are rejected. Valid files within the remaining slots are accepted, with clear errors for rejected files. Neither drag-and-drop nor paperclip selection is available without a connected, available active conversation. Archive view remains read-only.

File uploads are sequential and use the existing authenticated API instance. The first upload prepares/rechecks the office's existing messaging storage; successful setup is reused for the session, without a setup request for every file. No separate credentials, provider settings or sharing links are created by the frontend. Storage/configuration failures appear beside the file and can be retried manually.

Attachment drafts are held in the authenticated provider alongside text drafts. Switching conversations, using Back or navigating to another authenticated page retains each conversation's selected files and ongoing uploads. No file content or private attachment metadata is written to browser storage. Removing a selected file cancels its request where possible; a server upload that already completed remains an abandoned upload for normal cleanup. Logout, account/company/office/token changes or blocked access abort requests and discard local drafts. A conversation-specific denial clears only that conversation's draft. Responses from removed files, cleared selections or old scopes cannot repopulate a draft.

Successful pending uploads expire **one hour after completion**. The composer marks expired uploads and requires **Retry upload** before sending. Typing or navigation does not extend server expiry. Successfully submitted messages transfer attachment IDs into the existing outbox and clear the composer. Failed-message retries reuse the original request UUID, text and attachment IDs; they do not upload another copy automatically. If an unsent attachment expired, reattach it in a new draft. A previously saved message remains safely recoverable by its original retry ID.

Saved and optimistic message bubbles show filename/size cards. Download is enabled only after the message is acknowledged or recovered as saved. It uses the participant-authorised backend endpoint with the normal bearer/session handling. Blob failures are decoded into useful error messages; signed/public storage URLs are never used. Switching away from a file component cancels an outstanding download response before it can save a stale file.

The **Shared files** folder button in the thread header opens an independent sidebar (an overlay on smaller screens). It lists all sent files, including those in personally archived messages, with sender and sent date. Search filenames with a 300 ms debounce; **Load more files** uses the server's two-part cursor. Search and conversation changes cancel older requests and reset paging. New attachment messages and reconnects refresh the open list; a closed sidebar makes no listing requests. Downloads reuse the same authenticated file action as message bubbles.

### Code boundaries and endpoints

- `useAttachmentDrafts.js`: session-owned file queue, lazy rules/setup, cancellation, expiry and upload retries.
- `attachmentUtils.js`: size labels, literal local validation, timestamp normalisation and folder-drop rejection.
- `AttachmentPreview.js` / `MessageComposer.js`: review tray, paperclip selection and explicit sending.
- `MessageAttachments.js`: authenticated download cards for history, live events and optimistic messages.
- `SharedFilesSidebar.js`: independent search and cursor paging.
- `useMessagingSocket.js` / `messageState.js`: immutable attachment IDs in sends/retries and attachment-aware confirmations.

HTTP uses `GET /api/messaging/attachment-policy`, `PUT /api/messaging/conversations/{id}/storage`, `POST /api/messaging/conversations/{id}/attachments`, `GET /api/messaging/conversations/{id}/attachments`, and `GET /api/messaging/conversations/{id}/attachments/{attachmentId}/download`. STOMP sends now include `attachmentIds`; message history, ACKs and live events already return safe attachment metadata. Backend participant, company/site, type/size, count and expiry checks remain authoritative.

**Save attachment to matter is not implemented in this delivery.** It requires its own destination picker and backend copy/access checks; the current UI uploads and downloads conversation attachments only.

### Acceptance and verification

Frontend automated test files are not retained for this feature. Use the manual acceptance checks below and the production build to verify changes.

For deployed-client acceptance, use two eligible staff accounts in one site. Drop mixed files, reject an executable/folder/oversized/eleventh file, retry a failed upload, switch conversations/pages while uploading, send with text, receive the live message, reload history, download from both participants and search/load more in Shared files. Confirm archived messages' files remain available and unrelated staff cannot access the APIs. Verify unsent expiry and that switching site/signing out clears drafts. Real SharePoint and supported-client acceptance remain deployment checks.

Verification on 22 December 2026: the production build passed (`CI=false npm run build`) with the existing bundled stylesheet/autoprefixer deprecation warning. Synthetic desktop and true 390-pixel mobile Chrome fixtures verified the review tray, file cards and Shared files overlay; mobile document width matched the viewport (390px) and no runtime exceptions were reported. Fixtures used no Veeto credentials, databases or SharePoint files. Live supported-client/SharePoint acceptance remains pending.

## Final status and remaining release checks — 23 December 2026

The agreed initial feature set is implemented: eligible staff directory, private conversations, persistent text, shared authenticated sockets, live delivery/manual retry/history recovery, unread badges, personal message archive, SharePoint uploads/downloads, Shared files and Add to matter. Obsolete implementation checklist entries have been removed. No frontend automated test files are retained.

Remaining checks are target-environment migrations/deployment, real SharePoint upload/download/copy and abandoned-upload cleanup, participant/site/destination access checks, failure/retry scenarios and Frank's desktop/mobile acceptance. Recipient-facing read receipts and immediate access-change hooks remain deferred; workflow-style messaging notifications are out of scope. Shared deletion remains outside the implemented personal archive feature. See the [final backend scope](../../veeto_backend_v1/docs/site-messaging-and-attachments.md) for the current status, deployment order and accepted limitation.
