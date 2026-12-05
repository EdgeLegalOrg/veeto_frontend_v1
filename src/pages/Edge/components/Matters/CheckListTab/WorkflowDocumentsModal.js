import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import { toast } from "react-toastify";
import { API } from "pages/Edge/apis";
import MasterFileBinderModal from "../Attachments/MasterFileBinderModal";
import TeamPrecedentPreview from "../../TeamPrecedents/TeamPrecedentPreview";
import TemplateErrorModal from "../../TemplateErrors/TemplateErrorModal";
import { templateErrorDetails } from "../../TemplateErrors/templateErrors";
import { downloadPreparedDocuments } from "pages/Edge/utils/batchDocumentDownload";
import { canGenerate, documentError, documentKey, requestTaskDocumentBatch, taskDocumentsEndpoint, toggleDocumentSelection } from "./taskDocuments";

/** The task details and download dialog share a selection. The server prepares files in Admin's saved order. */
const WorkflowDocumentsModal = ({ task, matter, onClose, initialData = null, selected, setSelected }) => {
  const [documents, setDocuments] = useState([]);
  const [checksum, setChecksum] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [sourcePreview, setSourcePreview] = useState(null);
  const [templateErrors, setTemplateErrors] = useState([]);
  const revision = useRef(0);
  const endpoint = taskDocumentsEndpoint(matter.id, task.id);
  const previewApi = useMemo(() => ({
    preview: (id, options = {}) => API.get(`${endpoint}/${sourcePreview?.kind}/${id}/original`, { ...options, responseType: "blob" }),
    download: (id) => API.get(`${endpoint}/${sourcePreview?.kind}/${id}/original`, { responseType: "blob" }),
  }), [endpoint, sourcePreview?.kind]);
  useEffect(() => {
    const current = ++revision.current;
    setGenerating(false);
    setError("");
    setTemplateErrors([]);
    if (initialData && Array.isArray(initialData.documents)) {
      setDocuments(initialData.documents);
      setChecksum(initialData.checksum ?? null);
      setLoading(false);
      return () => { revision.current++; };
    }
    setLoading(true);
    setDocuments([]);
    setChecksum(null);
    (async () => {
      try {
        const response = await API.get(endpoint);
        if (revision.current === current) {
          setDocuments(response.data.documents || []);
          setChecksum(response.data.checksum);
        }
      } catch (err) {
        const message = await documentError(err);
        if (revision.current === current) setError(message);
      } finally {
        if (revision.current === current) setLoading(false);
      }
    })();
    return () => { revision.current++; };
  }, [endpoint, initialData]);
  const eligible = documents.filter(canGenerate);
  // Filtering the configured list, rather than iterating the Set, keeps Admin's order.
  const chosen = eligible.filter((link) => selected.has(documentKey(link)));
  const legacy = documents.some((link) => !["PRECEDENT", "FORM"].includes(link.kind));
  const generate = async () => {
    if (generating || loading || !chosen.length) return;
    const current = revision.current;
    setGenerating(true);
    setError("");
    try {
      const outputs = await requestTaskDocumentBatch(endpoint, checksum, chosen);
      if (revision.current !== current) return;
      downloadPreparedDocuments(outputs);
      toast.success("Document downloads started. Review them before uploading through the Veeto plugin.");
    } catch (err) {
      const validation = await templateErrorDetails(err);
      if (revision.current !== current) return;
      if (validation) setTemplateErrors([validation]);
      else {
        const message = await documentError(err);
        if (revision.current === current) setError(message);
      }
    } finally { if (revision.current === current) setGenerating(false); }
  };
  return <>
    <Modal isOpen toggle={generating ? undefined : onClose} size="lg" centered scrollable backdrop="static" keyboard={!generating} className="workflow-documents-modal">
      <ModalHeader toggle={generating ? undefined : onClose}>Documents — {task.taskTitle}</ModalHeader>
      <ModalBody>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {loading ? <div className="d-flex gap-2 align-items-center py-4" role="status"><Spinner size="sm" color="primary" />Loading task documents…</div> : <>
          {!documents.length ? <p className="text-muted">No Precedents or Forms are configured for this task.</p> : <p className="small text-muted">Select the documents you need. They generate in the configured order and download as separate, numbered files. Allow multiple downloads in your browser if prompted. Review the files, then upload them through the Veeto plugin.</p>}
          {legacy && <div className="alert alert-warning" role="alert">Legacy links cannot be selected. Ask an administrator to review their Precedent/Form configuration.</div>}
          {!!documents.length && <div className="d-flex align-items-center gap-2 flex-wrap mb-3">
            <Button size="sm" outline color="primary" disabled={generating || !eligible.length || chosen.length === eligible.length} onClick={() => setSelected(new Set(eligible.map(documentKey)))}>Select all</Button>
            <Button size="sm" outline color="primary" disabled={generating || !chosen.length} onClick={() => setSelected(new Set())}>Clear selection</Button>
            <span className="small text-muted" role="status">{chosen.length} selected</span>
          </div>}
          {documents.map((link) => <div className="workflow-document-row" key={documentKey(link)}>
            <input type="checkbox" aria-label={`Select ${link.name}`} disabled={generating || !canGenerate(link)} checked={canGenerate(link) && selected.has(documentKey(link))} onChange={() => setSelected((previous) => toggleDocumentSelection(previous, link))} />
            <div className="flex-grow-1"><strong>{link.name}</strong><div className="small text-muted">
              {link.kind === "FORM" ? "Form" : link.kind === "PRECEDENT" ? "Precedent" : "Legacy document"}{link.type ? ` · ${link.type.toUpperCase()}` : ""}{!link.available ? " — deleted or unavailable" : ""}
            </div></div>
            {link.available && <Button size="sm" outline color="primary" disabled={generating} onClick={() => link.kind === "MATTER_ATTACHMENT" ? setPreview(link.documentId) : setSourcePreview(link)}>Preview original</Button>}
          </div>)}
        </>}
        {generating && <div className="d-flex align-items-center gap-2 mt-3" role="status" aria-live="polite"><Spinner color="primary" size="sm" /><span>Preparing selected documents… Downloads start only when every selected document is ready.</span></div>}
      </ModalBody>
      <ModalFooter>
        <Button outline color="primary" disabled={generating} onClick={onClose}>Close</Button>
        <Button color="primary" disabled={loading || generating || !chosen.length} onClick={generate}>
          {generating ? "Generating…" : `Generate & Download Selected (${chosen.length})`}
        </Button>
      </ModalFooter>
    </Modal>
    <TemplateErrorModal errors={templateErrors} onClose={() => setTemplateErrors([])} />
    {preview != null && <MasterFileBinderModal isOpen toggle={() => setPreview(null)} matterId={matter.id} matterData={matter} initialAttachmentId={preview} initialSelectedIds={[preview]} />}
    {sourcePreview && <TeamPrecedentPreview contentApi={previewApi} file={{ id: sourcePreview.documentId, name: sourcePreview.name, type: sourcePreview.type }} onClose={() => setSourcePreview(null)} />}
  </>;
};
export default WorkflowDocumentsModal;
