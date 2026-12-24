import React, { useEffect, useId, useRef, useState } from "react";
import { MessagingAvatar } from "./ConversationSidebar";

/** Show only participant details supplied by the authorised conversation response. */
export default function StaffProfileCard({ person, siteName }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const cardId = useId();
  const name = person?.fullName || "Staff member";
  const details = [
    ["Email", person?.email],
    ["Phone", person?.phoneNumber],
    ["Office", siteName],
  ].filter(([, value]) => typeof value === "string" && value.trim());

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event) => {
      if (!wrapper.current?.contains(event.target)) setOpen(false);
    };
    const dismissOnEscape = (event) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [open]);

  return (
    <div className="messaging-profile flex-grow-1" ref={wrapper}>
      <button
        type="button"
        ref={trigger}
        className="messaging-profile-trigger"
        disabled={!person}
        aria-label={`View ${name}'s profile`}
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <MessagingAvatar name={name} />
        <span className="messaging-heading">
          <span className="d-block fw-semibold text-break">{person ? name : "Conversation"}</span>
          <span className="small text-muted">Private conversation</span>
        </span>
      </button>
      {open && person && (
        <div id={cardId} className="messaging-profile-card" role="region" aria-labelledby={`${cardId}-name`}>
          <div className="d-flex align-items-center gap-2 mb-3">
            <MessagingAvatar name={name} />
            <div className="messaging-heading">
              <h6 id={`${cardId}-name`} className="mb-1 text-break">{name}</h6>
              <span className="small text-muted text-break">{person.occupation?.trim() || "Staff member"}</span>
            </div>
            <button
              type="button"
              className="btn-close ms-auto flex-shrink-0"
              aria-label="Close profile"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
              }}
            />
          </div>
          {details.length > 0 && (
            <dl className="small mb-3">
              {details.map(([label, value]) => (
                <React.Fragment key={label}>
                  <dt className="text-muted fw-normal">{label}</dt>
                  <dd className="text-break mb-2">{value.trim()}</dd>
                </React.Fragment>
              ))}
            </dl>
          )}
          <p className="small mb-0 text-muted">
            {person.availability === "UNAVAILABLE"
              ? "Currently unavailable for messaging."
              : "Available for messaging in this office."}
          </p>
        </div>
      )}
    </div>
  );
}
