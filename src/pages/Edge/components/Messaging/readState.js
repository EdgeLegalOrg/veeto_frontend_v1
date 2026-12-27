/** The server owns counts. Never derive unread by subtracting sequences (own messages do not count). */
export function normalizeReadState(value, userId) {
  if (
    !value ||
    value.conversationId == null ||
    String(value.userId) !== String(userId) ||
    ![value.lastReadSequence, value.latestMessageSequence, value.unreadCount].every(
      (number) => Number.isSafeInteger(number) && number >= 0,
    ) ||
    value.lastReadSequence > value.latestMessageSequence ||
    value.unreadCount > value.latestMessageSequence - value.lastReadSequence
  )
    return null;
  return value;
}

/** Sends and reads share a server lock; neither coordinate may move backward on a delayed delivery. */
export function newerReadState(previous, next) {
  if (!previous) return true;
  return (
    next.lastReadSequence >= previous.lastReadSequence &&
    next.latestMessageSequence >= previous.latestMessageSequence &&
    (next.lastReadSequence > previous.lastReadSequence || next.latestMessageSequence > previous.latestMessageSequence)
  );
}

/** A live high sequence is not evidence that all intervening events have arrived. */
export function contiguousReadSequence(httpMessages, mergedMessages) {
  let sequence = httpMessages[httpMessages.length - 1]?.sequence || 0;
  for (const message of mergedMessages) {
    if (message.sequence <= sequence) continue;
    if (message.sequence !== sequence + 1) break;
    sequence = message.sequence;
  }
  return sequence;
}
