import React, { useEffect, useRef } from "react";
import { Button, Input } from "reactstrap";

/** Drafts belong to the signed-in session; IME composition and Shift+Enter must never submit unexpectedly. */
export default function MessageComposer({ value, onChange, onSend, disabled, canSend, connectionStatus, onSelectFiles, canAttach }) {
  const connectionMessage = {
    connecting: "Connecting… You can draft a message while you wait.",
    reconnecting: "Reconnecting… Your draft is kept. Sending will resume when connected.",
  }[connectionStatus];
  const submitted = useRef(false);
  const fileInput = useRef(null);
  useEffect(() => {
    submitted.current = false;
  }, [value]);
  const submit = (event) => {
    event.preventDefault();
    if (submitted.current || disabled || !canSend || !value.trim() || value.length > 10000) return;
    submitted.current = true;
    if (onSend(value)) onChange("");
    else submitted.current = false;
  };
  return (
    <form className="messaging-composer border-top" onSubmit={submit} aria-label="Send a message">
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        aria-label="Choose message attachments"
        disabled={!canAttach}
        onChange={(event) => {
          onSelectFiles?.(Array.from(event.target.files || []));
          event.target.value = "";
        }}
      />
      <div className="d-flex gap-2 align-items-end">
        <Button
          color="light"
          type="button"
          disabled={!canAttach}
          onClick={() => fileInput.current?.click()}
          aria-label="Attach files"
          title="Attach files or drag files into this conversation"
        >
          <i className="ri-attachment-2" aria-hidden="true" />
        </Button>
        <div className="flex-grow-1">
          <label className="visually-hidden" htmlFor="messaging-composer">
            Message text
          </label>
          <Input
            id="messaging-composer"
            type="textarea"
            rows={2}
            maxLength={10000}
            value={value}
            placeholder="Type your message…"
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !event.isComposing) submit(event);
            }}
            aria-describedby={`messaging-composer-help${connectionMessage ? " messaging-composer-status" : ""}`}
          />
        </div>
        <Button
          color="primary"
          type="submit"
          disabled={disabled || !canSend || !value.trim() || value.length > 10000}
          aria-label="Send message"
        >
          <i className="ri-send-plane-fill" aria-hidden="true" />
        </Button>
      </div>
      {connectionMessage && (
        <div id="messaging-composer-status" className="small text-muted mt-2" role="status">
          {connectionMessage}
        </div>
      )}
      <div id="messaging-composer-help" className="d-flex justify-content-between gap-2 small text-muted mt-1">
        <span>Enter to send · Shift+Enter for a new line</span>
        <span>{value.length.toLocaleString()} / 10,000</span>
      </div>
    </form>
  );
}
