import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Container } from "reactstrap";
import BreadCrumb from "../../../../Components/Common/BreadCrumb";
import ConversationSidebar from "./ConversationSidebar";
import ConversationThread from "./ConversationThread";
import useMessagingList from "./useMessagingList";
import { useMessaging } from "./MessagingProvider";
import { getConversation, listConversations, messagingError, searchRecipients, startConversation } from "./api";
import "./messaging.css";
import { isFileDrag } from "./attachmentUtils";

function MessagingWorkspace({ messaging }) {
  const {
    scope: { userId },
    socket,
    drafts,
    setDrafts,
    attachmentDrafts,
  } = messaging;
  const [tab, setTab] = useState("conversations");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [starting, setStarting] = useState(null);
  const [startError, setStartError] = useState("");
  const createRequest = useRef(null);
  // Initial entry and access retry wait for subscriptions; temporary reconnects keep the list visible.
  const listEnabled = socket.epoch > 0 && socket.status !== "connecting" && socket.status !== "blocked";
  const list = useMessagingList(listConversations, { enabled: listEnabled });
  const previousConnection = useRef({ epoch: socket.epoch, enabled: listEnabled });
  const incomingRequests = useRef(new Map());
  const incomingActivity = useRef(new Map());
  const visibleList = useMemo(
    () => ({
      ...list,
      rows: list.rows
        .map((row) => {
          const state = socket.readStates[row.id];
          row = state
            ? {
                ...row,
                lastReadSequence: state.lastReadSequence,
                latestMessageSequence: state.latestMessageSequence,
                unreadCount: state.unreadCount,
              }
            : row;
          const message = socket.latest[row.id];
          return message
            ? {
                ...row,
                lastActivityAt: new Date(message.createdAt) > new Date(row.lastActivityAt) ? message.createdAt : row.lastActivityAt,
                messagePreview: message.text,
              }
            : row;
        })
        .sort((a, b) => new Date(b.lastActivityAt) - new Date(a.lastActivityAt) || b.id - a.id),
    }),
    [list, socket.latest, socket.readStates],
  );

  useEffect(() => {
    if (socket.status === "blocked") {
      list.clear();
      setSelected(null);
      setArchivedOnly(false);
      setDrafts({});
      setQuery("");
      setTab("conversations");
      createRequest.current?.abort();
      createRequest.current = null;
      setStarting(null);
      setStartError("");
      incomingRequests.current.forEach((controller) => controller.abort());
    }
  }, [socket.status, list.clear, setDrafts]);
  useEffect(() => {
    const previous = previousConnection.current;
    previousConnection.current = { epoch: socket.epoch, enabled: listEnabled };
    // The list hook owns initial loads. Only an already-enabled list needs reconnect recovery.
    if (listEnabled && previous.enabled && socket.status === "connected" && socket.epoch > previous.epoch) list.refresh();
  }, [socket.epoch, socket.status, listEnabled, list.refresh]);
  useEffect(() => socket.ingestConversations(list.rows), [list.rows, socket.ingestConversations]);
  useEffect(() => {
    // Unread summaries cover every conversation, including zero counts; they must not
    // hydrate the whole directory. Only actual live message activity can add a missing row.
    if (!listEnabled || !list.loaded || list.loading) return;
    Object.entries(socket.latest).forEach(([id, message]) => {
      if (list.rows.some((row) => String(row.id) === id) || incomingRequests.current.has(id)) return;
      if ((incomingActivity.current.get(id) || 0) >= message.sequence) return;
      incomingActivity.current.set(id, message.sequence);
      const controller = new AbortController();
      incomingRequests.current.set(id, controller);
      getConversation(id, controller.signal)
        .then((body) => {
          if (!controller.signal.aborted) list.upsert(body.data);
        })
        .catch(() => {
          /* Refresh retrieves the latest page; another live message can retry missing metadata. */
        })
        .finally(() => incomingRequests.current.delete(id));
    });
  }, [socket.latest, listEnabled, list.loaded, list.loading, list.rows, list.upsert]);
  useEffect(() => () => incomingRequests.current.forEach((controller) => controller.abort()), []);
  const onDenied = useCallback(
    (id, status) => {
      socket.forgetConversation(id);
      attachmentDrafts.clear(id);
      setDrafts((value) => {
        const next = { ...value };
        delete next[id];
        return next;
      });
      if (status === 401 || status === 403) socket.block();
    },
    [socket.forgetConversation, socket.block, setDrafts, attachmentDrafts.clear],
  );
  const search = query.trim();
  const fetchRecipients = useCallback((page, signal) => searchRecipients(search, page, signal), [search]);
  const recipients = useMessagingList(fetchRecipients, { enabled: tab === "new", delay: search ? 300 : 0 });

  useEffect(() => () => createRequest.current?.abort(), []);

  const cancelStart = () => {
    // Changing the search/list is a new intent; an older POST response must not reopen its thread.
    createRequest.current?.abort();
    createRequest.current = null;
    setStarting(null);
    setStartError("");
  };

  const openRecipient = async (recipient) => {
    if (createRequest.current) return;
    const controller = new AbortController();
    createRequest.current = controller;
    setStarting(recipient.userId);
    setStartError("");
    try {
      const body = await startConversation(recipient.userId, controller.signal);
      if (controller.signal.aborted) return;
      setSelected(body.data.id);
      setTab("conversations");
      setQuery("");
      list.refresh();
    } catch (error) {
      if (!controller.signal.aborted) setStartError(messagingError(error));
    } finally {
      if (!controller.signal.aborted) setStarting(null);
      if (createRequest.current === controller) createRequest.current = null;
    }
  };

  if (socket.status === "blocked")
    return (
      <div className="alert alert-warning" role="alert">
        <p>Messaging connection is unavailable. Check your session or contact your administrator if access has changed.</p>
        <Button color="outline-primary" size="sm" onClick={socket.reconnect}>
          Retry connection
        </Button>
      </div>
    );

  return (
    <>
      <div className={`messaging-layout ${selected != null ? "has-thread" : ""}`}>
        <ConversationSidebar
          tab={tab}
          setTab={(value) => {
            cancelStart();
            setTab(value);
          }}
          query={query}
          setQuery={(value) => {
            cancelStart();
            setQuery(value);
          }}
          list={visibleList}
          recipients={recipients}
          selectedId={selected}
          userId={userId}
          onSelect={(row) => setSelected(row.id)}
          onStart={openRecipient}
          starting={starting}
          startError={startError}
        />
        {selected != null ? (
          <ConversationThread
            key={selected}
            id={selected}
            userId={userId}
            onBack={() => setSelected(null)}
            socket={socket}
            draft={drafts[selected] || ""}
            onDraftChange={(text) => setDrafts((value) => ({ ...value, [selected]: text }))}
            onDenied={onDenied}
            archivedOnly={archivedOnly}
            setArchivedOnly={setArchivedOnly}
          />
        ) : (
          <section
            className="messaging-empty messaging-thread"
            aria-label="No conversation selected"
            onDragOver={(event) => {
              if (isFileDrag(event)) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "none";
              }
            }}
            onDrop={(event) => {
              if (isFileDrag(event)) event.preventDefault();
            }}
          >
            <i className="ri-discuss-line display-4 text-muted" aria-hidden="true" />
            <h5 className="mt-3">Choose a conversation</h5>
            <p className="text-muted px-3">Select a conversation or find a colleague to start one.</p>
          </section>
        )}
      </div>
    </>
  );
}

/** The page owns lists/history; the authenticated provider keeps its socket and drafts across navigation. */
export default function MessagesPage() {
  const messaging = useMessaging();
  useEffect(() => {
    document.title = "Messages | Veeto";
  }, []);
  return (
    <div className="page-content veeto-messages">
      <Container fluid>
        <BreadCrumb title="Messages" pageTitle="Messages" />
        {messaging ? (
          <MessagingWorkspace messaging={messaging} />
        ) : (
          <div className="alert alert-warning" role="alert">
            Your session or office is not yet available. Please sign in again if this persists.
          </div>
        )}
      </Container>
    </div>
  );
}
