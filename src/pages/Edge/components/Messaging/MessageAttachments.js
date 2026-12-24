import React, { useEffect, useRef, useState } from "react";
import fileDownload from "js-file-download";
import { Spinner } from "reactstrap";
import { attachmentError, getAttachmentFile } from "./api";
import { formatFileSize } from "./attachmentUtils";

/** Always download through authenticated HTTP; no public or signed SharePoint links enter the UI. */
export function AttachmentDownload({ conversationId, file, disabled = false }) {
  const [state, setState] = useState({ busy: false, error: "" });
  const request = useRef(null);
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [],
  );
  const download = async () => {
    if (request.current || disabled) return;
    const controller = new AbortController();
    request.current = controller;
    setState({ busy: true, error: "" });
    try {
      const response = await getAttachmentFile(conversationId, file.id, controller.signal);
      if (!controller.signal.aborted) fileDownload(response.data, file.originalFilename || "attachment");
    } catch (error) {
      const message = await attachmentError(error);
      if (!controller.signal.aborted) setState({ busy: false, error: message });
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setState((value) => ({ ...value, busy: false }));
      }
    }
  };
  return (
    <div className="messaging-file-item">
      <button
        type="button"
        className="messaging-download-file"
        disabled={disabled || state.busy}
        onClick={download}
        title={disabled ? "Available after the message is saved" : `Download ${file.originalFilename}`}
        aria-label={`Download ${file.originalFilename}`}
      >
        <i className="ri-file-text-line" aria-hidden="true" />
        <span className="messaging-file-description">
          <span className="messaging-file-name">{file.originalFilename}</span>
          <span className="small text-muted">
            {formatFileSize(file.sizeBytes)}
            {disabled ? " · Pending send" : ""}
          </span>
        </span>
        {state.busy ? <Spinner size="sm" /> : <i className="ri-download-2-line" aria-hidden="true" />}
      </button>
      {state.error && (
        <div className="small text-danger mt-1" role="alert">
          {state.error}
        </div>
      )}
    </div>
  );
}

export default function MessageAttachments({ conversationId, files = [], pending }) {
  if (!files.length) return null;
  return (
    <ul className="messaging-message-files list-unstyled mb-0 mt-2" aria-label="Message attachments">
      {files.map((file) => (
        <li key={file.id}>
          <AttachmentDownload conversationId={conversationId} file={file} disabled={pending} />
        </li>
      ))}
    </ul>
  );
}
