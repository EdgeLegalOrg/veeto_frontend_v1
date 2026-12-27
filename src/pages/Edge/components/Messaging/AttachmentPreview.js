import React from "react";
import { Button, Spinner } from "reactstrap";
import { formatFileSize } from "./attachmentUtils";

/** Pending uploads are private drafts. Removing one never deletes a sent message attachment. */
export default function AttachmentPreview({ draft, limits, disabled, onRemove, onRetry, onDismiss }) {
  if (!draft.files.length && !draft.errors.length && !draft.checking) return null;
  return (
    <div className="messaging-attachment-preview border-top" aria-label="Selected attachments">
      <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
        <strong className="small">
          Attachments {draft.files.length} / {limits?.maxFilesPerMessage || 10}
        </strong>
        <span className="small text-muted">
          {draft.checking ? (
            <>
              <Spinner size="sm" /> Checking files…
            </>
          ) : (
            "Review files before sending"
          )}
        </span>
      </div>
      {draft.errors.length > 0 && (
        <div className="alert alert-warning small py-2" role="alert">
          <ul className="mb-1 ps-3">
            {draft.errors.map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
          <Button color="link" size="sm" className="p-0" onClick={onDismiss}>
            Dismiss
          </Button>
        </div>
      )}
      <ul className="list-unstyled messaging-selected-files mb-0">
        {draft.files.map((entry) => (
          <li key={entry.key} className="messaging-selected-file">
            <i className="ri-file-text-line" aria-hidden="true" />
            <div className="messaging-file-description">
              <span className="messaging-file-name" title={entry.file.name}>
                {entry.file.name}
              </span>
              <span className="small text-muted">
                {formatFileSize(entry.file.size)} ·{" "}
                {
                  { queued: "Waiting to upload", uploading: "Uploading", ready: "Ready", failed: "Upload failed", expired: "Expired" }[
                    entry.status
                  ]
                }
                {entry.status === "uploading" && entry.progress != null ? ` ${entry.progress}%` : ""}
              </span>
              {entry.status === "uploading" && (
                <progress max="100" value={entry.progress ?? undefined} aria-label={`Uploading ${entry.file.name}`} />
              )}
              {entry.error && (
                <span className="small text-danger" role="alert">
                  {entry.error}
                </span>
              )}
            </div>
            {["failed", "expired"].includes(entry.status) && (
              <Button color="link" size="sm" disabled={disabled} onClick={() => onRetry(entry.key)}>
                Retry upload
              </Button>
            )}
            <Button
              color="link"
              size="sm"
              aria-label={`Remove ${entry.file.name}`}
              title="Remove attachment"
              onClick={() => onRemove(entry.key)}
            >
              <i className="ri-close-line" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
      <p className="small text-muted mb-0 mt-2">
        Unsent uploads expire after one hour. Add message text, then send when every file is ready.
      </p>
    </div>
  );
}
