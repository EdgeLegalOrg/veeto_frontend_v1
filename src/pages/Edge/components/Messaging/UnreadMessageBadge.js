import React from "react";
import { useMessaging } from "./MessagingProvider";

/** Count every unread incoming message in this office, including conversations outside the loaded page. */
export default function UnreadMessageBadge({ compact = false }) {
  const messaging = useMessaging();
  const count = messaging?.socket.unreadTotal || 0;
  if (!messaging?.socket.unreadReady || count <= 0) return null;
  const label = `${count.toLocaleString()} unread messages`;
  return (
    <span className={`badge rounded-pill bg-danger ${compact ? "position-absolute top-0 start-100 translate-middle" : "ms-auto"}`}
      role="status" aria-label={label} title={label}>
      {count > 99 ? "99+" : count}
    </span>
  );
}
