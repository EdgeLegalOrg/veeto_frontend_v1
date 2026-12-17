import React, { useLayoutEffect, useRef } from "react";
import { Button, Spinner } from "reactstrap";
import { formatDateTimeFunc } from "../../utils/utilFunc";
import { otherParticipant } from "./api";
import { MessagingAvatar, MessagingNotice } from "./ConversationSidebar";
import useMessageHistory from "./useMessageHistory";

/** Mounted with a conversation key so a delayed response cannot populate another conversation. */
export default function ConversationThread({ id, userId, onBack }) {
  const history = useMessageHistory(id);
  const viewport = useRef(null);
  const scrollAction = useRef({ type: "bottom" });
  const other = otherParticipant(history.conversation, userId);
  const name = other?.fullName || "Conversation";

  useLayoutEffect(() => {
    const node = viewport.current;
    const action = scrollAction.current;
    if (!node || !action || !history.loaded) return;
    node.scrollTop = action.type === "older" ? action.top + node.scrollHeight - action.height : node.scrollHeight;
    scrollAction.current = null;
  }, [history.messages, history.loaded]);

  const refresh = async () => {
    scrollAction.current = { type: "bottom" };
    if (!(await history.refresh())) scrollAction.current = null;
  };
  const loadOlder = async () => {
    const node = viewport.current;
    // Capture before the request and compensate for prepended rows after React lays them out.
    scrollAction.current = { type: "older", height: node.scrollHeight, top: node.scrollTop };
    if (!(await history.loadOlder())) scrollAction.current = null;
  };

  return (
    <section className="messaging-thread" aria-label="Message history">
      <header className="messaging-thread-header border-bottom d-flex gap-3 align-items-center">
        <Button className="messaging-back" color="outline-secondary" size="sm" aria-label="Back to conversations" onClick={onBack}>
          <i className="ri-arrow-left-line" aria-hidden="true" />
        </Button>
        <MessagingAvatar name={name} />
        <div className="flex-grow-1 messaging-heading">
          <h5 className="mb-1 text-break">{name}</h5>
          <span className="small text-muted">Private conversation</span>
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
      {history.error && <MessagingNotice retry={history.loading ? undefined : refresh}>{history.error}</MessagingNotice>}
      <div
        className="messaging-history"
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label="Conversation messages"
        aria-busy={history.loading || history.loadingOlder}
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
        {history.loaded && !history.error && !history.messages.length && (
          <div className="messaging-empty">
            <i className="ri-chat-1-line display-5 text-muted" aria-hidden="true" />
            <h5 className="mt-3">No messages yet</h5>
            <p className="text-muted">This conversation is ready for messages.</p>
          </div>
        )}
        <ol className="list-unstyled mb-0">
          {history.messages.map((message, index) => {
            const mine = String(message.senderUserId) === String(userId);
            const sender = history.conversation?.participants?.find((person) => String(person.userId) === String(message.senderUserId));
            const senderName = mine ? "You" : sender?.fullName || "Staff member";
            const day = formatDateTimeFunc(message.createdAt, "DD MMM YYYY");
            const previous = history.messages[index - 1];
            const showDay = !previous || formatDateTimeFunc(previous.createdAt, "DD MMM YYYY") !== day;
            return (
              <React.Fragment key={message.id}>
                {showDay && (
                  <li className="messaging-day">
                    <span>{day}</span>
                  </li>
                )}
                <li className={`messaging-message ${mine ? "is-own" : ""}`}>
                  {!mine && <MessagingAvatar name={senderName} />}
                  <div className="messaging-message-content">
                    <div className="messaging-bubble">
                      <span className="visually-hidden">{senderName}: </span>
                      {/* React escapes text; never use HTML injection for staff message content. */}
                      <div className="messaging-text">{message.text}</div>
                    </div>
                    <time
                      className="messaging-message-time text-muted"
                      dateTime={message.createdAt}
                      title={formatDateTimeFunc(message.createdAt)}
                    >
                      {formatDateTimeFunc(message.createdAt, "hh:mm a")}
                    </time>
                  </div>
                </li>
              </React.Fragment>
            );
          })}
        </ol>
      </div>
      <footer className="messaging-footer border-top text-muted small">
        <i className="ri-chat-1-line" aria-hidden="true" />
        Message sending will be available soon. Use Refresh to check for new messages.
      </footer>
    </section>
  );
}
