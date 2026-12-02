import React from "react";
import { Button, Modal, ModalBody, ModalFooter, ModalHeader } from "reactstrap";

const DocumentGenerationConfirmation = ({ isOpen, onBack, onConfirm, busy, error, documents, matterNumber }) => {
  const dismiss = busy ? undefined : onBack;

  return (
    // Keep confirmation above the document picker and below template validation errors.
    <Modal
      isOpen={isOpen}
      toggle={dismiss}
      centered
      scrollable
      backdrop="static"
      zIndex={10000}
      labelledBy="document-generation-confirmation-title"
    >
      <ModalHeader id="document-generation-confirmation-title" toggle={dismiss} className="bg-light p-3">
        Confirm Document Generation
      </ModalHeader>
      <ModalBody className="p-4">
        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}
        <p className="mb-3">
          {documents.length === 1
            ? `Generate and download this document for Matter #${matterNumber}?`
            : `Generate these ${documents.length} documents for Matter #${matterNumber} and download them separately?`}
        </p>
        <ol className="list-group list-group-numbered mb-0">
          {documents.map(({ id, name, path }) => (
            <li key={id} className="list-group-item text-break">
              <span className="fw-medium">{name}</span>
              {path && <div className="small text-muted">{path}</div>}
            </li>
          ))}
        </ol>
        {documents.length > 1 && <p className="small text-muted mt-3 mb-0">Allow multiple downloads if your browser prompts you.</p>}
      </ModalBody>
      <ModalFooter className="px-4">
        <Button color="light" disabled={busy} onClick={onBack}>
          Back
        </Button>
        <Button color="primary" disabled={busy || !documents.length} onClick={onConfirm}>
          {busy ? "Preparing…" : "Generate & Download"}
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default DocumentGenerationConfirmation;
