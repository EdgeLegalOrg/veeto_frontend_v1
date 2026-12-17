# Internal messaging — basic screen (Part 4A)

Open **Messages** from the main sidebar, or navigate to `/messages`. This screen uses the authenticated company and selected office. A new conversation is private to its two participants; administrator status does not grant access to other conversations.

## Available behaviour

- Browse conversations in the backend's latest-activity order. **More conversations** appends another page. Duplicate rows caused by activity moving a conversation between pages are suppressed; **Refresh** reloads the first page.
- The reference-style sidebar has **Chats** and **Staff** tabs, a new-conversation **+** button and search above the tabs. In Chats, search filters only loaded conversation names; the hint makes that scope explicit. **More conversations** can load further matches.
- Choose **Staff** (or **+**) and enter at least two trimmed characters of a name. Searches wait 300 ms after typing and show only eligible staff from the selected office. **More staff** loads another page. Availability is eligibility, not online presence.
- Select a colleague to start or reopen the existing conversation. The create request is guarded against repeated clicks; there is no separate conversation per subject.
- Open a conversation to retrieve current participant details and its latest 50 messages. Messages display oldest to newest within the loaded window, initially scrolled to the bottom. Incoming messages use initials avatars; the caller's messages align to the right with Velzon's success-colour tint. Sender labels remain available to assistive technology. Times sit below the bubbles and office-local date separators distinguish days. The bundled chat pattern is reused without modifying the image.
- **Load older messages** uses the server's exclusive sequence cursor. Older messages are prepended without changing the visible scroll position. The history API returns one lookahead record internally, rather than a total message count.
- **Refresh** in the history pane reloads the latest 50-message window and scrolls to the newest message. Previously loaded older pages are replaced. This is manual HTTP refresh, with no polling or background live-delivery connection.
- An unavailable colleague retains readable history with a warning. Access-denied history refreshes clear previously displayed private content. Loading, empty, initial-error, older-page-error and retry states are explicit.
- On narrow screens, the conversation list and history occupy separate views; **Back to conversations** returns to the list. The main application sidebar/layout remain unchanged.

## Scope boundaries

Message sending is not enabled. There is no composer, send endpoint, group-chat action, attachment action, online indicator, read receipt, unread badge or notification in this delivery. The footer explains that sending will be available later. Staff can create/open conversations and read history already saved by the Part 3 service; an empty conversation remains empty until sending is connected.

## Implementation

The feature lives in `src/pages/Edge/components/Messaging`, separate from the Velzon demo Redux chat scaffolding:

| File | Responsibility |
| --- | --- |
| `MessagesPage.js` | Authenticated screen, selected conversation, conversation creation and user/office reset boundary |
| `ConversationSidebar.js` | Conversation and recipient lists, search input and loading/error states |
| `ConversationThread.js` | Current participant details, escaped message text, timestamps and scroll positioning |
| `useMessagingList.js` | Serial list pagination, search debounce, abort/generation guards, refresh and retry |
| `useMessageHistory.js` | Conversation-scoped history/cursors, eligibility refresh and stale-response protection |
| `api.js` | Calls through the existing authenticated `API` instance and checks unsuccessful response envelopes |
| `messaging.css` | Responsive conversation-list/history layout, scoped to `.veeto-messages` |

Requests are aborted and invalidated when their query changes, their conversation unmounts or the screen's account/office scope changes. Conversation and message data stay in component memory, never in local/session storage or a shared Redux cache. Existing stored profile information and the user-ID cookie are read only for presentation/reset boundaries; backend authentication remains authoritative. Message text is rendered as React text, with preserved whitespace and line breaks, rather than injected HTML.

## Backend dependencies

Requires messaging Parts 1–3 and their database migrations:

- `GET /api/messaging/recipients`
- `POST /api/messaging/conversations`
- `GET /api/messaging/conversations`
- `GET /api/messaging/conversations/{id}`
- `GET /api/messaging/conversations/{id}/messages`

The API wrapper generates the standard `requestId` per request. It sends no company/site/sender values and has no message-submission method. Part 4A requires no new backend endpoint, migration, dependency or environment setting.

## Manual acceptance

1. Open Messages; check initial loading, no-conversation state and failed-list Retry.
2. Filter loaded Chats by name, then switch to Staff and search using one character, then two or more. Confirm no one-character staff request, debouncing, name-only results, no matches, more results and retry after failure. Confirm **+** opens and focuses staff search.
3. Select a colleague and confirm the existing conversation reopens on repeated selection. Check a colleague who becomes unavailable before selection is rejected clearly.
4. Open saved history, switch conversations quickly and verify delayed responses never appear in the newly selected conversation.
5. Load older history, check the scroll anchor and retry a failed older page. Refresh and confirm the latest window replaces the older pages.
6. Check plain text containing markup, long lines and line breaks; no markup executes. Confirm sender names/initials and office-local times.
7. Verify unavailable-participant history, denied-access content clearing and recovery through Retry.
8. Check mobile list/history navigation, keyboard controls, scrolling and long names/text without horizontal overflow.
9. Change office or leave/reopen the screen; no previous selected conversation/history should remain in memory across the scope reset.

See the [backend messaging specification](../../veeto_backend_v1/docs/site-messaging-and-attachments.md) for persistence, access rules and the later WebSocket delivery plan.
