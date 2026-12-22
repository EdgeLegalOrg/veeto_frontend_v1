import React, { useEffect, useRef, useState } from "react";
import { Button, Input, Spinner } from "reactstrap";
import { formatDateTimeFunc } from "../../utils/utilFunc";
import { userInitials } from "../../utils/userInitials";
import { otherParticipant } from "./api";

export const MessagingNotice = ({ children, retry }) => (
  <div className="alert alert-danger m-3" role="alert">
    <div>{children}</div>
    {retry && (
      <Button color="outline-danger" size="sm" className="mt-2" onClick={retry}>
        Retry
      </Button>
    )}
  </div>
);

export const MessagingAvatar = ({ name }) => (
  <span className="messaging-avatar flex-shrink-0" aria-hidden="true">
    {userInitials(name)}
  </span>
);

// Group the loaded staff pages together; accented Latin initials share the A–Z heading.
const staffLetter = (name) => {
  const first = (name || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : "#";
};

/** Only one-to-one conversations and eligible staff appear here; no demo groups or online indicators. */
export default function ConversationSidebar({
  tab,
  setTab,
  query,
  setQuery,
  list,
  recipients,
  selectedId,
  userId,
  onSelect,
  onStart,
  starting,
  startError,
}) {
  const searching = tab === "new";
  const visible = searching ? recipients : list;
  const [chatQuery, setChatQuery] = useState("");
  const searchInput = useRef(null);
  const rows = searching
    ? [...visible.rows].sort((a, b) => {
        const left = staffLetter(a.fullName), right = staffLetter(b.fullName);
        if (left !== right) return left === "#" ? 1 : right === "#" ? -1 : left.localeCompare(right);
        return (a.fullName || "").localeCompare(b.fullName || "", undefined, { sensitivity: "base" }) || a.userId - b.userId;
      })
    : visible.rows.filter((row) =>
        (otherParticipant(row, userId)?.fullName || "Staff member").toLowerCase().includes(chatQuery.trim().toLowerCase()),
      );

  useEffect(() => {
    if (searching) searchInput.current?.focus();
  }, [searching]);

  return (
    <aside className="messaging-sidebar" aria-label="Conversations and staff search">
      <div className="messaging-sidebar-top">
        <div className="messaging-sidebar-title">
          <h5 className="mb-0">Chats</h5>
          <div className="d-flex align-items-center gap-1">
            {!searching && (
              <Button className="messaging-icon-button" color="light"
                aria-label="Refresh conversations" title="Refresh conversations"
                disabled={list.loading} onClick={list.refresh}>
                <i className={`ri-refresh-line ${list.loading ? "messaging-refreshing" : ""}`} aria-hidden="true" />
              </Button>
            )}
            <Button
              className="messaging-icon-button"
              color="light"
              aria-label="Start a conversation"
              title="Start a conversation"
              onClick={() => {
                setTab("new");
                searchInput.current?.focus();
              }}
            >
              <i className="ri-add-line" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="messaging-search">
          <i className="ri-search-line" aria-hidden="true" />
          <label htmlFor="messaging-search" className="visually-hidden">
            {searching ? "Search staff by name" : "Search loaded conversations"}
          </label>
          <Input
            id="messaging-search"
            innerRef={searchInput}
            type="search"
            maxLength={100}
            autoComplete="off"
            value={searching ? query : chatQuery}
            placeholder={searching ? "Search staff by name…" : "Search chats…"}
            onChange={(event) => (searching ? setQuery(event.target.value) : setChatQuery(event.target.value))}
          />
        </div>
        {!searching && chatQuery.trim() && (
          <div className="small text-muted mt-2">Searches loaded conversations. Load more to include older chats.</div>
        )}
      </div>
      <div className="messaging-tabs" role="group" aria-label="Message lists">
        <Button
          color="link"
          className={`messaging-tab ${!searching ? "is-active" : ""}`}
          aria-pressed={!searching}
          onClick={() => setTab("conversations")}
        >
          Chats
        </Button>
        <Button
          color="link"
          className={`messaging-tab ${searching ? "is-active" : ""}`}
          aria-pressed={searching}
          onClick={() => setTab("new")}
        >
          Staff
        </Button>
      </div>
      <div className="messaging-sidebar-scroll" aria-busy={visible.loading}>
        {startError && <MessagingNotice>{startError}</MessagingNotice>}
        {visible.error && <MessagingNotice retry={visible.loading ? undefined : visible.retry}>{visible.error}</MessagingNotice>}
        {visible.loading && !visible.rows.length && (
          <div className="p-4 text-center" role="status">
            <Spinner size="sm" className="me-2" />
            {searching ? (query.trim() ? "Searching staff…" : "Loading staff…") : "Loading conversations…"}
          </div>
        )}
        {!visible.error && visible.loaded && !visible.loading && !rows.length && (
          <p className="text-muted p-3">
            {searching
              ? query.trim()
                ? "No eligible staff match this name."
                : "No other eligible staff are available in this office."
              : chatQuery.trim()
                ? "No loaded conversations match this name."
                : "No conversations yet. Select Staff to find a colleague."}
          </p>
        )}
        <ul className="list-unstyled mb-0">
          {rows.map((row, index) => {
            const person = searching ? row : otherParticipant(row, userId);
            const name = person?.fullName || "Staff member";
            const letter = staffLetter(person?.fullName);
            const showLetter = searching && (index === 0 || letter !== staffLetter(rows[index - 1].fullName));
            return (
              <React.Fragment key={searching ? row.userId : row.id}>
                {showLetter && (
                  <li className="messaging-staff-letter">
                    <h6 aria-label={letter === "#" ? "Other names" : `Names beginning with ${letter}`}>{letter}</h6>
                    <span aria-hidden="true" />
                  </li>
                )}
                <li>
                  <button
                    type="button"
                    className={`messaging-conversation ${!searching && row.id === selectedId ? "is-selected" : ""}`}
                    aria-current={!searching && row.id === selectedId ? "true" : undefined}
                    disabled={Boolean(starting)}
                    onClick={() => (searching ? onStart(row) : onSelect(row))}
                  >
                    <MessagingAvatar name={name} />
                    <span className="messaging-conversation-label">
                      <span className="d-block messaging-person-name text-break">{name}</span>
                      {searching ? (
                        <span className="small text-muted">
                          {starting === row.userId ? "Opening conversation…" : "Start or open conversation"}
                        </span>
                      ) : (
                        <time
                          className="messaging-last-activity small text-muted"
                          dateTime={row.lastActivityAt}
                          title={`Last activity: ${formatDateTimeFunc(row.lastActivityAt)}`}
                        >
                          {formatDateTimeFunc(row.lastActivityAt, "DD MMM")}
                        </time>
                      )}
                      {!searching && row.unreadCount > 0 && (
                        <span className="badge bg-primary messaging-unread" aria-label={`${row.unreadCount} unread messages`}>
                          {row.unreadCount > 99 ? "99+" : row.unreadCount}
                        </span>
                      )}
                      {!searching && row.messagePreview && <span className="messaging-preview small text-muted">{row.messagePreview}</span>}
                      {person?.availability === "UNAVAILABLE" && (
                        <span className="badge bg-warning-subtle text-warning mt-1">Unavailable</span>
                      )}
                    </span>
                  </button>
                </li>
              </React.Fragment>
            );
          })}
        </ul>
        {visible.hasMore && !visible.error && (
          <div className="p-3 text-center">
            <Button color="outline-primary" size="sm" disabled={visible.loading || Boolean(starting)} onClick={visible.loadMore}>
              {visible.loading ? "Loading…" : searching ? "More staff" : "More conversations"}
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}
