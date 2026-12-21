import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, FormGroup, Input, Spinner } from "reactstrap";
import { formatDateTimeFunc } from "../../utils/utilFunc";
import { otherParticipant } from "./api";
import { MessagingAvatar, MessagingNotice } from "./ConversationSidebar";
import MessageComposer from "./MessageComposer";
import MessageActions from "./MessageActions";
import StaffProfileCard from "./StaffProfileCard";
import { mergeMessages } from "./messageState";
import useMessageHistory from "./useMessageHistory";
import useVisibleReadPosition from "./useVisibleReadPosition";
import { contiguousReadSequence } from "./readState";

const EMPTY = [];

/** Conversation-scoped HTTP history merges with workspace-owned events and pending sends. */
function ConversationMessages({ id, userId, onBack, socket, draft, onDraftChange, onDenied, archivedOnly, setArchivedOnly }) {
  const history = useMessageHistory(id, {
    epoch: socket.epoch,
    onConfirmed: socket.confirm,
    onDenied,
    onReadState: socket.ingestConversations,
    onArchiveState: socket.ingestArchives,
    archivedOnly,
  });
  const live = archivedOnly ? EMPTY : socket.live[id] || EMPTY;
  const messages = useMemo(
    () => (history.conversation
      ? mergeMessages(history.messages, live.filter((row) => row.sequence > (history.messages[history.messages.length - 1]?.sequence || 0)))
      : []),
    [history.conversation, history.messages, live],
  );
  const pending = useMemo(() => socket.pending.filter((row) => String(row.conversationId) === String(id)), [socket.pending, id]);
  const rows = useMemo(() => history.conversation
    ? [...messages, ...(archivedOnly ? [] : pending)].filter((row) => Boolean(socket.archiveStates[row.id]?.archivedAt) === archivedOnly)
    : [], [history.conversation, messages, pending, archivedOnly, socket.archiveStates]);
  const viewport = useRef(null);
  const scrollAction = useRef({ type: "bottom" });
  const nearBottom = useRef(true);
  const tail = useRef(null);
  const [newMessages, setNewMessages] = useState(false);
  const other = otherParticipant(history.conversation, userId);
  const available = Boolean(history.conversation) && other?.availability !== "UNAVAILABLE";
  const readSequence = contiguousReadSequence(history.messages, messages);
  const readState = socket.readStates[id];
  const readError = socket.readErrors[id];
  const readyToRead = !archivedOnly && history.loaded && !history.loading && !history.loadingOlder && !history.error && socket.status === "connected";
  useVisibleReadPosition({
    id,
    sequence: readSequence,
    ready: readyToRead,
    lastReadSequence: readState?.lastReadSequence || 0,
    readError,
    viewport,
    markRead: socket.markRead,
  });

  const latestKnown = Math.max(readState?.latestMessageSequence || 0, messages[messages.length - 1]?.sequence || 0);
  useEffect(() => {
    if (!readyToRead || latestKnown <= readSequence) return;
    // Allow normal adjacent frames to arrive first; recover an actual live-delivery gap through history.
    const timer = setTimeout(() => history.refresh(), 450);
    return () => clearTimeout(timer);
  }, [readyToRead, latestKnown, readSequence, history.refresh]);

  useLayoutEffect(() => {
    const node = viewport.current,
      action = scrollAction.current;
    if (!node || !history.loaded || (action?.type === "older" && history.loadingOlder)) return;
    const last = rows[rows.length - 1];
    const nextTail = last?.id ?? last?.clientRequestId;
    if (action) {
      node.scrollTop = action.type === "older" ? action.top + node.scrollHeight - action.height : node.scrollHeight;
      scrollAction.current = null;
    } else if (nearBottom.current) node.scrollTop = node.scrollHeight;
    else if (tail.current != null && nextTail !== tail.current) setNewMessages(true);
    tail.current = nextTail;
    nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100;
    if (nearBottom.current) setNewMessages(false);
  }, [rows, history.loaded, history.loadingOlder]);

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (nearBottom.current) node.scrollTop = node.scrollHeight;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const refresh = async () => {
    scrollAction.current = { type: "bottom" };
    if (!(await history.refresh())) scrollAction.current = null;
  };
  const loadOlder = async () => {
    const node = viewport.current;
    scrollAction.current = { type: "older", height: node.scrollHeight, top: node.scrollTop };
    if (!(await history.loadOlder())) scrollAction.current = null;
  };
  const send = (text) => {
    if (!available) return false;
    scrollAction.current = { type: "bottom" };
    return socket.send(id, text);
  };

  return (
    <section className="messaging-thread" aria-label="Message history">
      <header className="messaging-thread-header border-bottom d-flex gap-3 align-items-center">
        <Button className="messaging-back" color="outline-secondary" size="sm" aria-label="Back to conversations" onClick={onBack}>
          <i className="ri-arrow-left-line" aria-hidden="true" />
        </Button>
        <StaffProfileCard person={other} siteName={history.conversation?.siteName} />
        <div className="messaging-view-filter">
          <p className="mb-0">Archived Messages</p>
          <FormGroup switch className="mb-0">
            <Input
              type="switch"
              role="switch"
              checked={archivedOnly}
              onChange={(e) => setArchivedOnly(e.target.checked)}
              aria-label="Archived Messages"
              size="md"
            />
          </FormGroup>
        </div>
        <Button
          className="messaging-thread-action"
          color="link"
          aria-label="Refresh messages"
          title="Refresh messages"
          disabled={history.loading || history.loadingOlder}
          onClick={refresh}
        >
          <i className={`ri-refresh-line ${history.loading ? "messaging-refreshing" : ""}`} aria-hidden="true" />
        </Button>
      </header>
      {other?.availability === "UNAVAILABLE" && (
        <div className="alert alert-warning rounded-0 mb-0" role="status">
          This colleague is currently unavailable. Your existing messages remain readable.
        </div>
      )}
      {readError && (
        <div className="alert alert-warning rounded-0 mb-0 small" role="status">
          {readError.message}{" "}
          <Button color="link" size="sm" onClick={() => socket.retryRead(id)}>
            Retry read status
          </Button>
        </div>
      )}
      {history.error && <MessagingNotice retry={history.loading ? undefined : refresh}>{history.error}</MessagingNotice>}
      {history.loading && history.loaded && (
        <div className="small text-muted px-3 py-1" role="status">
          Updating message history…
        </div>
      )}
      <div
        className="messaging-history"
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label="Conversation messages"
        aria-busy={history.loading || history.loadingOlder}
        onScroll={() => {
          const node = viewport.current;
          nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100;
          if (nearBottom.current) setNewMessages(false);
        }}
      >
        {history.loading && !history.loaded && (
          <div className="p-4 text-center" role="status">
            <Spinner size="sm" className="me-2" />
            Loading messages…
          </div>
        )}
        {history.hasMore && (
          <div className="text-center mb-3">
            <Button color="outline-primary" size="sm" disabled={history.loading || history.loadingOlder} onClick={loadOlder}>
              {history.loadingOlder ? "Loading…" : "Load older messages"}
            </Button>
          </div>
        )}
        {history.olderError && <MessagingNotice retry={history.loadingOlder ? undefined : loadOlder}>{history.olderError}</MessagingNotice>}
        {history.loaded && !history.error && !rows.length && (
          <div className="messaging-empty">
            <i className="ri-chat-1-line display-5 text-muted" aria-hidden="true" />
            <h5 className="mt-3">{archivedOnly ? "No archived messages" : "No active messages in this history"}</h5>
            <p className="text-muted">{archivedOnly ? "Messages you archive will appear here." : history.hasMore ? "Load older messages to see more, or open Archived." : "Send a message or restore one from Archived."}</p>
          </div>
        )}
        <ol className="list-unstyled mb-0">
          {rows.map((message, index) => {
            const mine = String(message.senderUserId) === String(userId);
            const sender = history.conversation?.participants?.find((person) => String(person.userId) === String(message.senderUserId));
            const senderName = mine ? "You" : sender?.fullName || "Staff member";
            const day = formatDateTimeFunc(message.createdAt, "DD MMM YYYY");
            const previous = rows[index - 1];
            const showDay = !previous || formatDateTimeFunc(previous.createdAt, "DD MMM YYYY") !== day;
            const status = message.status || "sent";
            return (
              <React.Fragment key={message.id ?? message.clientRequestId}>
                {showDay && (
                  <li className="messaging-day">
                    <span>{day}</span>
                  </li>
                )}
                <li
                  className={`messaging-message ${mine ? "is-own" : ""}`}
                  data-message-sequence={message.id == null ? undefined : message.sequence}
                >
                  {!mine && <MessagingAvatar name={senderName} />}
                  <div className="messaging-message-content">
                    <div className={`messaging-bubble ${status === "failed" ? "messaging-send-failed" : ""}`}>
                      <span className="visually-hidden">{senderName}: </span>
                      {/* React escapes plain text, including optimistic messages and private error descriptions. */}
                      <div className="messaging-text">{message.text}</div>
                      {message.id != null && (
                        <MessageActions
                          archived={archivedOnly}
                          busy={Boolean(socket.archiveBusy[message.id])}
                          senderName={senderName}
                          onArchive={() => socket.setMessageArchived(id, message.id, !archivedOnly)}
                        />
                      )}
                    </div>
                    <div className="messaging-message-meta">
                      <time
                        className="messaging-message-time text-muted"
                        dateTime={message.createdAt}
                        title={formatDateTimeFunc(message.createdAt)}
                      >
                        {formatDateTimeFunc(message.createdAt, "hh:mm a")}
                      </time>
                      {mine && (
                        <span
                          className={`small messaging-send-status ${status === "failed" ? "text-danger" : "text-muted"}`}
                          title={status === "sent" ? "Sent means saved, not read" : undefined}
                          aria-label={status === "sent" ? "Sent: saved, not read" : undefined}
                        >
                          {{ sending: "Sending", failed: "Failed", sent: "Sent" }[status]}
                        </span>
                      )}
                    </div>
                    {socket.archiveErrors[message.id] && (
                      <div className="small text-danger mt-1" role="alert">{socket.archiveErrors[message.id]}</div>
                    )}
                    {message.error && (
                      <div
                        className={`small messaging-send-error ${status === "failed" ? "text-danger" : "text-warning-emphasis"}`}
                        role="status"
                      >
                        {message.error}
                      </div>
                    )}
                    {status === "failed" && (
                      <Button
                        color="link"
                        size="sm"
                        className="p-0 mt-1"
                        disabled={!available || socket.status !== "connected"}
                        onClick={() => socket.retry(message.clientRequestId)}
                      >
                        Retry message
                      </Button>
                    )}
                  </div>
                </li>
              </React.Fragment>
            );
          })}
        </ol>
      </div>
      {newMessages && !archivedOnly && (
        <div className="messaging-new-messages">
          <Button
            color="primary"
            size="sm"
            onClick={() => {
              viewport.current.scrollTop = viewport.current.scrollHeight;
              nearBottom.current = true;
              setNewMessages(false);
            }}
          >
            Jump to latest messages
          </Button>
        </div>
      )}
      {!archivedOnly && <MessageComposer
        value={draft}
        onChange={onDraftChange}
        onSend={send}
        disabled={!available}
        canSend={socket.status === "connected"}
        connectionStatus={socket.status}
      />}
    </section>
  );
}

/** Changing task views remounts only history; shared drafts and personal archive state remain intact. */
export default function ConversationThread(props) {
  return <ConversationMessages key={props.archivedOnly ? "archived" : "active"} {...props} />;
}
