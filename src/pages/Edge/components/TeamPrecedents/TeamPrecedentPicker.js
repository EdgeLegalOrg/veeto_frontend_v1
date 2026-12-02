import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Input, Modal, ModalHeader, ModalBody, ModalFooter } from "reactstrap";
import TemplateErrorModal from "../TemplateErrors/TemplateErrorModal";
import { templateErrorDetails } from "../TemplateErrors/templateErrors";
import fileDownload from "js-file-download";
import { toast } from "react-toastify";
import { checkHasPermission } from "../../utils/utilFunc";
import { documentFoldersApi } from "../Matters/Attachments/documentFoldersApi";
import { getStorageTypeApi } from "../../apis";
import TeamPrecedentBrowser from "./TeamPrecedentBrowser";
import { documentComparator } from "../DocumentFolders/documentSort";
import DocumentGenerationConfirmation from "../DocumentFolders/DocumentGenerationConfirmation";
import { downloadName, generateTeamPrecedentsBatch, precedentError, useTeamPrecedent } from "./api";
import { downloadPreparedDocuments } from "../../utils/batchDocumentDownload";

/** Matter-only generation/copy controls; library management has no matter actions. */
const TeamPrecedentPicker = ({ matter, onClose, onSaved, initialFile }) => {
  const [chosen, setChosen] = useState(initialFile ? { file: initialFile } : null);
  const [action, setAction] = useState(initialFile && !["doc", "docx"].includes(initialFile.type?.toLowerCase()) ? "COPY" : "GENERATE");
  const [output, setOutput] = useState("DOWNLOAD");
  const [name, setName] = useState(initialFile?.name || "");
  const [folders, setFolders] = useState([]);
  const [folderId, setFolderId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [templateErrors, setTemplateErrors] = useState([]);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [selectionState, setSelectionState] = useState({ selectedFiles: [], folders: [] });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const canSave = checkHasPermission("UpdateMatter") && (!matter?.flagArchived || checkHasPermission("EditArchivedMatter"));
  const saves = output !== "DOWNLOAD";
  const word = ["doc", "docx"].includes(chosen?.file.type?.toLowerCase());

  useEffect(() => {
    if (!saves || !chosen || !canSave) return;
    let active = true;
    setLoading(true);
    setError("");
    setFolderId("");
    const api = documentFoldersApi("MATTER_ATTACHMENT", matter.id);
    (async () => {
      try {
        const [response, storage] = await Promise.all([api.list(), getStorageTypeApi({ siteId: matter.siteId })]);
        const provider = storage.data?.success ? storage.data.data : null;
        let next = response.data.folders || [];
        if (
          active &&
          !next.some((folder) => folder.parentId == null && folder.provider === provider) &&
          ["SERVER", "ONEDRIVE"].includes(provider)
        ) {
          const root = await api.root(provider);
          next = [...next.filter((folder) => folder.id !== root.data.id), root.data];
        }
        if (!active) return;
        // Derived outputs must be saved in an ordinary folder, never inside a protected email.
        const byId = new Map(next.map((folder) => [folder.id, folder]));
        next = next.filter((folder) => {
          const visited = new Set();
          let cursor = folder;
          while (cursor && !visited.has(cursor.id)) {
            visited.add(cursor.id);
            if (cursor.emailUploadGroupId) return false;
            cursor = byId.get(cursor.parentId);
          }
          return true;
        });
        setFolders(next);
        setFolderId(String(next.find((folder) => folder.parentId == null && folder.provider === provider)?.id || next[0]?.id || ""));
      } catch (err) {
        if (active) setError(await precedentError(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [saves, chosen, matter.id, matter.siteId, canSave]);

  const folderLabel = (folder) => {
    const parts = [],
      visited = new Set();
    let current = folder;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      parts.unshift(
        current.parentId == null
          ? `Matter #${matter.matterNumber} (${current.provider === "ONEDRIVE" ? "OneDrive" : "Server"})`
          : current.name,
      );
      current = folders.find((item) => item.id === current.parentId);
    }
    return parts.join(" / ");
  };
  const submit = async () => {
    if (!chosen || busy || loading || !name.trim() || (saves && (!canSave || !folderId))) return;
    setBusy(true);
    setError("");
    try {
      const response = await useTeamPrecedent(matter.id, chosen.file, {
        action,
        output,
        name: name.trim(),
        folderId: saves ? Number(folderId) : null,
      });
      if (output !== "SAVE") {
        const extension = chosen.file.type;
        const fallback = extension && !name.toLowerCase().endsWith(`.${extension.toLowerCase()}`) ? `${name}.${extension}` : name;
        fileDownload(response.data, downloadName(response, fallback));
      }
      if (saves) {
        toast.success("Document saved to Matter Attachments.");
        onSaved?.();
      } else toast.success("Document download ready.");
      onClose();
    } catch (err) {
      const validation = await templateErrorDetails(err);
      if (validation) setTemplateErrors([validation]);
      else setError(await precedentError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSelectionStateChange = useCallback((nextState) => {
    setSelectionState(nextState);
  }, []);

  const duplicateNames = useMemo(() => {
    const counts = new Map();
    selectionState.selectedFiles.forEach((file) => {
      const key = (file.name || "").trim().toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key));
  }, [selectionState.selectedFiles]);

  const folderPathFor = useCallback(
    (id) => {
      const parts = [];
      const seen = new Set();
      let currentId = id;
      while (currentId != null && !seen.has(currentId)) {
        seen.add(currentId);
        const folder = selectionState.folders.find((item) => item.id === currentId);
        if (!folder) break;
        parts.unshift(folder.name);
        currentId = folder.parentId;
      }
      return parts.join(" / ");
    },
    [selectionState.folders],
  );

  const generateSelected = async (selectedFiles) => {
    if (busy || !selectedFiles?.length) return;
    setBusy(true);
    setError("");
    try {
      const response = await generateTeamPrecedentsBatch(
        matter.id,
        selectedFiles.map((file) => ({ id: file.id, version: file.version })),
      );
      downloadPreparedDocuments(response.data?.documents);
      toast.success(
        selectedFiles.length === 1
          ? "Document download ready."
          : `${selectedFiles.length} document downloads started.`,
      );
      setConfirmOpen(false);
      onClose();
    } catch (err) {
      const validation = await templateErrorDetails(err);
      if (validation) setTemplateErrors([validation]);
      else setError(await precedentError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      toggle={busy ? undefined : onClose}
      size="xl"
      className="matter-folder-modal team-precedent-picker"
      centered
      style={{ maxWidth: chosen ? 760 : 1400, width: chosen ? "90vw" : "96vw" }}
    >
      <ModalHeader toggle={busy ? undefined : onClose}>Team Precedents — Matter #{matter.matterNumber}</ModalHeader>
      <ModalBody>
        <TemplateErrorModal errors={templateErrors} onClose={() => setTemplateErrors([])} />
        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}
        {!chosen ? (
          <>
            <p className="text-muted">
              Choose a master file from the company’s shared Team Precedents. Browse its folders or search by filename.
            </p>
            <TeamPrecedentBrowser
              siteId={matter.siteId}
              selectedIds={selectedIds}
              onSelectedIdsChange={setSelectedIds}
              onSelectionStateChange={handleSelectionStateChange}
              generatingSelected={busy}
              onChoose={(file, config) => {
                setChosen({ file, config });
                setName(file.name || "");
                setOutput("DOWNLOAD");
                setError("");
                setAction(["doc", "docx"].includes(file.type?.toLowerCase()) ? "GENERATE" : "COPY");
              }}
            />
          </>
        ) : (
          <div className="row g-3">
            <div className="col-12">
              <strong>{chosen.file.name}</strong>
            </div>
            <div className="col-md-6">
              <label className="form-label" htmlFor="precedent-action">
                Action
              </label>
              <Input id="precedent-action" type="select" value={action} disabled={busy} onChange={(event) => setAction(event.target.value)}>
                <option value="GENERATE" disabled={!word}>
                  Generate for this matter
                </option>
                <option value="COPY">Copy unchanged</option>
              </Input>
              <small className="text-muted">
                {word
                  ? "Generate replaces supported template fields with matter details."
                  : "Use Copy unchanged for this file type. Generation supports DOCX and DOC templates."}
              </small>
            </div>
            <div className="col-md-6">
              <label className="form-label" htmlFor="precedent-output">
                Output
              </label>
              <Input id="precedent-output" type="select" value={output} disabled={busy} onChange={(event) => setOutput(event.target.value)}>
                <option value="DOWNLOAD">Download</option>
                <option value="SAVE" disabled={!canSave}>
                  Save to Matter Attachments
                </option>
                <option value="BOTH" disabled={!canSave}>
                  Download and save
                </option>
              </Input>
            </div>
            <div className="col-12">
              <label className="form-label" htmlFor="precedent-name">
                File name
              </label>
              <Input id="precedent-name" maxLength={200} value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />
            </div>
            {saves && (
              <div className="col-12">
                <label className="form-label" htmlFor="precedent-folder">
                  Destination folder
                </label>
                <Input
                  id="precedent-folder"
                  type="select"
                  value={folderId}
                  disabled={busy || loading}
                  onChange={(event) => setFolderId(event.target.value)}
                >
                  <option value="">{loading ? "Loading folders…" : "Choose a folder"}</option>
                  {[...folders].sort(documentComparator("NAME", { isFolder: () => true, name: folderLabel })).map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folderLabel(folder)}
                    </option>
                  ))}
                </Input>
              </div>
            )}
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        {chosen && (
          <Button
            color="primary"
            outline
            disabled={busy}
            onClick={() => {
              setChosen(null);
              setError("");
              setOutput("DOWNLOAD");
            }}
          >
            Back to library
          </Button>
        )}
        <Button color="primary" outline disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        {!chosen && (
          <Button
            color="primary"
            disabled={busy || selectionState.selectedFiles.length === 0 || selectionState.selectedFiles.length > 50}
            onClick={() => {
              setError("");
              setConfirmOpen(true);
            }}
          >
            {busy ? "Preparing…" : `Generate Documents (${selectionState.selectedFiles.length})`}
          </Button>
        )}
        {chosen && (
          <Button color="primary" disabled={busy || loading || !name.trim() || (saves && (!canSave || !folderId))} onClick={submit}>
            {busy ? "Preparing…" : "Continue"}
          </Button>
        )}
      </ModalFooter>

      <DocumentGenerationConfirmation
        isOpen={confirmOpen}
        onBack={() => setConfirmOpen(false)}
        onConfirm={() => generateSelected(selectionState.selectedFiles)}
        busy={busy}
        error={error}
        matterNumber={matter.matterNumber}
        documents={selectionState.selectedFiles.map((file) => ({
          id: file.id,
          name: file.name,
          path: duplicateNames.has((file.name || "").trim().toLowerCase()) ? folderPathFor(file.folderId) : "",
        }))}
      />
    </Modal>
  );
};
export default TeamPrecedentPicker;
