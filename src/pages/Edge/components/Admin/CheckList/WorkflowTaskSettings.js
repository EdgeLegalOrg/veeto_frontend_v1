import React, { useEffect, useRef, useState } from "react";
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownToggle, Input, Modal, ModalBody, ModalFooter, ModalHeader } from "reactstrap";
import { API } from "../../../apis";
import { listWorkflowDocuments } from "../../../../AdminPortal/adminPortalApi";
import "../../../stylesheets/CheckListTab.css";
import FileDirectoryModal from "../../FileDirectory";
import WorkflowSortableList, { WorkflowDragHandle, reorderWorkflowItems } from "./WorkflowSortableList";

export const MATTER_DATE_OPTIONS = [
  ["INSTRUCTION_DATE", "Instruction Date"],
  ["EXCHANGE_DATE", "Exchange Date"],
  ["COOLING_OFF_DATE", "Cooling Off Date"],
  ["SETTLEMENT_DATE", "Settlement Date"],
  ["ADJUSTMENT_DATE", "Adjustment Date"],
];
const DELIVERY = [
  ["IN_SYSTEM", "In System"],
  ["EMAIL", "Email"],
  ["BOTH", "Both"],
];
const RECIPIENTS = [
  ["FEE_EARNER", "Fee Earner"],
  ["RESPONSIBLE_PERSON", "Responsible Person"],
  ["ACTING_PERSON", "Acting Person"],
  ["ASSISTING_PERSON", "Assisting Person"],
  ["CUSTOM", "Custom Email"],
];
const empty = {
  matterDateField: "",
  dayOffset: 0,
  reminderEnabled: false,
  reminderDaysPrior: 0,
  reminderDelivery: "IN_SYSTEM",
  reminderRecipients: [],
  reminderCustomEmail: "",
};

const initialRecipients = (configuration) => {
  if (Array.isArray(configuration?.reminderRecipients) && configuration.reminderRecipients.length) {
    return configuration.reminderRecipients;
  }
  return configuration?.reminderRecipient ? [configuration.reminderRecipient] : [];
};

const parseCustomEmails = (raw) =>
  (raw || "")
    .split(/[,;\s]+/)
    .map((email) => email.trim())
    .filter(Boolean);

const normalizeDayInput = (value, allowNegative = false) => {
  const pattern = allowNegative ? /^-?\d{0,5}$/ : /^\d{0,5}$/;
  if (!pattern.test(value)) return null;
  return value.replace(/^(-?)0+(?=\d)/, "$1");
};

/** Custom Reactstrap dropdown matching the workflow/header select style. */
export const SelectDropdown = ({
  id,
  ariaLabel,
  value,
  options,
  placeholder = "Select...",
  size,
  disabled = false,
  container,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef(null);
  const selectedOption = options.find((opt) => String(opt.value) === String(value));
  const menuWidth =
    container && toggleRef.current ? `${toggleRef.current.getBoundingClientRect().width}px` : "100%";

  return (
    <Dropdown isOpen={open} toggle={() => !disabled && setOpen((prev) => !prev)} className="w-100">
      <DropdownToggle
        innerRef={toggleRef}
        id={id}
        tag="button"
        type="button"
        aria-label={ariaLabel}
        disabled={disabled}
        className={`btn ${size === "sm" ? "btn-sm" : ""} border w-100 d-flex align-items-center justify-content-between gap-2 text-body`}
        style={{ backgroundColor: "var(--vz-secondary-bg, #fff)" }}
      >
        <span className={`text-truncate ${!selectedOption ? "text-muted" : ""}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <i className="ri-arrow-down-s-line fs-14 flex-shrink-0 text-muted" aria-hidden="true" />
      </DropdownToggle>
      <DropdownMenu
        container={container}
        strategy={container ? "fixed" : undefined}
        className="shadow-sm border"
        style={{
          width: menuWidth,
          minWidth: menuWidth,
          maxHeight: "240px",
          overflowY: "auto",
          overflowX: "auto",
          zIndex: container ? 1060 : undefined,
        }}
      >
        {options.length === 0 ? (
          <DropdownItem disabled className="text-muted fs-13">
            No options available
          </DropdownItem>
        ) : (
          options.map((opt) => {
            const active = String(opt.value) === String(value);
            return (
              <DropdownItem
                key={String(opt.value)}
                active={active}
                onClick={() => onChange(opt.value)}
                className="d-flex align-items-center justify-content-between gap-2 fs-13"
                style={{ minWidth: "100%", width: "max-content" }}
              >
                <span>{opt.label}</span>
                {active && <i className="ri-check-line fs-15 flex-shrink-0" aria-hidden="true" />}
              </DropdownItem>
            );
          })
        )}
      </DropdownMenu>
    </Dropdown>
  );
};

export const createTaskSettingsDraft = (task) => ({
  config: {
    ...empty,
    ...task?.configuration,
    reminderEnabled: !!task?.configuration?.reminderEnabled,
    reminderDaysPrior: task?.configuration?.reminderDaysPrior ?? 0,
    reminderDelivery: task?.configuration?.reminderDelivery || "IN_SYSTEM",
    reminderRecipients: initialRecipients(task?.configuration),
    reminderCustomEmail: task?.configuration?.reminderCustomEmail || "",
  },
  direction: (task?.configuration?.dayOffset || 0) > 0 ? "AFTER" : "BEFORE",
  days: String(Math.abs(task?.configuration?.dayOffset || 0)),
  links: task?.documentLinks || [],
});

/**
 * Validates raw schedule, reminder, and document-link inputs together before
 * applying them to a checklist draft or submitting the checklist.
 */
export const validateTaskSettingsDraft = (draft) => {
  const config = draft?.config || empty;
  const days = draft?.days ?? "0";
  const direction = draft?.direction || "BEFORE";
  const links = draft?.links || [];
  const recipients = config.reminderRecipients || [];
  const hasCustom = recipients.includes("CUSTOM");
  const customEmails = parseCustomEmails(config.reminderCustomEmail);

  if (config.matterDateField && (!/^\d+$/.test(String(days)) || Number(days) > 36500)) {
    return { error: "Enter a whole-number offset between 0 and 36,500." };
  }
  if (
    config.reminderEnabled &&
    (!/^-?\d+$/.test(String(config.reminderDaysPrior)) || Math.abs(Number(config.reminderDaysPrior)) > 36500 || !recipients.length)
  ) {
    return { error: "Choose at least one recipient and a valid whole-number reminder offset." };
  }
  if (
    config.reminderEnabled &&
    hasCustom &&
    (config.reminderDelivery === "IN_SYSTEM" ||
      !customEmails.length ||
      customEmails.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
  ) {
    return { error: "Custom Email requires Email or Both delivery and valid email address(es)." };
  }
  if (links.some((link) => !["PRECEDENT", "FORM"].includes(link.kind))) {
    return { error: "Remove legacy links and choose documents from Precedents and Forms before saving." };
  }

  return {
    error: null,
    configuration: {
      ...config,
      matterDateField: config.matterDateField || null,
      dayOffset: config.matterDateField ? Number(days) * (direction === "BEFORE" ? -1 : 1) : null,
      reminderDaysPrior: config.reminderEnabled ? Number(config.reminderDaysPrior) : null,
      reminderRecipients: recipients.length ? recipients : null,
      reminderRecipient: recipients[0] || null,
      reminderCustomEmail: hasCustom ? customEmails.join(", ") : null,
    },
    documentLinks: links,
  };
};

/**
 * Loads Precedents and Forms once per editor session; on failure, existing
 * task document selections are retained read-only.
 */
export const useWorkflowDocumentsLibrary = (companyId) => {
  const [files, setFiles] = useState([]);
  const [libraryError, setLibraryError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLibraryError("");
    (async () => {
      try {
        const documents = companyId ? await listWorkflowDocuments(companyId) : (await API.get("/api/checklist/workflow-documents")).data;
        if (active) setFiles(documents || []);
      } catch {
        if (active) setLibraryError("Precedents and Forms could not be loaded. Existing selections are retained.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [companyId]);

  return { files, libraryError, loading };
};

/**
 * Reusable task schedule, reminder and document-linking fields.
 * Used both inside the WorkflowTaskSettings modal and embedded in EditCheckList.
 */
export const WorkflowTaskSettingsForm = ({
  draft,
  onDraftChange,
  files = [],
  loading = false,
  libraryError = "",
  error = "",
  disabled = false,
  onDocumentWindowChange,
}) => {
  const [documentWindow, setDocumentWindow] = useState(null);
  const { config, direction, days, links } = draft;

  useEffect(() => {
    onDocumentWindowChange?.(!!documentWindow);
  }, [documentWindow, onDocumentWindowChange]);

  const updateDraft = (updater) => {
    if (disabled) return;
    onDraftChange(typeof updater === "function" ? updater(draft) : updater);
  };

  // Array order is the generation order. Reordering stays local until Apply/Update,
  // then becomes part of the parent checklist draft until that checklist is saved.
  const moveLink = (from, to) => updateDraft((prev) => ({ ...prev, links: reorderWorkflowItems(prev.links, from, to) }));

  const change = (field, value) => {
    updateDraft((prev) => {
      const nextConfig = { ...prev.config, [field]: value };
      if (field === "reminderDelivery" && value === "IN_SYSTEM") {
        nextConfig.reminderRecipients = (prev.config.reminderRecipients || []).filter((item) => item !== "CUSTOM");
      }
      return { ...prev, config: nextConfig };
    });
  };

  const toggleRecipient = (recipient) => {
    updateDraft((prev) => {
      const current = prev.config.reminderRecipients || [];
      const exists = current.includes(recipient);
      const nextRecipients = exists ? current.filter((item) => item !== recipient) : [...current, recipient];
      return { ...prev, config: { ...prev.config, reminderRecipients: nextRecipients } };
    });
  };

  return (
    <>
      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      <div className="row g-3">
        <div className="col-12">
          <label className="form-label" htmlFor="workflow-task-due-basis">Due date based on</label>
          <SelectDropdown
            id="workflow-task-due-basis"
            value={config.matterDateField || ""}
            disabled={disabled}
            options={[
              { value: "", label: "Manual due date" },
              ...MATTER_DATE_OPTIONS.map(([value, label]) => ({ value, label })),
            ]}
            onChange={(val) => change("matterDateField", val)}
          />
        </div>
        {config.matterDateField && (
          <>
            <div className="col-md-6">
              <label className="form-label">Calendar days</label>
              <Input
                type="text"
                inputMode="numeric"
                value={days}
                disabled={disabled}
                onChange={(e) => {
                  const normalized = normalizeDayInput(e.target.value, false);
                  if (normalized !== null) {
                    updateDraft((prev) => ({ ...prev, days: normalized }));
                  }
                }}
              />
            </div>
            <div className="col-md-6">
              <label className="form-label" htmlFor="workflow-task-direction">Relative to Matter date</label>
              <SelectDropdown
                id="workflow-task-direction"
                value={direction}
                disabled={disabled}
                options={[
                  { value: "BEFORE", label: "Before" },
                  { value: "AFTER", label: "After" },
                ]}
                onChange={(val) => updateDraft((prev) => ({ ...prev, direction: val }))}
              />
            </div>
            <div className="col-12 small text-muted">
              Unfinished tasks follow changes to this Matter date. A missing date shows “Awaiting matter date”.
            </div>
          </>
        )}
        <div className="col-12">
          <label className="form-check-label d-flex gap-2">
            <Input
              type="checkbox"
              checked={!!config.reminderEnabled}
              disabled={disabled}
              onChange={(e) => change("reminderEnabled", e.target.checked)}
            />
            Enable task reminder
          </label>
        </div>
        {config.reminderEnabled && (
          <>
            <div className="col-md-6">
              <label className="form-label">Reminder days prior to task due date</label>
              <Input
                type="text"
                inputMode="numeric"
                value={config.reminderDaysPrior ?? ""}
                disabled={disabled}
                onChange={(e) => {
                  const normalized = normalizeDayInput(e.target.value, true);
                  if (normalized !== null) change("reminderDaysPrior", normalized);
                }}
              />
              <small className="text-muted">Zero: on the due date. Positive: before. Negative: after.</small>
            </div>
            <div className="col-md-6">
              <label className="form-label" htmlFor="workflow-task-delivery">Issue alert</label>
              <SelectDropdown
                id="workflow-task-delivery"
                value={config.reminderDelivery}
                disabled={disabled}
                options={DELIVERY.map(([value, label]) => ({ value, label }))}
                onChange={(val) => change("reminderDelivery", val)}
              />
            </div>
            <div className="col-12">
              <label className="form-label d-block">Send to</label>
              <div className="d-flex flex-wrap gap-3">
                {RECIPIENTS.map(([value, label]) => {
                  const recipientDisabled = disabled || (value === "CUSTOM" && config.reminderDelivery === "IN_SYSTEM");
                  return (
                    <label
                      key={value}
                      className={`form-check-label d-flex align-items-center gap-2 ${recipientDisabled ? "text-muted" : ""}`}
                    >
                      <Input
                        type="checkbox"
                        disabled={recipientDisabled}
                        checked={(config.reminderRecipients || []).includes(value)}
                        onChange={() => toggleRecipient(value)}
                      />
                      <span>{label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            {(config.reminderRecipients || []).includes("CUSTOM") && (
              <div className="col-12">
                <label className="form-label">Custom email(s)</label>
                <Input
                  type="text"
                  maxLength={1000}
                  placeholder="name@example.com, other@example.com"
                  value={config.reminderCustomEmail || ""}
                  disabled={disabled}
                  onChange={(e) => change("reminderCustomEmail", e.target.value)}
                />
                <small className="text-muted">
                  Separate multiple email addresses with commas. In-system alerts go only to the selected Matter staff roles; custom
                  addresses receive email only.
                </small>
              </div>
            )}
            <div className="col-12 small text-muted">
              One reminder per due date. A revised due date can issue one new reminder. Completed and Not Applicable tasks are excluded.
            </div>
          </>
        )}
        <div className="col-12">
          <h6>Precedents and Forms</h6>
          <p className="small text-muted">
            Drag the handles to arrange documents in the required order. The solicitor selects which documents to generate and downloads
            them as separate, numbered files in this order. Each DOCX is generated independently; other formats remain unchanged. Nothing is
            saved to Matter Attachments automatically.
          </p>
          {libraryError && (
            <div className="alert alert-warning" role="alert">
              {libraryError}
            </div>
          )}
          {links.length === 0 ? (
            <div className="d-flex align-items-center gap-2 border rounded bg-light px-3 py-2 mb-3 fs-13 text-body" role="status">
              <i className="ri-file-list-3-line text-primary fs-16" aria-hidden="true" />
              <span className="fw-medium">No documents selected.</span>
            </div>
          ) : (
            <WorkflowSortableList as="ol" className="ps-3" disabled={disabled} onMove={moveLink}>
            {links.map((link, index) => {
              const file = files.find((item) => item.id === link.documentId && item.kind === link.kind);
              const legacy = !["PRECEDENT", "FORM"].includes(link.kind);
              return (
                <li key={`${link.kind}-${link.documentId}`} className="workflow-sortable-row mb-2">
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <WorkflowDragHandle
                      index={index}
                      count={links.length}
                      label={file?.name || "document"}
                      disabled={disabled}
                      onMove={moveLink}
                    />
                    <span className="flex-grow-1">
                      {file?.name ||
                        (legacy
                          ? "Legacy document — reselect from Precedents/Forms"
                          : loading
                            ? "Loading document…"
                            : `Unavailable document #${link.documentId}`)}
                      <small className="d-block text-muted">
                        {link.kind === "FORM" ? "Form" : link.kind === "PRECEDENT" ? "Precedent" : link.kind}
                        {file?.type ? ` · ${file.type.toUpperCase()}` : ""}
                      </small>
                    </span>
                    <Button
                      size="sm"
                      color="danger"
                      outline
                      disabled={disabled}
                      onClick={() => updateDraft((prev) => ({ ...prev, links: prev.links.filter((_, i) => i !== index) }))}
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              );
            })}
          </WorkflowSortableList>
          )}
          <div className="workflow-document-picker-actions">
            <Button
              size="sm"
              color="primary"
              disabled={disabled || loading || !!libraryError}
              onClick={() => setDocumentWindow({ name: "Select Precedents", type: "NORMAL" })}
            >
              {loading ? "Loading documents…" : "Select Precedents"}
            </Button>
            <Button
              size="sm"
              color="primary"
              disabled={disabled || loading || !!libraryError}
              onClick={() => setDocumentWindow({ name: "Select Forms", type: "FORM" })}
            >
              Select Forms
            </Button>
          </div>
          {documentWindow && (
            <FileDirectoryModal
              isOpen
              selectionMode
              modal={documentWindow}
              setModal={setDocumentWindow}
              selectionFiles={files}
              initialSelectedDocuments={links.filter((link) => ["PRECEDENT", "FORM"].includes(link.kind))}
              maxSelections={50 - links.filter((link) => !["PRECEDENT", "FORM"].includes(link.kind)).length}
              onClose={() => setDocumentWindow(null)}
              onSelectDocuments={(selected) => {
                updateDraft((prev) => ({
                  ...prev,
                  links: [...prev.links.filter((link) => !["PRECEDENT", "FORM"].includes(link.kind)), ...selected],
                }));
                setDocumentWindow(null);
              }}
            />
          )}
        </div>
      </div>
    </>
  );
};

/** Task-specific settings stay in the checklist draft until the checklist itself is saved. */
const WorkflowTaskSettings = ({ task, companyId, onSave, onClose }) => {
  const [draft, setDraft] = useState(() => createTaskSettingsDraft(task));
  const [error, setError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const { files, libraryError, loading } = useWorkflowDocumentsLibrary(companyId);

  const save = () => {
    const result = validateTaskSettingsDraft(draft);
    if (result.error) {
      setError(result.error);
      return;
    }
    onSave({ configuration: result.configuration, documentLinks: result.documentLinks });
  };

  return (
    <Modal
      isOpen
      toggle={pickerOpen ? undefined : onClose}
      keyboard={!pickerOpen}
      size="lg"
      centered
      scrollable
      className="workflow-settings-modal"
    >
      <ModalHeader toggle={onClose}>Task settings — {task.taskTitle || "Task"}</ModalHeader>
      <ModalBody>
        <WorkflowTaskSettingsForm
          draft={draft}
          onDraftChange={(next) => {
            setError("");
            setDraft(next);
          }}
          files={files}
          loading={loading}
          libraryError={libraryError}
          error={error}
          onDocumentWindowChange={setPickerOpen}
        />
      </ModalBody>
      <ModalFooter>
        <Button outline color="primary" onClick={onClose}>
          Cancel
        </Button>
        <Button color="primary" onClick={save}>
          Apply to checklist draft
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default WorkflowTaskSettings;
