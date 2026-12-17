import React, { useCallback, useEffect, useRef, useState } from "react";
import Cookies from "js-cookie";
import { Container } from "reactstrap";
import BreadCrumb from "../../../../Components/Common/BreadCrumb";
import ConversationSidebar from "./ConversationSidebar";
import ConversationThread from "./ConversationThread";
import useMessagingList from "./useMessagingList";
import { listConversations, messagingError, searchRecipients, startConversation } from "./api";
import "./messaging.css";

const currentScope = () => {
  let details;
  try {
    details = JSON.parse(localStorage.getItem("userDetails") || "{}");
  } catch {
    details = {};
  }
  return { userId: Cookies.get("userId"), siteId: details.siteId, companyId: details.organizationId };
};

function MessagingWorkspace({ userId }) {
  const [tab, setTab] = useState("conversations");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [starting, setStarting] = useState(null);
  const [startError, setStartError] = useState("");
  const createRequest = useRef(null);
  const list = useMessagingList(listConversations);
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

  return (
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
        list={list}
        recipients={recipients}
        selectedId={selected}
        userId={userId}
        onSelect={(row) => setSelected(row.id)}
        onStart={openRecipient}
        starting={starting}
        startError={startError}
      />
      {selected != null ? (
        <ConversationThread key={selected} id={selected} userId={userId} onBack={() => setSelected(null)} />
      ) : (
        <section className="messaging-empty messaging-thread" aria-label="No conversation selected">
          <i className="ri-discuss-line display-4 text-muted" aria-hidden="true" />
          <h5 className="mt-3">Choose a conversation</h5>
          <p className="text-muted px-3">Select a conversation or find a colleague to start one.</p>
        </section>
      )}
    </div>
  );
}

/** Reset all private, in-memory lists when the authenticated user or selected office changes. */
export default function MessagesPage() {
  const [scope, setScope] = useState(currentScope);
  useEffect(() => {
    document.title = "Messages | Veeto";
    const updateScope = () => setScope(currentScope());
    window.addEventListener("siteChanged", updateScope);
    window.addEventListener("storage", updateScope);
    return () => {
      window.removeEventListener("siteChanged", updateScope);
      window.removeEventListener("storage", updateScope);
    };
  }, []);
  return (
    <div className="page-content veeto-messages">
      <Container fluid>
        <BreadCrumb title="Messages" pageTitle="Messages" />
        <MessagingWorkspace key={`${scope.userId}:${scope.companyId}:${scope.siteId}`} userId={scope.userId} />
      </Container>
    </div>
  );
}
