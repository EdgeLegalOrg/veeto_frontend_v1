import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownToggle,
  Modal,
  ModalBody,
  ModalHeader,
  Progress,
  Spinner,
  UncontrolledDropdown,
} from "reactstrap";
import WorkflowDocumentsModal from "./WorkflowDocumentsModal";
import TaskCommentsSection from "./TaskCommentsSection";
import TaskLinkedDocumentsSection from "./TaskLinkedDocumentsSection";
import TemplateErrorModal from "../../TemplateErrors/TemplateErrorModal";
import { templateErrorDetails } from "../../TemplateErrors/templateErrors";
import { toast } from "react-toastify";
import { API_BASE_URL } from "pages/Edge/apis";
import { checkHasPermission, formatDateFunc } from "pages/Edge/utils/utilFunc";
import { downloadPreparedDocuments } from "pages/Edge/utils/batchDocumentDownload";
import { canGenerate, documentError, documentKey, requestTaskDocumentBatch, taskDocumentsEndpoint } from "./taskDocuments";
import { ACTION_ICON, ACTION_LABEL, actionsFor, progressColour, statusMeta, statusOf, STATUS, toDateInputValue } from "./taskStatus";

const DUE_BADGE = {
  OVERDUE: { label: "Overdue", className: "bg-danger-subtle text-danger" },
  DUE_TODAY: { label: "Due today", className: "bg-warning-subtle text-warning" },
  UPCOMING: { label: "Upcoming", className: "bg-info-subtle text-info" },
  AWAITING_MATTER_DATE: { label: "Awaiting matter date", className: "bg-light text-muted" },
};

const formatDisplayDate = (task) => {
  if (task?.dueDateValue) {
    return task.dueDateValue.split("-").reverse().join("-");
  }
  return formatDateFunc(task?.dueDate) || "";
};

const formatMatterDateLabel = (field) => (field ? field.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) : "");

const formatOffsetLabel = (dayOffset) => {
  if (dayOffset == null) return "";
  if (dayOffset === 0) return "On matter date";
  const abs = Math.abs(dayOffset);
  const unit = abs === 1 ? "day" : "days";
  return dayOffset > 0 ? `${abs} ${unit} after` : `${abs} ${unit} before`;
};

const matchesDueFilter = (task, dueFilter) => {
  if (dueFilter === "ALL") return true;
  if (dueFilter === "COMPLETE") {
    return ["COMPLETE", "NOT_APPLICABLE"].includes(task.dueState);
  }
  return task.dueState === dueFilter;
};

const pickNextOutstandingTask = (tasks) => {
  const outstanding = tasks.filter((task) => ![STATUS.COMPLETE, STATUS.NOT_APPLICABLE].includes(statusOf(task)));
  if (!outstanding.length) return null;

  let earliest = null;
  let earliestTime = Infinity;

  for (const task of outstanding) {
    const raw = task.dueDateValue || toDateInputValue(task.dueDate);
    if (!raw) continue;
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed) && parsed < earliestTime) {
      earliestTime = parsed;
      earliest = task;
    }
  }

  return earliest || outstanding[0];
};

/**
 * Task group detail modal: compact group summary on top, independently
 * scrolling task sidebar on the left, and selected-task detail panel (with
 * linked documents and task-specific comments) on the right.
 */
const TaskGroupModal = (props) => {
  const { group, tasks = [], trackerId, isOpen, close, isArchived, onStatusAction, onDueDateChange, matter, onChanged } = props;

  const [documentsTask, setDocumentsTask] = useState(null);
  const [loadedDocs, setLoadedDocs] = useState(null);
  const [selectedDocumentKeys, setSelectedDocumentKeys] = useState(() => new Set());
  const [generatingDocuments, setGeneratingDocuments] = useState(false);
  const [documentTemplateErrors, setDocumentTemplateErrors] = useState([]);
  const documentGeneration = useRef(null);
  const handleDocumentsLoaded = useCallback((data) => {
    setLoadedDocs(data);
    if (!data) setSelectedDocumentKeys(new Set());
  }, []);
  const [dueFilter, setDueFilter] = useState("ALL");
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const itemRefs = useRef({});
  const [draftsByTaskId, setDraftsByTaskId] = useState({});
  const [savingByTaskId, setSavingByTaskId] = useState({});
  const [commentRevisions, setCommentRevisions] = useState({});
  const draftSession = useRef(0);
  const pendingFocus = useRef(null);
  const canWrite = !isArchived && checkHasPermission("UpdateMatter");
  const taskNumbers = useMemo(() => new Map(tasks.map((task, index) => [task.id, index + 1])), [tasks]);

  // Drafts belong to the open group, not the filtered detail panel.
  useEffect(() => {
    draftSession.current += 1;
    setDraftsByTaskId({});
    setSavingByTaskId({});
    setCommentRevisions({});
  }, [isOpen, group?.id, trackerId]);

  const groupId = group?.id ?? null;

  useEffect(() => {
    if (isOpen) {
      setDueFilter("ALL");
      setDocumentsTask(null);
      setSelectedTaskId(tasks[0]?.id ?? null);
    }
  }, [isOpen, groupId]);

  const filteredTasks = useMemo(() => tasks.filter((task) => matchesDueFilter(task, dueFilter)), [tasks, dueFilter]);

  useEffect(() => {
    if (!isOpen) return;
    if (!filteredTasks.length) {
      if (selectedTaskId !== null) setSelectedTaskId(null);
      return;
    }
    const stillVisible = filteredTasks.some((t) => t.id === selectedTaskId);
    if (!stillVisible) {
      setSelectedTaskId(filteredTasks[0].id);
    }
  }, [isOpen, filteredTasks, selectedTaskId]);

  useEffect(() => {
    if (isOpen && pendingFocus.current === selectedTaskId) {
      const item = itemRefs.current[selectedTaskId];
      if (item) {
        item.focus();
        item.scrollIntoView({ block: "nearest" });
        pendingFocus.current = null;
      }
    }
  }, [isOpen, selectedTaskId, filteredTasks]);

  const selectedTask = useMemo(() => filteredTasks.find((t) => t.id === selectedTaskId) || null, [filteredTasks, selectedTaskId]);
  const currentTaskDocs = loadedDocs?.taskId === selectedTask?.id ? loadedDocs : null;
  const documentsToGenerate = currentTaskDocs?.documents.filter(
    (document) => canGenerate(document) && selectedDocumentKeys.has(documentKey(document)),
  ) || [];

  // Discard late responses when the task or matter changes, or the detail dialog closes.
  useEffect(() => {
    setGeneratingDocuments(false);
    setDocumentTemplateErrors([]);
    return () => {
      documentGeneration.current?.abort();
      documentGeneration.current = null;
    };
  }, [isOpen, matter?.id, selectedTask?.id]);

  const generateSelectedDocuments = async () => {
    if (documentGeneration.current || !matter?.id || !currentTaskDocs?.checksum || !documentsToGenerate.length) return;
    const controller = new AbortController();
    documentGeneration.current = controller;
    setGeneratingDocuments(true);
    setDocumentTemplateErrors([]);
    try {
      const endpoint = taskDocumentsEndpoint(matter.id, selectedTask.id);
      const outputs = await requestTaskDocumentBatch(endpoint, currentTaskDocs.checksum, documentsToGenerate, controller.signal);
      if (controller.signal.aborted) return;
      downloadPreparedDocuments(outputs);
      toast.success("Document downloads started. Review them before uploading through the Veeto plugin.");
    } catch (error) {
      const validation = await templateErrorDetails(error);
      if (controller.signal.aborted) return;
      if (validation) {
        setDocumentTemplateErrors([validation]);
      } else {
        const message = await documentError(error);
        if (!controller.signal.aborted) toast.error(message);
      }
    } finally {
      if (documentGeneration.current === controller) {
        documentGeneration.current = null;
        setGeneratingDocuments(false);
      }
    }
  };

  // Sync documentsTask with refreshed task data if open.
  const activeDocumentsTask = useMemo(() => {
    if (!documentsTask) return null;
    return tasks.find((t) => t.id === documentsTask.id) || documentsTask;
  }, [documentsTask, tasks]);

  const summaryStats = useMemo(() => {
    const overdueCount = tasks.filter((t) => t.dueState === "OVERDUE").length;
    const dueTodayCount = tasks.filter((t) => t.dueState === "DUE_TODAY").length;
    const nextTask = pickNextOutstandingTask(tasks);
    return { overdueCount, dueTodayCount, nextTask };
  }, [tasks]);

  if (!group) {
    return null;
  }

  const handleSidebarKeyDown = (event, index) => {
    if (!filteredTasks.length) return;
    let nextIndex = null;
    if (event.key === "ArrowDown") {
      nextIndex = Math.min(index + 1, filteredTasks.length - 1);
    } else if (event.key === "ArrowUp") {
      nextIndex = Math.max(index - 1, 0);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = filteredTasks.length - 1;
    }
    if (nextIndex === null || nextIndex === index) return;
    event.preventDefault();
    const target = filteredTasks[nextIndex];
    if (target) {
      setSelectedTaskId(target.id);
      itemRefs.current[target.id]?.focus();
    }
  };

  const renderDueIndicator = (task) => {
    const badge = DUE_BADGE[task.dueState];
    const dateText = formatDisplayDate(task);

    if (task.dueState === "AWAITING_MATTER_DATE") {
      return <span className="badge bg-light text-muted">Awaiting matter date</span>;
    }
    if (badge) {
      return (
        <span className={`badge ${badge.className}`}>
          {badge.label}
          {dateText ? ` · ${dateText}` : ""}
        </span>
      );
    }
    if (dateText) {
      return <span className="text-muted fs-12">{dateText}</span>;
    }
    return <span className="text-muted fs-12">No due date</span>;
  };

  const renderNextTaskSummary = () => {
    const { nextTask } = summaryStats;
    if (!nextTask) {
      return <span className="text-muted">All tasks completed</span>;
    }
    const nextDate = nextTask.dueState === "AWAITING_MATTER_DATE" ? "Awaiting matter date" : formatDisplayDate(nextTask) || "No due date";
    return (
      <button type="button" className="btn btn-link p-0 text-start d-inline-flex align-items-center flex-wrap gap-1" onClick={() => {
        pendingFocus.current = nextTask.id;
        setDueFilter("ALL");
        setSelectedTaskId(nextTask.id);
      }}>
        <span className="fw-semibold text-truncate workflow-next-task-title">{nextTask.taskTitle}</span>
        <span className="text-muted fs-12">({nextDate})</span>
      </button>
    );
  };

  const renderDetailPanel = () => {
    if (!selectedTask) {
      return (
        <div className="workflow-task-detail-empty text-center text-muted py-5">
          <i className="ri-task-line fs-24 d-block mb-2" aria-hidden="true" />
          {tasks.length === 0 ? "No tasks in this group." : "No tasks match this filter."}
        </div>
      );
    }

    const meta = statusMeta(selectedTask);
    const hasConfiguredDate = !!selectedTask.configuration?.matterDateField;
    const isCompletedOrNA = ["COMPLETE", "NOT_APPLICABLE"].includes(selectedTask.dueState);
    const dueBadge =
      selectedTask.dueState && !["NO_DUE_DATE", "AWAITING_MATTER_DATE", "COMPLETE", "NOT_APPLICABLE"].includes(selectedTask.dueState)
        ? DUE_BADGE[selectedTask.dueState]
        : null;
    const offsetLabel = formatOffsetLabel(selectedTask.configuration?.dayOffset);
    const sourceFields = { INSTRUCTION_DATE: "instructionDate", EXCHANGE_DATE: "exchangeDate", COOLING_OFF_DATE: "coolingOffDate", SETTLEMENT_DATE: "settlementDate", ADJUSTMENT_DATE: "adjustmentDate" };
    const sourceDate = matter?.[sourceFields[selectedTask.configuration?.matterDateField]];
    const session = draftSession.current;
    const sourceFieldLabel = formatMatterDateLabel(selectedTask.configuration?.matterDateField);

    return (
      <div className="workflow-task-detail-content">
        <div className="d-flex flex-wrap align-items-start justify-content-between gap-2 pb-3 border-bottom">
          <div className="flex-grow-1 min-w-0">
            <div className="d-flex align-items-center flex-wrap gap-2 mb-1">
              <h5 className="mb-0 fs-16">{selectedTask.taskTitle}</h5>
              <span className={`badge ${selectedTask.mandatory ? "bg-primary-subtle text-primary" : "bg-light text-muted"}`}>
                {selectedTask.mandatory ? "Required" : "Optional"}
              </span>
              <span className={`badge ${meta.badge}`}>{meta.label}</span>
              {dueBadge && <span className={`badge ${dueBadge.className}`}>{dueBadge.label}</span>}
            </div>
            <p className="text-muted mb-0 fs-13">{selectedTask.taskDescription || "No description provided."}</p>
          </div>

          <UncontrolledDropdown className="flex-shrink-0">
            <DropdownToggle tag="button" type="button" className="btn btn-primary btn-sm" disabled={!canWrite}>
              Update Status <i className="ri-arrow-down-s-line align-middle ms-1" />
            </DropdownToggle>
            <DropdownMenu className="dropdown-menu-end">
              {actionsFor(selectedTask).map((status) => (
                <DropdownItem key={`${selectedTask.id}-${status}`} onClick={() => onStatusAction(selectedTask, status)}>
                  <i className={`${ACTION_ICON[status]} align-bottom me-2 text-muted`} />
                  {ACTION_LABEL[status]}
                </DropdownItem>
              ))}
            </DropdownMenu>
          </UncontrolledDropdown>
        </div>

        <div className="row g-3 py-3 border-bottom">
          <div className={hasConfiguredDate ? "col-12" : "col-sm-6"}>
            <div className="text-muted fs-12 text-uppercase mb-1">Due Date</div>
            {hasConfiguredDate ? (
              <div>
                <div className="fw-medium fs-13">
                  {selectedTask.dueState === "AWAITING_MATTER_DATE" ? "Awaiting matter date" : formatDisplayDate(selectedTask) || "—"}
                </div>
                {/* Display the server-provided due date; this breakdown never recalculates scheduling in the browser. */}
                <div className="workflow-schedule-chain fs-12 mt-2" aria-label="Task scheduling breakdown">
                  <span className="workflow-schedule-step bg-light">
                    {sourceFieldLabel}: <strong>{sourceDate ? formatDateFunc(sourceDate) : "Not set"}</strong>
                  </span>
                  <span className="workflow-schedule-sep" aria-hidden="true">
                    <i className="ri-arrow-right-s-line" />
                  </span>
                  <span className="workflow-schedule-step bg-light">
                    {offsetLabel || "Offset not configured"}
                  </span>
                  <span className="workflow-schedule-sep" aria-hidden="true">
                    <i className="ri-arrow-right-s-line" />
                  </span>
                  <span className="workflow-schedule-step bg-primary-subtle text-primary">
                    {isCompletedOrNA ? "Recorded due" : "Due"}: <strong>{formatDisplayDate(selectedTask) || "Awaiting matter date"}</strong>
                  </span>
                </div>
                {isCompletedOrNA && <div className="small text-muted mt-1">Recorded due date retained; the source date above is the current Matter value.</div>}
              </div>
            ) : (
              <input
                type="date"
                className="form-control form-control-sm workflow-due-date"
                value={selectedTask.dueDateValue ?? toDateInputValue(selectedTask.dueDate)}
                disabled={!canWrite}
                onChange={(e) => onDueDateChange(selectedTask, e.target.value)}
              />
            )}
          </div>

          <div className={hasConfiguredDate ? "col-12" : "col-sm-6"}>
            <div className="text-muted fs-12 text-uppercase mb-1">Linked Documents</div>
            <TaskLinkedDocumentsSection
              key={`${matter?.id}-${selectedTask.id}`}
              matterId={matter?.id}
              taskId={selectedTask.id}
              links={selectedTask.documentLinks}
              isOpen={isOpen}
              onLoaded={handleDocumentsLoaded}
              selected={selectedDocumentKeys}
              setSelected={setSelectedDocumentKeys}
              generating={generatingDocuments}
            />
            <div className="d-flex flex-wrap gap-2">
              <Button
                size="sm"
                color="primary"
                outline
                disabled={generatingDocuments}
                onClick={() => {
                  if (!(selectedTask.documentLinks?.length > 0)) {
                    toast.info("No documents are linked to this task.");
                    return;
                  }
                  setDocumentsTask(selectedTask);
                }}
              >
                <i className="ri-attachment-line me-1" />
                Documents ({selectedTask.documentLinks?.length || 0})
              </Button>
              <Button
                size="sm"
                color="primary"
                disabled={generatingDocuments || !currentTaskDocs?.checksum || !documentsToGenerate.length}
                onClick={generateSelectedDocuments}
              >
                {generatingDocuments ? <><Spinner size="sm" className="me-1" />Generating…</> : "Generate & Download"}
              </Button>
            </div>
          </div>

          <div className="col-sm-6 col-md-3">
            <div className="text-muted fs-12 text-uppercase mb-1">Started</div>
            <div className="fs-13 fw-medium">{formatDateFunc(selectedTask.startDate) || "-"}</div>
          </div>

          <div className="col-sm-6 col-md-3">
            <div className="text-muted fs-12 text-uppercase mb-1">Started By</div>
            <div className="fs-13 fw-medium">{selectedTask.startedByName || "-"}</div>
          </div>

          <div className="col-sm-6 col-md-3">
            <div className="text-muted fs-12 text-uppercase mb-1">Completed</div>
            <div className="fs-13 fw-medium">{formatDateFunc(selectedTask.completionDate) || "-"}</div>
          </div>

          <div className="col-sm-6 col-md-3">
            <div className="text-muted fs-12 text-uppercase mb-1">Completed By</div>
            <div className="fs-13 fw-medium">{selectedTask.completedByName || "-"}</div>
          </div>
        </div>

        <div className="pt-3">
          <TaskCommentsSection key={`${trackerId}-${selectedTask.id}-${commentRevisions[selectedTask.id] || 0}`} trackerId={trackerId} taskId={selectedTask.id} isOpen={isOpen} canWrite={canWrite}
            draft={draftsByTaskId[selectedTask.id] || ""}
            saving={!!savingByTaskId[selectedTask.id]}
            onSavingChange={(taskId, value) => {
              if (session === draftSession.current) setSavingByTaskId((previous) => ({ ...previous, [taskId]: value }));
            }}
            onDraftChange={(taskId, value) => setDraftsByTaskId((previous) => ({ ...previous, [taskId]: value }))}
            onSaved={(taskId, submittedDraft, refresh) => {
              if (session !== draftSession.current) return;
              // A save may finish after the user left and returned to this task.
              if (refresh) setCommentRevisions((previous) => ({ ...previous, [taskId]: (previous[taskId] || 0) + 1 }));
              setDraftsByTaskId((previous) => {
                if (previous[taskId] !== submittedDraft) return previous;
                const next = { ...previous };
                delete next[taskId];
                return next;
              });
            }} />
        </div>
      </div>
    );
  };

  return (
    <>
      <Modal isOpen={isOpen} toggle={close} size="xl" className="workflow-group-modal">
        <ModalHeader toggle={close}>{group.title}</ModalHeader>
        <ModalBody className="workflow-group-modal-body">
          {/* Compact top summary */}
          <div className="workflow-group-summary border rounded p-3 mb-3">
            <div className="d-flex align-items-baseline flex-wrap gap-2 pb-2 mb-2 border-bottom fs-13">
              <span className="fw-semibold text-primary">Matter #{matter?.matterNumber ?? "—"}</span>
              <span className="text-muted text-break">{matter?.letterSubject || "No matter reference provided."}</span>
            </div>
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
              <div className="d-flex align-items-center min-w-0 flex-grow-1">
                <div className="avatar-sm me-3 flex-shrink-0">
                  {group.iconUrl ? (
                    <img src={`${API_BASE_URL}${group.iconUrl}`} alt="" className="img-fluid rounded-circle" />
                  ) : (
                    <div className="avatar-title bg-light rounded-circle fs-20 text-primary">
                      <i className="ri-list-check-2" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-grow-1">
                  <div className="d-flex align-items-center flex-wrap gap-2">
                    <h5 className="mb-0 fs-15">{group.title}</h5>
                    <span className="badge bg-light text-body fw-semibold">
                      {group.completedTasks}/{group.totalTasks} tasks ({group.progressPercent}%)
                    </span>
                    {summaryStats.overdueCount > 0 && (
                      <span className="badge bg-danger-subtle text-danger">{summaryStats.overdueCount} overdue</span>
                    )}
                    {summaryStats.dueTodayCount > 0 && (
                      <span className="badge bg-warning-subtle text-warning">{summaryStats.dueTodayCount} due today</span>
                    )}
                  </div>
                  <p className="text-muted mb-0 fs-12 text-truncate">{group.description || "No description."}</p>
                </div>
              </div>

              <div className="workflow-group-summary-next text-md-end">
                <div className="text-muted fs-11 text-uppercase">Next Outstanding Task</div>
                <div className="fs-13">{renderNextTaskSummary()}</div>
              </div>
            </div>

            <div className="mt-2">
              <Progress
                value={group.progressPercent}
                className="workflow-group-summary-progress"
                barClassName={progressColour(group.progressPercent)}
              />
            </div>
          </div>

          {/* Responsive split workspace: left task sidebar + right detail panel */}
          <div className="workflow-group-workspace">
            <aside className="workflow-task-sidebar border rounded d-flex flex-column" aria-label="Tasks in group">
              <div className="p-2 border-bottom bg-light d-flex align-items-center gap-2">
                <label htmlFor="workflow-due-filter" className="fs-12 text-muted mb-0 flex-shrink-0">
                  Filter
                </label>
                <Dropdown isOpen={filterOpen} toggle={() => setFilterOpen((prev) => !prev)} className="flex-grow-1 min-w-0">
                  <DropdownToggle
                    id="workflow-due-filter"
                    tag="button"
                    type="button"
                    className="btn btn-sm border w-100 d-flex align-items-center justify-content-between gap-2 text-body"
                    style={{ backgroundColor: "var(--vz-secondary-bg, #fff)" }}
                  >
                    <span className="text-truncate">
                      {[
                        ["ALL", `All tasks (${tasks.length})`],
                        ["OVERDUE", "Overdue"],
                        ["DUE_TODAY", "Due today"],
                        ["UPCOMING", "Upcoming"],
                        ["AWAITING_MATTER_DATE", "Awaiting matter date"],
                        ["COMPLETE", "Completed / Not Applicable"],
                      ].find(([value]) => value === dueFilter)?.[1] || `All tasks (${tasks.length})`}
                    </span>
                    <i className="ri-arrow-down-s-line fs-14 flex-shrink-0 text-muted" aria-hidden="true" />
                  </DropdownToggle>
                  <DropdownMenu
                    className="shadow-sm border"
                    style={{ width: "100%", minWidth: "100%" }}
                  >
                    {[
                      ["ALL", `All tasks (${tasks.length})`],
                      ["OVERDUE", "Overdue"],
                      ["DUE_TODAY", "Due today"],
                      ["UPCOMING", "Upcoming"],
                      ["AWAITING_MATTER_DATE", "Awaiting matter date"],
                      ["COMPLETE", "Completed / Not Applicable"],
                    ].map(([value, label]) => {
                      const active = dueFilter === value;
                      return (
                        <DropdownItem
                          key={value}
                          active={active}
                          onClick={() => setDueFilter(value)}
                          className="d-flex align-items-center justify-content-between gap-2 fs-13"
                        >
                          <span className="text-truncate">{label}</span>
                          {active && <i className="ri-check-line fs-15 flex-shrink-0" aria-hidden="true" />}
                        </DropdownItem>
                      );
                    })}
                  </DropdownMenu>
                </Dropdown>
              </div>

              <div className="workflow-task-sidebar-list" role="listbox" aria-label="Group tasks">
                {filteredTasks.length === 0 ? (
                  <div className="p-3 text-center text-muted fs-13">No tasks match this filter.</div>
                ) : (
                  filteredTasks.map((task, index) => {
                    const meta = statusMeta(task);
                    const isSelected = task.id === selectedTask?.id;
                    return (
                      <button
                        key={`sidebar-task-${task.id}`}
                        ref={(el) => {
                          itemRefs.current[task.id] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        tabIndex={isSelected ? 0 : -1}
                        className={`workflow-task-sidebar-item ${isSelected ? "is-selected" : ""} ${
                          task.dueState === "OVERDUE" ? "is-overdue" : ""
                        }`}
                        onClick={() => setSelectedTaskId(task.id)}
                        onKeyDown={(e) => handleSidebarKeyDown(e, index)}
                      >
                        <div className="d-flex align-items-start justify-content-between gap-2 mb-1">
                          <span className="fw-medium fs-13 text-start workflow-task-sidebar-title">
                            {taskNumbers.get(task.id)}. {task.taskTitle}
                          </span>
                        </div>
                        <div className="d-flex align-items-center justify-content-between flex-wrap gap-1">
                          <span className={`badge ${meta.badge}`}>{meta.label}</span>
                          {renderDueIndicator(task)}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            <section className="workflow-task-detail border rounded p-3" aria-label="Selected task details">
              {renderDetailPanel()}
            </section>
          </div>
        </ModalBody>
      </Modal>

      <TemplateErrorModal errors={documentTemplateErrors} onClose={() => setDocumentTemplateErrors([])} />
      {activeDocumentsTask && matter && (
        <WorkflowDocumentsModal
          task={activeDocumentsTask}
          matter={matter}
          initialData={loadedDocs?.taskId === activeDocumentsTask.id ? loadedDocs : null}
          selected={selectedDocumentKeys}
          setSelected={setSelectedDocumentKeys}
          onClose={() => setDocumentsTask(null)}
          onChanged={onChanged}
        />
      )}
    </>
  );
};

export default TaskGroupModal;
