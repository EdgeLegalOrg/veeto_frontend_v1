import { v4 as uuidv4 } from "uuid";
import { API } from "../../apis";

/** Use the authenticated API instance; company, office and sender never come from UI parameters. */
const envelope = (response) => {
  const body = response.data;
  if (!body?.success) throw new Error(body?.error?.message || "Messaging could not be loaded. Please retry.");
  return body;
};

export const lookupMatterDestination = (matterNumber, signal) =>
  API.get("/api/messaging/matter-destinations", { params: { matterNumber }, signal }).then(envelope);
export const getMatterDestinationFolders = (id, signal) =>
  API.get(`/api/messaging/matter-destinations/${id}/folders`, { signal }).then(envelope);
export const addMessageToMatter = (conversationId, messageId, request) =>
  API.post(`/api/messaging/conversations/${conversationId}/messages/${messageId}/add-to-matter`, request).then(envelope);

export const listConversations = (page, signal) =>
  API.get("/api/messaging/conversations", { params: { requestId: uuidv4(), page, pageSize: 25 }, signal }).then(envelope);

export const searchRecipients = (query, page, signal) =>
  API.get("/api/messaging/recipients", { params: { requestId: uuidv4(), query, page, pageSize: 25 }, signal }).then(envelope);

export const startConversation = (recipientUserId, signal) =>
  API.post("/api/messaging/conversations", { requestId: uuidv4(), data: { recipientUserId } }, { signal }).then(envelope);

export const getConversation = (id, signal) =>
  API.get(`/api/messaging/conversations/${id}`, { params: { requestId: uuidv4() }, signal }).then(envelope);

export const getHistory = (id, beforeSequence, signal, archivedOnly = false) =>
  API.get(`/api/messaging/conversations/${id}/messages`, {
    params: { requestId: uuidv4(), pageSize: 50, archivedOnly, ...(beforeSequence == null ? {} : { beforeSequence }) },
    signal,
  }).then(envelope);

export const messagingStatus = (error) => error?.response?.status || error?.status;
export const messagingError = (error) => {
  switch (messagingStatus(error)) {
    case 401:
      return "Your session is no longer available. Please sign in again.";
    case 403:
      return "Messaging is unavailable for this account or office. Please contact your administrator.";
    case 404:
      return "This conversation or colleague is no longer available. Refresh and try again.";
    default:
      return messagingStatus(error) >= 500
        ? "Messaging could not be loaded. Please try again."
        : error?.response?.data?.message ||
            error?.response?.data?.error?.message ||
            error?.message ||
            "Messaging could not be loaded. Please try again.";
  }
};

/** Used only for display; the backend independently verifies both canonical and participant membership. */
export const otherParticipant = (conversation, userId) =>
  conversation?.participants?.find((person) => String(person.userId) !== String(userId));

/** Personal task archive; the server resolves the acting user from authentication. */
export const changeMessageArchive = (conversationId, messageId, archived, signal) => {
  const url = `/api/messaging/conversations/${conversationId}/messages/${messageId}/archive`;
  const options = { params: { requestId: uuidv4() }, signal };
  return (archived ? API.put(url, null, options) : API.delete(url, options)).then(envelope);
};

/** All-conversation caller-private baseline; never derive a navigation total from one list page. */
export const getUnreadSummary = (signal) =>
  API.get("/api/messaging/conversations/unread", { params: { requestId: uuidv4() }, signal }).then(envelope);

/** Attachment requests share the application's existing bearer-token/session handling. */
export const getAttachmentPolicy = (signal) => API.get("/api/messaging/attachment-policy", { signal }).then(envelope);
export const prepareAttachmentStorage = (id, signal) =>
  API.put(`/api/messaging/conversations/${id}/storage`, null, { params: { requestId: uuidv4() }, signal }).then(envelope);
export const uploadMessageAttachment = (id, file, signal, onUploadProgress) => {
  const data = new FormData();
  data.append("file", file);
  return API.post(`/api/messaging/conversations/${id}/attachments`, data, { signal, onUploadProgress }).then(envelope);
};
export const listConversationAttachments = (id, search, cursor, signal) =>
  API.get(`/api/messaging/conversations/${id}/attachments`, {
    params: { pageSize: 25, ...(search ? { search } : {}), ...(cursor || {}) },
    signal,
  }).then(envelope);
export const getAttachmentFile = (conversationId, attachmentId, signal) =>
  API.get(`/api/messaging/conversations/${conversationId}/attachments/${attachmentId}/download`, { responseType: "blob", signal });

/** Download failures can arrive as JSON inside a blob; never display their binary representation. */
export const attachmentError = async (error) => {
  let body = error?.response?.data;
  if (typeof Blob !== "undefined" && body instanceof Blob) {
    try {
      body = JSON.parse(await body.text());
    } catch {
      body = null;
    }
  }
  if (messagingStatus(error) === 401 || messagingStatus(error) === 403) return messagingError(error);
  return (
    body?.message ||
    body?.error?.message ||
    (messagingStatus(error) >= 500
      ? "Attachment storage is unavailable. Please try again later."
      : error?.message || "The attachment could not be processed. Please try again.")
  );
};
