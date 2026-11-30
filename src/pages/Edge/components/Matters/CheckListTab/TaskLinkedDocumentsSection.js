import React, { useEffect, useState } from "react";
import { Button, Spinner } from "reactstrap";
import { API } from "pages/Edge/apis";

/** Resolve names through the existing authorised document listing, never from master-library IDs alone. */
const TaskLinkedDocumentsSection = ({ matterId, taskId, links, isOpen, onLoaded }) => {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const linkKey = JSON.stringify(links || []);
  const hasLinks = !!links?.length;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setDocuments([]);
    setError("");
    setLoading(false);
    onLoaded?.(null);
    if (!isOpen || !hasLinks || !matterId || !taskId) return () => controller.abort();

    setLoading(true);
    (async () => {
      try {
        const { data } = await API.get(`/api/matter/checklist/workflow/matters/${matterId}/tasks/${taskId}/documents`, { signal: controller.signal });
        if (active) {
          const docs = data.documents || [];
          setDocuments(docs);
          onLoaded?.({ taskId, documents: docs, checksum: data.checksum ?? null });
        }
      } catch (err) {
        if (active && !controller.signal.aborted) {
          setError(err?.response?.data?.message || "Could not load linked document names.");
          onLoaded?.(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [matterId, taskId, isOpen, hasLinks, linkKey, retry, onLoaded]);

  if (!hasLinks) return <p className="text-muted fs-13 mb-2">No documents linked.</p>;
  if (loading) return <div className="d-flex align-items-center gap-2 text-muted fs-13 mb-2" role="status"><Spinner size="sm" />Loading document names…</div>;
  if (error) return <div className="fs-13 mb-2" role="alert"><span className="text-danger">{error}</span> <Button size="sm" color="primary" outline onClick={() => setRetry((value) => value + 1)}>Retry</Button></div>;
  if (!documents.length) return <p className="text-muted fs-13 mb-2">No documents available.</p>;

  return <ol className="ps-3 mb-2 fs-13">
    {documents.map((document) => <li key={`${document.kind}-${document.documentId}`} className="mb-2">
      <span className="fw-medium text-break">{document.name || "Unavailable document"}</span>
      <div className="text-muted fs-12">
        {document.kind === "FORM" ? "Form" : document.kind === "PRECEDENT" ? "Precedent" : "Legacy document"}
        {document.type ? ` · ${document.type.toUpperCase()}` : ""}
        {!document.available ? " · Deleted or unavailable" : ""}
      </div>
    </li>)}
  </ol>;
};

export default TaskLinkedDocumentsSection;
