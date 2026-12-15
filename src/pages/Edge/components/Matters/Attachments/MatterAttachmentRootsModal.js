import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import { API } from "../../../apis";
import { folderLabels } from "./attachmentFolderLabels";

const errorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.response?.data?.error?.message || fallback;

const RootDetails = ({ root, label }) => (
  <span className="text-break">
    <strong>{label || root.name}</strong>{root.defaultRoot && <span className="badge bg-light text-dark ms-2">Current default</span>}
    <small className="d-block text-muted">
      #{root.id} · {root.provider === "ONEDRIVE" ? "Cloud storage" : root.provider === "SERVER" ? "Server storage" : root.provider || "Storage unknown"}
      {root.createdDate && ` · Created ${new Date(root.createdDate).toLocaleDateString("en-AU")}`}
      {" · Registered items: "}{root.registeredItemCount ?? "Unknown"}
    </small>
  </span>
);

const MatterAttachmentRootsModal = ({ isOpen, matterId, matterNumber, onClose, onChanged }) => {
  const [roots, setRoots] = useState([]);
  // Share the tree's ID-based suffix assignment in every modal section.
  const labels = useMemo(() => folderLabels(roots, matterNumber), [roots, matterNumber]);
  const [defaultRootId, setDefaultRootId] = useState("");
  const [removeIds, setRemoveIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null);
  const url = `/api/matter/${matterId}/attachment/roots`;

  useEffect(() => {
    if (!isOpen || !matterId) return undefined;
    let active = true;
    setRoots([]);
    setDefaultRootId("");
    setRemoveIds([]);
    setResults(null);
    setError("");
    setLoading(true);
    API.get(url)
      .then(({ data }) => {
        if (!active) return;
        setRoots(data);
        setDefaultRootId(String(data.find((root) => root.defaultRoot && root.eligibleForDefault)?.id ?? ""));
      })
      .catch((err) => {
        if (active) setError(errorMessage(err, "Unable to load matter roots."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isOpen, matterId, url]);

  const save = async () => {
    if (!defaultRootId || saving) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await API.post(url, { defaultRootId: Number(defaultRootId), removeRootIds: removeIds });
      setResults(data);
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err, "Unable to save root settings. Refresh before retrying."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} toggle={saving ? undefined : onClose} size="lg" centered scrollable backdrop="static" keyboard={!saving}>
      <ModalHeader toggle={saving ? undefined : onClose} className="bg-light">
        Manage roots {matterNumber ? `· Matter #${matterNumber}` : ""}
      </ModalHeader>
      <ModalBody className="p-3 p-md-4">
        {error && <Alert color="danger" role="alert" style={{ backgroundColor: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</Alert>}
        {loading && <div role="status"><Spinner size="sm" className="me-2" />Loading matter roots…</div>}
        {!loading && !error && results === null && roots.length === 0 && <p>No root folders found for this matter.</p>}
        {!loading && results === null && roots.length > 0 && (
          <>
            <fieldset disabled={saving} className="mb-3">
              <legend className="fs-6 fw-semibold">Default folder for future uploads</legend>
              {roots.map((root) => (
                <label key={root.id} className="d-flex align-items-start gap-2 py-1">
                  <Input type="radio" name="default-upload-root" disabled={!root.eligibleForDefault}
                    checked={String(root.id) === defaultRootId}
                    onChange={() => {
                      setDefaultRootId(String(root.id));
                      setRemoveIds((ids) => ids.filter((id) => id !== root.id));
                    }} />
                  <span><RootDetails root={root} label={labels.get(root.id)} />
                    {!root.eligibleForDefault && <small className="d-block" style={{ color: "#92400e" }}>Outside the current upload configuration</small>}
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset disabled={saving} className="border-top pt-3">
              <legend className="fs-6 fw-semibold">Empty roots to remove (optional)</legend>
              <p className="text-muted">Selected roots are deleted only after their registered and stored contents are confirmed empty. Registered item counts may exclude external files.</p>
              {!defaultRootId ? <p>Choose a default folder first.</p>
                : roots.length === 1 ? <p>There are no additional roots.</p>
                : roots.filter((root) => String(root.id) !== defaultRootId).map((root) => (
                  <label key={root.id} className="d-flex align-items-start gap-2 py-1">
                    <Input type="checkbox" checked={removeIds.includes(root.id)}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setRemoveIds((ids) => checked ? [...ids, root.id] : ids.filter((id) => id !== root.id));
                      }} />
                    <RootDetails root={root} label={labels.get(root.id)} />
                  </label>
                ))}
            </fieldset>
          </>
        )}
        {results !== null && (
          <>
            <Alert color="success">Default upload root saved.</Alert>
            {results.map((result) => (
              <Alert key={result.rootId} color={result.removed ? "success" : "warning"} className="mb-2"
                style={result.removed ? undefined : { backgroundColor: "#fffbeb", borderColor: "#fde68a", color: "#92400e" }}>

                <strong>{labels.get(result.rootId) || result.name} (#{result.rootId})</strong>
                <p className="mb-1">{result.removed ? "Empty root removed." : "Root retained."}</p>
                {result.issues.length > 0 && <ul className="mb-0">{result.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
              </Alert>
            ))}
          </>
        )}
      </ModalBody>
      <ModalFooter>
        <Button color="light" disabled={saving} onClick={onClose}>{results === null ? "Cancel" : "Close"}</Button>
        {results === null && (
          <Button color="primary" disabled={loading || saving || !defaultRootId} onClick={save}>
            {saving ? <><Spinner size="sm" className="me-2" />Saving…</> : "Save"}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
};

export default MatterAttachmentRootsModal;
