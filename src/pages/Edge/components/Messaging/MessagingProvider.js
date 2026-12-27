import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import Cookies from "js-cookie";
import { useLocation } from "react-router-dom";
import { validMessagingToken } from "./messagingSocket";
import useMessagingSocket from "./useMessagingSocket";
import useAttachmentDrafts from "./useAttachmentDrafts";

const MessagingContext = createContext(null);
const SCOPE_FIELDS = ["userId", "companyId", "siteId", "token", "valid"];

/** Read only the existing application session; the admin portal has a separate identity. */
function currentScope() {
  let details;
  try {
    details = JSON.parse(localStorage.getItem("userDetails") || "{}") || {};
  } catch {
    details = {};
  }
  const userId = Cookies.get("userId");
  const token = Cookies.get("userJWT");
  return { userId, companyId: details.organizationId, siteId: details.siteId, token, valid: validMessagingToken(token, userId) };
}

/** A scope change remounts this owner, discarding private data and closing the old transport. */
function MessagingSession({ scope, children }) {
  const socket = useMessagingSocket(scope);
  const [drafts, setDrafts] = useState({});
  // Retry identities survive modal close/navigation, but are discarded on account/site scope changes.
  const matterCopyRequests = useRef(new Map());
  const attachmentDrafts = useAttachmentDrafts(socket.status === "blocked");
  useEffect(() => {
    if (socket.status === "blocked") {
      setDrafts({});
      matterCopyRequests.current.clear();
    }
  }, [socket.status]);
  return <MessagingContext.Provider value={{ scope, socket, drafts, setDrafts, attachmentDrafts, matterCopyRequests }}>{children}</MessagingContext.Provider>;
}

/** One socket per authenticated browser tab, outside changing pages and their loading states. */
export function MessagingProvider({ children }) {
  const location = useLocation();
  const [session, setSession] = useState(() => ({ scope: currentScope(), revision: 0 }));
  const updateScope = useCallback(
    () =>
      setSession((previous) => {
        const next = currentScope();
        return SCOPE_FIELDS.every((field) => previous.scope[field] === next[field])
          ? previous
          : { scope: next, revision: previous.revision + 1 };
      }),
    [],
  );

  // Catch session changes before displaying a different authenticated page. The revision
  // avoids putting bearer credentials in React keys and resets even if the user later returns.
  useLayoutEffect(updateScope, [location, updateScope]);
  useEffect(() => {
    window.addEventListener("siteChanged", updateScope);
    window.addEventListener("storage", updateScope);
    window.addEventListener("focus", updateScope);
    document.addEventListener("visibilitychange", updateScope);
    // Cookie changes and same-tab profile writes have no storage event. This is a local
    // session check, not backend polling; server authentication remains authoritative.
    const timer = setInterval(updateScope, 1000);
    return () => {
      window.removeEventListener("siteChanged", updateScope);
      window.removeEventListener("storage", updateScope);
      window.removeEventListener("focus", updateScope);
      document.removeEventListener("visibilitychange", updateScope);
      clearInterval(timer);
    };
  }, [updateScope]);

  const { scope } = session;
  return scope.valid && scope.userId && scope.companyId && scope.siteId ? (
    <MessagingSession key={session.revision} scope={scope}>
      {children}
    </MessagingSession>
  ) : (
    <MessagingContext.Provider value={null}>{children}</MessagingContext.Provider>
  );
}

/** Shared connection/read state drives the Messages navigation badge across authenticated routes. */
export const useMessaging = () => useContext(MessagingContext);
