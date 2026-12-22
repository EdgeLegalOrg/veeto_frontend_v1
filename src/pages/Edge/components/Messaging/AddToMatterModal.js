import React, { useEffect, useRef, useState } from "react";
import { Modal, ModalHeader, ModalBody, ModalFooter, Button, Input, Label, Spinner } from "reactstrap";
import { v4 as uuidv4 } from "uuid";
import { Link } from "react-router-dom";
import { addMessageToMatter, attachmentError, getMatterDestinationFolders, lookupMatterDestination } from "./api";
import { formatFileSize } from "./attachmentUtils";
import { useMessaging } from "./MessagingProvider";

/** Files stay in the conversation. The server independently checks participant and matter-edit access. */
export default function AddToMatterModal({ conversationId, message, onClose }) {
  const { matterCopyRequests } = useMessaging();
  const files = message.attachments || [];
  const [selected, setSelected] = useState(files.length === 1 ? [files[0].id] : []);
  const [matterNumber, setMatterNumber] = useState("");
  const [matter, setMatter] = useState(null);
  const [folders, setFolders] = useState([]);
  const [folderId, setFolderId] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null);
  const attempted = useRef(false), submitting = useRef(false), mounted = useRef(true);
  const lookupRequest = useRef(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; lookupRequest.current?.abort(); };
  }, []);
  const loadMatter = async () => {
    if (attempted.current || !/^[0-9]+$/.test(matterNumber.trim())) return;
    lookupRequest.current?.abort();
    const controller = new AbortController();
    lookupRequest.current = controller;
    setLookingUp(true); setMatter(null); setError("");
    try {
      const response = await lookupMatterDestination(matterNumber.trim(), controller.signal);
      if (!controller.signal.aborted) setMatter(response.data);
    } catch (failure) {
      const text = await attachmentError(failure);
      if (!controller.signal.aborted) setError(text);
    } finally { if (!controller.signal.aborted) setLookingUp(false); }
  };
  useEffect(() => {
    setFolders([]); setFolderId("");
    if (!matter) { setLoadingFolders(false); return; }
    const controller = new AbortController();
    setLoadingFolders(true); setError("");
    (async () => {
      try {
        const response = await getMatterDestinationFolders(matter.id, controller.signal);
        if (controller.signal.aborted) return;
        const rows = response.data?.folders || [];
        setFolders(rows);
        const root = rows.find((row) => String(row.id) === String(response.data?.defaultRootId));
        setFolderId(root ? String(root.id) : rows.length === 1 ? String(rows[0].id) : "");
      } catch (failure) {
        const text = await attachmentError(failure);
        if (!controller.signal.aborted) setError(text);
      } finally { if (!controller.signal.aborted) setLoadingFolders(false); }
    })();
    return () => controller.abort();
  }, [matter]);
  const folderPath = (folder) => {
    const names = [folder.name], seen = new Set([folder.id]);
    let parent = folders.find((row) => row.id === folder.parentId);
    while (parent && !seen.has(parent.id)) {
      seen.add(parent.id); names.unshift(parent.name);
      parent = folders.find((row) => row.id === parent.parentId);
    }
    return names.join(" / ");
  };
  const save = async () => {
    if (submitting.current || !matter || !folderId || !selected.length) return;
    submitting.current = true; attempted.current = true; setBusy(true); setError("");
    // Identical selections reuse the UUID even if the response is lost or the modal is reopened.
    const attachmentIds = [...selected].sort((a, b) => a - b);
    const key = JSON.stringify([conversationId, message.id, matter.id, folderId, attachmentIds]);
    if (!matterCopyRequests.current.has(key)) matterCopyRequests.current.set(key, uuidv4());
    try {
      const response = await addMessageToMatter(conversationId, message.id, {
        requestId: matterCopyRequests.current.get(key), matterId: matter.id, folderId: Number(folderId), attachmentIds,
      });
      if (mounted.current) setResults(response.data);
    } catch (failure) {
      const text = await attachmentError(failure);
      if (mounted.current) setError(`${text} Retry uses the same request and skips files already saved.`);
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const complete = results?.length === selected.length && results.every((row) => row.matterAttachmentId != null);
  return (
    <Modal isOpen toggle={busy ? undefined : onClose} centered scrollable
      className="messaging-matter-copy-modal" backdrop={busy ? "static" : true} keyboard={!busy}>
      <ModalHeader className="bg-light" toggle={busy ? undefined : onClose}>Add to matter</ModalHeader>
      <ModalBody>
        <div className="matter-copy-notice">
          <i className="ri-information-line" aria-hidden="true" />
          <p className="mb-0">A copy will be available to users with access to the matter. The original stays in this conversation.</p>
        </div>
        <fieldset disabled={busy || attempted.current} className="matter-copy-fields">
          <legend className="visually-hidden">Files and destination</legend>
          <section className="matter-copy-section" aria-labelledby="matter-copy-files-title">
            <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
              <h6 id="matter-copy-files-title" className="mb-0">Attachments</h6>
              <span className="badge bg-primary-subtle text-primary">{selected.length} of {files.length} selected</span>
            </div>
            <div className="matter-copy-file-list">
              {files.map((file) => (
                <Label check for={`matter-copy-${file.id}`} className="matter-copy-file" key={file.id}
                  data-selected={selected.includes(file.id)}>
                  <Input type="checkbox" id={`matter-copy-${file.id}`} className="matter-copy-checkbox"
                    checked={selected.includes(file.id)} onChange={(event) => setSelected((value) =>
                      event.target.checked ? [...value, file.id] : value.filter((id) => id !== file.id))} />
                  <span className="matter-copy-file-icon"><i className="ri-file-text-line" aria-hidden="true" /></span>
                  <span className="matter-copy-file-details">
                    <span className="matter-copy-filename">{file.originalFilename}</span>
                    <span className="small text-muted">{formatFileSize(file.sizeBytes)}</span>
                  </span>
                </Label>
              ))}
            </div>
          </section>
          <section className="matter-copy-section" aria-labelledby="matter-copy-destination-title">
            <h6 id="matter-copy-destination-title" className="mb-3">Destination</h6>
            <Label for="matter-copy-number" className="form-label">Matter number <span className="text-danger">*</span></Label>
            <div className="matter-copy-lookup">
              <Input id="matter-copy-number" inputMode="numeric" maxLength={10} value={matterNumber}
                placeholder="Enter the complete matter number" aria-describedby="matter-copy-number-help"
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); loadMatter(); } }}
                onChange={(event) => {
                  lookupRequest.current?.abort(); setLookingUp(false);
                  setMatterNumber(event.target.value); setMatter(null); setError("");
                }} />
              <Button color="outline-primary" disabled={lookingUp || !/^[0-9]+$/.test(matterNumber.trim())} onClick={loadMatter}>
                {lookingUp ? <><Spinner size="sm" className="me-2" />Loading…</> : "Load matter"}
              </Button>
            </div>
            <p id="matter-copy-number-help" className="small text-muted mt-2 mb-0">Enter the full number, then press Enter or click Load matter.</p>
            {matter && (
              <div className="matter-copy-destination" role="status">
                <i className="ri-folder-check-line" aria-hidden="true" />
                <div><strong>Matter #{matter.matterNumber}</strong>
                  {matter.letterSubject && <div className="small text-muted text-break">{matter.letterSubject}</div>}
                </div>
              </div>
            )}
            <div className="mt-3">
              <Label for="matter-copy-folder" className="form-label">Destination folder <span className="text-danger">*</span></Label>
              <Input type="select" id="matter-copy-folder" value={folderId} disabled={!matter || loadingFolders}
                onChange={(event) => setFolderId(event.target.value)}>
                <option value="">{loadingFolders ? "Loading folders…" : "Choose a folder"}</option>
                {[...folders].sort((a, b) => folderPath(a).localeCompare(folderPath(b))).map((folder) => (
                  <option key={folder.id} value={folder.id}>{folderPath(folder)} ({folder.provider})</option>
                ))}
              </Input>
            </div>
            {matter && !loadingFolders && !folders.length && (
              <div className="alert alert-warning small mt-3 mb-0">No folders are configured. Open this matter’s Attachments tab and set up its storage first.</div>
            )}
          </section>
        </fieldset>
        {error && <div className="alert alert-danger mt-3 mb-0 text-break" role="alert">{error}</div>}
        {results && (
          <section className="matter-copy-results" aria-live="polite" aria-labelledby="matter-copy-results-title">
            <h6 id="matter-copy-results-title">Results</h6>
            {results.map((row) => (
              <div key={row.attachmentId} className={`alert ${row.matterAttachmentId != null ? "alert-success" : "alert-warning"} py-2 mb-2`}>
                <div className="matter-copy-filename">{files.find((file) => file.id === row.attachmentId)?.originalFilename}</div>
                <div className="small">{row.matterAttachmentId != null ? "Added to matter" : row.error}</div>
              </div>
            ))}
            <Link to={`/Matters?matterId=${matter.id}`} onClick={onClose} className="small">Open Matter #{matter.matterNumber} → Attachments</Link>
          </section>
        )}
      </ModalBody>
      <ModalFooter>
        <span className="small text-muted matter-copy-selection-summary">{selected.length} {selected.length === 1 ? "file" : "files"} selected</span>
        <div className="d-flex gap-2">
          <Button color="light" disabled={busy} onClick={onClose}>{complete ? "Close" : "Cancel"}</Button>
          {!complete && (
            <Button color="primary" disabled={busy || !selected.length || !matter || !folderId || loadingFolders} onClick={save}>
              {busy && <Spinner size="sm" className="me-2" />}{busy ? "Adding…" : attempted.current ? "Retry" : "Add to matter"}
            </Button>
          )}
        </div>
      </ModalFooter>
    </Modal>
  );
}
