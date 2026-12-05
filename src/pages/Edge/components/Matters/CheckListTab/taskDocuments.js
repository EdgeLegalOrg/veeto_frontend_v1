import { API } from "pages/Edge/apis";

export const taskDocumentsEndpoint = (matterId, taskId) =>
  `/api/matter/checklist/workflow/matters/${matterId}/tasks/${taskId}/documents`;

export const documentKey = (link) => `${link.kind}:${link.documentId}`;

export const canGenerate = (link) => Boolean(link.available) && ["PRECEDENT", "FORM"].includes(link.kind);

export const toggleDocumentSelection = (selected, link) => {
  const next = new Set(selected);
  const key = documentKey(link);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
};

export const requestTaskDocumentBatch = async (endpoint, checksum, documents, signal) => {
  const response = await API.post(`${endpoint}/generate`, {
    checksum,
    documents: documents.map(({ kind, documentId }) => ({ kind, documentId })),
  }, { timeout: 0, signal });
  const outputs = response.data?.documents;
  if (!Array.isArray(outputs) || outputs.length !== documents.length) throw new Error("Incomplete document batch");
  return outputs;
};

export const documentError = async (error) => {
  let body = error.response?.data;
  if (body instanceof Blob) {
    try { body = JSON.parse(await body.text()); } catch { body = null; }
  }
  return body?.message || body?.error?.message || "Workflow documents could not be prepared. Please try again.";
};
