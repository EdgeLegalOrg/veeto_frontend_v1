import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Input, Spinner } from "reactstrap";
import { listConversationAttachments, attachmentError } from "./api";
import { attachmentDate } from "./attachmentUtils";
import { AttachmentDownload } from "./MessageAttachments";
import { formatDateTimeFunc } from "../../utils/utilFunc";

const empty = () => ({ files: [], hasMore: false, cursor: null, busy: false, loaded: false, error: "" });

/** Independent cursor listing; switching/searching aborts responses before they can mix conversations. */
export default function SharedFilesSidebar({ id, refreshKey, onClose }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState(empty);
  const request = useRef({ controller: null, generation: 0 });
  const search = query.trim();
  const load = useCallback(
    async (cursor = null) => {
      request.current.controller?.abort();
      const controller = new AbortController(),
        generation = ++request.current.generation;
      request.current.controller = controller;
      setState((value) => ({ ...(cursor ? value : empty()), busy: true, error: "" }));
      try {
        const { data } = await listConversationAttachments(id, search, cursor, controller.signal);
        if (controller.signal.aborted || generation !== request.current.generation) return;
        if (!Array.isArray(data?.attachments)) throw new Error("Shared files could not be loaded. Please try again.");
        const next = data.hasMore ? { beforeSequence: data.nextBeforeSequence, beforeAttachmentId: data.nextBeforeAttachmentId } : null;
        if (
          next &&
          (!Number.isSafeInteger(next.beforeSequence) ||
            next.beforeSequence <= 0 ||
            !Number.isSafeInteger(next.beforeAttachmentId) ||
            next.beforeAttachmentId <= 0)
        )
          throw new Error("Shared files could not be paged. Refresh and try again.");
        setState((value) => ({
          files: cursor
            ? [...new Map([...value.files, ...data.attachments].map((file) => [String(file.id), file])).values()]
            : data.attachments,
          hasMore: data.hasMore,
          cursor: next,
          busy: false,
          loaded: true,
          error: "",
        }));
      } catch (error) {
        const message = await attachmentError(error);
        if (!controller.signal.aborted && generation === request.current.generation)
          setState((value) => ({ ...value, busy: false, loaded: true, error: message }));
      }
    },
    [id, search],
  );
  useEffect(() => {
    setState(empty());
    const timer = setTimeout(() => load(), search ? 300 : 0);
    return () => {
      clearTimeout(timer);
      request.current.controller?.abort();
      request.current.generation += 1;
    };
  }, [load, refreshKey, search]);
  return (
    <aside className="messaging-shared-files" id="messaging-shared-files" aria-label="Shared conversation files">
      <header className="d-flex justify-content-between align-items-center border-bottom p-3">
        <h5 className="mb-0">Shared files</h5>
        <Button color="link" size="sm" aria-label="Close shared files" onClick={onClose}>
          <i className="ri-close-line" aria-hidden="true" />
        </Button>
      </header>
      <div className="p-3 border-bottom">
        <Input
          type="search"
          maxLength={255}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search filenames…"
          aria-label="Search shared files"
        />
        <p className="small text-muted mb-0 mt-2">Files from all messages, including archived messages.</p>
      </div>
      <div className="messaging-shared-files-scroll p-3">
        {state.error && (
          <div className="alert alert-warning small" role="alert">
            {state.error}
            <Button color="link" size="sm" onClick={() => load(state.cursor)}>
              Retry
            </Button>
          </div>
        )}
        <ul className="list-unstyled mb-0">
          {state.files.map((file) => (
            <li key={file.id} className="mb-3">
              <AttachmentDownload conversationId={id} file={file} />
              <div className="small text-muted mt-1 messaging-shared-file-details">
                {file.senderName} ·{" "}
                {attachmentDate(file.sentAt) ? formatDateTimeFunc(attachmentDate(file.sentAt), "DD MMM YYYY, hh:mm a") : ""}
              </div>
            </li>
          ))}
        </ul>
        {state.busy && (
          <div className="small text-muted text-center" role="status">
            <Spinner size="sm" className="me-2" />
            Loading files…
          </div>
        )}
        {!state.busy && !state.error && state.loaded && !state.files.length && (
          <p className="text-muted small">{search ? "No matching files." : "No files have been shared yet."}</p>
        )}
        {state.hasMore && !state.error && (
          <Button color="outline-primary" size="sm" className="w-100" disabled={state.busy} onClick={() => load(state.cursor)}>
            Load more files
          </Button>
        )}
      </div>
    </aside>
  );
}
