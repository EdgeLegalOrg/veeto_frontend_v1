import React, { useEffect, useLayoutEffect, useRef } from "react";
import { Button, Input } from "reactstrap";

/** Drafts belong to the signed-in session; IME composition and Shift+Enter must never submit unexpectedly. */
export default function MessageComposer({ value, onChange, onSend, disabled, canSend, connectionStatus, onSelectFiles, canAttach }) {
  const connectionMessage = {
    connecting: "Connecting… You can draft a message while you wait.",
    reconnecting: "Reconnecting… Your draft is kept. Sending will resume when connected.",
  }[connectionStatus];
  const submitted = useRef(false);
  const fileInput = useRef(null);
  const textInput = useRef(null);
  // Grow with the draft while keeping short messages compact and long drafts scrollable.
  useLayoutEffect(() => {
    const input = textInput.current;
    if (!input) return;
    const resize = () => {
      input.style.height = "0px";
      input.style.height = `${Math.min(input.scrollHeight, 144)}px`;
    };
    resize();
    // Opening Shared files changes the pane width without a window resize. Ignore
    // height-only observations so growing the textarea does not trigger a resize loop.
    const container = input.parentElement;
    let previousWidth = container?.getBoundingClientRect().width;
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === previousWidth) return;
      previousWidth = entry.contentRect.width;
      resize();
    });
    if (container) observer?.observe(container);
    window.addEventListener("resize", resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [value]);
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
      <div className="messaging-composer-input">
        <Button
          color="light"
          className="messaging-attach-button"
          type="button"
          disabled={!canAttach}
          onClick={() => fileInput.current?.click()}
          aria-label="Attach files"
          title="Attach files or drag files into this conversation"
        >
          <i className="ri-attachment-2" aria-hidden="true" />
        </Button>
        <div className="messaging-composer-text">
          <label className="visually-hidden" htmlFor="messaging-composer">
            Message text
          </label>
          <Input
            id="messaging-composer"
            innerRef={textInput}
            type="textarea"
            rows={1}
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
          className="messaging-send-button"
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
      <div id="messaging-composer-help" className="d-flex justify-content-between gap-2 small text-muted">
        <span>Enter to send · Shift+Enter for a new line</span>
        {value.length > 0 && <span className="messaging-composer-count">{value.length.toLocaleString()} / 10,000</span>}
      </div>
    </form>
  );
}
