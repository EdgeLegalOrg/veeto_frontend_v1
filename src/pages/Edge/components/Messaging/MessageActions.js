import React from "react";
import { DropdownItem, DropdownMenu, DropdownToggle, UncontrolledDropdown } from "reactstrap";

/** Saved-message actions affect only the current user's task view. */
export default function MessageActions({ archived, busy, senderName, onArchive }) {
  return (
    <UncontrolledDropdown className="messaging-message-actions">
      <DropdownToggle
        color="link"
        className="messaging-message-menu-button"
        disabled={busy}
        aria-label={`Message actions for ${senderName}`}
        title="Message actions"
      >
        <i className={busy ? "ri-loader-4-line messaging-refreshing" : "ri-more-2-fill"} aria-hidden="true" />
      </DropdownToggle>
      {/* Portal the menu outside the scrolling history so edge messages do not clip its actions. */}
      <DropdownMenu end container="body" strategy="fixed" className="messaging-message-menu">
        <DropdownItem onClick={onArchive}>
          <i className={archived ? "ri-inbox-unarchive-line me-2" : "ri-archive-line me-2"} aria-hidden="true" />
          {archived ? "Restore" : "Archive"}
        </DropdownItem>
      </DropdownMenu>
    </UncontrolledDropdown>
  );
}
