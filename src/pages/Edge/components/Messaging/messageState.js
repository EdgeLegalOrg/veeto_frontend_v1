/** Socket timestamps may be ISO strings or Jackson's epoch-second numbers; REST normally uses ISO. */
export function normalizeMessage(message) {
  if (
    !message ||
    message.id == null ||
    message.conversationId == null ||
    !Number.isSafeInteger(message.sequence) ||
    message.sequence < 1 ||
    message.senderUserId == null ||
    typeof message.clientRequestId !== "string" ||
    typeof message.text !== "string"
  )
    return null;
  const date = new Date(typeof message.createdAt === "number" ? message.createdAt * 1000 : message.createdAt);
  if (!Number.isFinite(date.getTime())) return null;
  return { ...message, createdAt: date.toISOString(), attachments: Array.isArray(message.attachments) ? message.attachments : [] };
}

/** Arrival order is not commit order. ACKs, live events and history must share saved-message identities. */
export function mergeMessages(previous, incoming) {
  const rows = new Map(previous.map((message) => [String(message.id), message]));
  incoming.forEach((value) => {
    const message = normalizeMessage(value);
    if (message) rows.set(String(message.id), message);
  });
  return [...rows.values()].sort((left, right) => left.sequence - right.sequence);
}

export const confirmsPending = (message, pending) =>
  String(message.conversationId) === String(pending.conversationId) &&
  String(message.senderUserId) === String(pending.senderUserId) &&
  message.clientRequestId === pending.clientRequestId &&
  message.text === pending.text &&
  JSON.stringify((message.attachments || []).map((file) => String(file.id)).sort()) ===
    JSON.stringify((pending.attachmentIds || []).map(String).sort());
