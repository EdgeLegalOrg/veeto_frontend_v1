import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Cookies from "js-cookie";
import { Button, Container } from "reactstrap";
import BreadCrumb from "../../../../Components/Common/BreadCrumb";
import ConversationSidebar from "./ConversationSidebar";
import ConversationThread from "./ConversationThread";
import useMessagingList from "./useMessagingList";
import useMessagingSocket from "./useMessagingSocket";
import { validMessagingToken } from "./messagingSocket";
import { getConversation, listConversations, messagingError, searchRecipients, startConversation } from "./api";
import "./messaging.css";

const currentScope = () => {
  let details;
  try {
    details = JSON.parse(localStorage.getItem("userDetails") || "{}");
  } catch {
    details = {};
  }
  const token = Cookies.get("userJWT");
  return {
    userId: Cookies.get("userId"),
    siteId: details.siteId,
    companyId: details.organizationId,
    token,
    valid: validMessagingToken(token, Cookies.get("userId")),
  };
};

function MessagingWorkspace({ scope }) {
  const { userId } = scope;
  const [tab, setTab] = useState("conversations");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [starting, setStarting] = useState(null);
  const [startError, setStartError] = useState("");
  const createRequest = useRef(null);
  const list = useMessagingList(listConversations);
  const socket = useMessagingSocket(scope);
  const [drafts, setDrafts] = useState({});
  const incomingRequests = useRef(new Map());
  const visibleList = useMemo(
    () => ({
      ...list,
      rows: list.rows
        .map((row) => {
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
    [list, socket.latest],
  );

  useEffect(() => {
    if (socket.status === "blocked") {
      list.clear();
      setSelected(null);
      setDrafts({});
      setQuery("");
      setTab("conversations");
      createRequest.current?.abort();
      createRequest.current = null;
      setStarting(null);
      setStartError("");
      incomingRequests.current.forEach((controller) => controller.abort());
    }
  }, [socket.status, list.clear]);
  useEffect(() => {
    if (socket.epoch && socket.status === "connected") list.refresh();
  }, [socket.epoch, socket.status, list.refresh]);
  useEffect(() => {
    Object.keys(socket.latest).forEach((id) => {
      if (list.rows.some((row) => String(row.id) === id) || incomingRequests.current.has(id)) return;
      const controller = new AbortController();
      incomingRequests.current.set(id, controller);
      getConversation(id, controller.signal)
        .then((body) => {
          if (!controller.signal.aborted) list.upsert(body.data);
        })
        .catch(() => {
          /* A later list refresh can retry unavailable conversation metadata. */
        })
        .finally(() => incomingRequests.current.delete(id));
    });
  }, [socket.latest, list.rows, list.upsert]);
  useEffect(() => () => incomingRequests.current.forEach((controller) => controller.abort()), []);
  const onDenied = useCallback(
    (id, status) => {
      socket.forgetConversation(id);
      setDrafts((value) => {
        const next = { ...value };
        delete next[id];
        return next;
      });
      if (status === 401 || status === 403) socket.block();
    },
    [socket.forgetConversation, socket.block],
  );
  const search = query.trim();
  const fetchRecipients = useCallback((page, signal) => searchRecipients(search, page, signal), [search]);
  const recipients = useMessagingList(fetchRecipients, { enabled: tab === "new" && search.length >= 2, delay: 300 });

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
      <div className={`messaging-connection messaging-connection-${socket.status}`} role="status">
        <span className="messaging-connection-dot" aria-hidden="true" />
        {
          {
            connecting: "Connecting to messaging…",
            connected: "Connected · Sent means saved, not read",
            reconnecting: "Connection interrupted. Reconnecting… Drafts are kept while this page stays open.",
          }[socket.status]
        }
      </div>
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
          />
        ) : (
          <section className="messaging-empty messaging-thread" aria-label="No conversation selected">
            <i className="ri-discuss-line display-4 text-muted" aria-hidden="true" />
            <h5 className="mt-3">Choose a conversation</h5>
            <p className="text-muted px-3">Select a conversation or find a colleague to start one.</p>
          </section>
        )}
      </div>
    </>
  );
}

/** Reset all private, in-memory lists when the authenticated user or selected office changes. */
export default function MessagesPage() {
  const [scope, setScope] = useState(currentScope);
  useEffect(() => {
    document.title = "Messages | Veeto";
    const updateScope = () =>
      setScope((previous) => {
        const next = currentScope();
        return ["userId", "companyId", "siteId", "token", "valid"].every((field) => previous[field] === next[field]) ? previous : next;
      });
    window.addEventListener("siteChanged", updateScope);
    window.addEventListener("storage", updateScope);
    window.addEventListener("focus", updateScope);
    // Cookies have no change event. This local check makes no backend request and removes
    // private socket state when another tab logs out or switches the shared account/site.
    const timer = setInterval(updateScope, 1000);
    return () => {
      window.removeEventListener("siteChanged", updateScope);
      window.removeEventListener("storage", updateScope);
      window.removeEventListener("focus", updateScope);
      clearInterval(timer);
    };
  }, []);
  return (
    <div className="page-content veeto-messages">
      <Container fluid>
        <BreadCrumb title="Messages" pageTitle="Messages" />
        {scope.valid && scope.userId && scope.siteId ? (
          <MessagingWorkspace key={`${scope.userId}:${scope.companyId}:${scope.siteId}`} scope={scope} />
        ) : (
          <div className="alert alert-warning" role="alert">
            Your session is no longer available. Please sign in again.
          </div>
        )}
      </Container>
    </div>
  );
}
