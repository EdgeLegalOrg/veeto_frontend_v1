import { useCallback, useEffect, useRef, useState } from "react";
import { changeMessageArchive, messagingError } from "./api";

/** Caller-private task state survives thread switches; revisions reject stale HTTP/socket results. */
export default function useMessageArchiving() {
  const [archiveStates, setStates] = useState({});
  const [archiveBusy, setBusy] = useState({});
  const [archiveErrors, setErrors] = useState({});
  const requests = useRef(new Map());

  const ingestArchives = useCallback((rows) => {
    setStates((previous) => {
      let next = previous;
      (rows || []).forEach((row) => {
        if (!row || !Number.isSafeInteger(row.messageId) || row.messageId <= 0 ||
          !Number.isSafeInteger(row.conversationId) || row.conversationId <= 0 ||
          !Number.isSafeInteger(row.revision) || row.revision < -1) return;
        const old = next[row.messageId];
        if (old && row.revision <= old.revision) return;
        if (next === previous) next = { ...previous };
        next[row.messageId] = row;
      });
      return next;
    });
  }, []);

  const resetArchives = useCallback(() => {
    requests.current.forEach((request) => request.controller.abort());
    requests.current.clear();
    setStates({});
    setBusy({});
    setErrors({});
  }, []);
  useEffect(() => () => {
    requests.current.forEach((request) => request.controller.abort());
    requests.current.clear();
  }, []);

  const forgetArchives = useCallback((conversationId) => {
    requests.current.forEach((request, key) => {
      if (String(request.conversationId) === String(conversationId)) {
        request.controller.abort();
        requests.current.delete(key);
      }
    });
    setStates((previous) => Object.fromEntries(Object.entries(previous).filter(([, row]) => String(row.conversationId) !== String(conversationId))));
    // Operation feedback belongs to the current thread and can safely be cleared on a denial.
    setBusy({});
    setErrors({});
  }, []);

  const setMessageArchived = useCallback(async (conversationId, messageId, archived) => {
    const key = String(messageId);
    if (requests.current.has(key)) return false;
    const controller = new AbortController();
    requests.current.set(key, { controller, conversationId });
    setBusy((old) => ({ ...old, [key]: true }));
    setErrors((old) => ({ ...old, [key]: "" }));
    try {
      const body = await changeMessageArchive(conversationId, messageId, archived, controller.signal);
      if (controller.signal.aborted) return false;
      ingestArchives([body.data]);
      return true;
    } catch (error) {
      if (!controller.signal.aborted) setErrors((old) => ({ ...old, [key]: messagingError(error) }));
      return false;
    } finally {
      if (!controller.signal.aborted) {
        requests.current.delete(key);
        setBusy((old) => ({ ...old, [key]: false }));
      }
    }
  }, [ingestArchives]);

  return { archiveStates, archiveBusy, archiveErrors, ingestArchives, resetArchives, forgetArchives, setMessageArchived };
}
