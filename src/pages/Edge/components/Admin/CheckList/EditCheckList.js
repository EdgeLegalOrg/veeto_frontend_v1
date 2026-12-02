import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import { toast } from "react-toastify";
import { editCheckList } from "../../../apis";
import { TextInputField } from "pages/Edge/components/InputField";
import TaskGroupForm from "../TaskGroups/TaskGroupForm";
import { useTaskGroups } from "./TaskGroupSelect";
import WorkflowSortableList, { WorkflowDragHandle, reorderWorkflowItems } from "./WorkflowSortableList";
import {
  SelectDropdown,
  WorkflowTaskSettingsForm,
  createTaskSettingsDraft,
  useWorkflowDocumentsLibrary,
  validateTaskSettingsDraft,
} from "./WorkflowTaskSettings";

// Bucket for tasks whose group has been removed, so they stay visible and can
// be moved rather than quietly disappearing from the checklist.
const UNGROUPED = "__ungrouped__";

let localKeySeed = 0;

const taskKey = (task) => task?.localKey || (task?.id != null ? `row-${task.id}` : task?.taskId != null ? `task-${task.taskId}` : "");

const sameTask = (a, b) => !!a && !!b && taskKey(a) !== "" && taskKey(a) === taskKey(b);

const normalizeTasksForCompare = (name, tasks, draftsByKey) =>
  JSON.stringify({
    name: name || "",
    tasks: (tasks || []).map((t) => {
      const key = taskKey(t);
      const draft = draftsByKey[key] || createTaskSettingsDraft(t);
      return {
        key,
        taskTitle: t.taskTitle || "",
        taskGroupId: t.taskGroupId ?? null,
        mandatory: !!t.mandatory,
        sortOrder: t.sortOrder ?? null,
        draft,
      };
    }),
  });

/**
 * Edit a checklist using the split summary, left group/task sidebar, and right
 * task-editor panel layout. Keeps all edits in a local draft until Update.
 */
const EditCheckList = (props) => {
  const { data: propsData, close, refresh, taskGroups: initialTaskGroups, onTaskGroupsRefresh } = props;
  const [selected, setSelected] = useState([]);
  const [formData, setFormData] = useState({ name: "", templateTaskList: [] });
  const [draftsByKey, setDraftsByKey] = useState({});
  const [taskErrors, setTaskErrors] = useState({});
  const [selectedKey, setSelectedKey] = useState(null);
  const [expandedGroups, setExpandedGroups] = useState({});
  const [extraGroupIds, setExtraGroupIds] = useState([]);
  const [addGroupId, setAddGroupId] = useState("");
  const [taskDraftTitle, setTaskDraftTitle] = useState({});
  const [editingGroup, setEditingGroup] = useState(null);
  const [groupFormOpen, setGroupFormOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const initialSnapshotRef = useRef("");
  const taskItemRefs = useRef({});

  const { taskGroups, loading: groupsLoading, refresh: refreshTaskGroups } = useTaskGroups({
    initialTaskGroups,
    onRefresh: onTaskGroupsRefresh,
  });
  const { files, libraryError, loading: libraryLoading } = useWorkflowDocumentsLibrary();

  const incomingChecklist = propsData?.data;

  useEffect(() => {
    const incoming = incomingChecklist;
    if (!incoming) return;

    const initialTasks = (incoming.templateTaskList || []).map((t) => ({ ...t }));
    const initialExpanded = {};

    initialTasks.forEach((t) => {
      initialExpanded[t.taskGroupId ?? UNGROUPED] = true;
    });

    setFormData(incoming);
    setSelected(initialTasks);
    // Keep draftsByKey empty until a task's settings are actually edited so
    // untouched tasks preserve their original configuration/documentLinks.
    setDraftsByKey({});
    setTaskErrors({});
    setExpandedGroups(initialExpanded);
    setExtraGroupIds([]);
    setAddGroupId("");
    setTaskDraftTitle({});
    setSubmitted(false);
    setConfirmDiscard(false);
    setSelectedKey(initialTasks[0] ? taskKey(initialTasks[0]) : null);
    initialSnapshotRef.current = normalizeTasksForCompare(incoming.name, initialTasks, {});
  }, [incomingChecklist]);

  const getDraftForTask = useCallback(
    (task) => {
      if (!task) return createTaskSettingsDraft(null);
      return draftsByKey[taskKey(task)] || createTaskSettingsDraft(task);
    },
    [draftsByKey],
  );

  const usedGroupIds = useMemo(() => {
    const ids = [];
    selected.forEach((task) => {
      const key = task.taskGroupId ?? UNGROUPED;
      if (!ids.includes(key)) ids.push(key);
    });
    return ids;
  }, [selected]);

  const visibleGroupIds = useMemo(() => {
    const combined = [...usedGroupIds];
    extraGroupIds.forEach((id) => {
      if (!combined.includes(id)) combined.push(id);
    });
    // Ungrouped last: it is a fallback, not a real group.
    return combined.sort((a, b) => {
      if (a === UNGROUPED) return 1;
      if (b === UNGROUPED) return -1;
      const ga = taskGroups.find((g) => g.id === a);
      const gb = taskGroups.find((g) => g.id === b);
      return (ga?.displayOrder ?? 0) - (gb?.displayOrder ?? 0);
    });
  }, [usedGroupIds, extraGroupIds, taskGroups]);

  const tasksIn = useCallback((groupId) => selected.filter((task) => (task.taskGroupId ?? UNGROUPED) === groupId), [selected]);

  // Flat ordered list of tasks in visible sidebar groups for keyboard navigation
  // and neighbour selection on removal.
  const orderedTasks = useMemo(() => {
    const list = [];
    visibleGroupIds.forEach((gid) => {
      list.push(...tasksIn(gid));
    });
    return list;
  }, [visibleGroupIds, tasksIn]);

  useEffect(() => {
    if (!selected.length) {
      if (selectedKey !== null) setSelectedKey(null);
      return;
    }
    if (!selected.some((t) => taskKey(t) === selectedKey)) {
      setSelectedKey(taskKey(orderedTasks[0] || selected[0]));
    }
  }, [selected, orderedTasks, selectedKey]);

  const selectedTask = useMemo(() => selected.find((t) => taskKey(t) === selectedKey) || null, [selected, selectedKey]);

  const isDirty = useMemo(() => {
    if (!initialSnapshotRef.current) return false;
    return normalizeTasksForCompare(formData.name, selected, draftsByKey) !== initialSnapshotRef.current;
  }, [formData.name, selected, draftsByKey]);

  const summaryCounts = useMemo(() => {
    let required = 0;
    let scheduled = 0;
    let linkedDocs = 0;

    selected.forEach((task) => {
      if (task.mandatory) required += 1;
      const draft = getDraftForTask(task);
      if (draft.config?.matterDateField) scheduled += 1;
      linkedDocs += draft.links?.length || 0;
    });

    return { groups: visibleGroupIds.length, tasks: selected.length, required, scheduled, linkedDocs };
  }, [selected, visibleGroupIds.length, getDraftForTask]);

  /**
   * Renumbers every group from zero so sortOrder is always contiguous within
   * each group; the server persists the exact positions received.
   */
  const commit = (nextTasks) => {
    const nextPosition = {};
    setSelected(
      nextTasks.map((task) => {
        const key = task.taskGroupId ?? UNGROUPED;
        nextPosition[key] = (nextPosition[key] ?? -1) + 1;
        return { ...task, sortOrder: nextPosition[key] };
      }),
    );
  };

  /**
   * Translates a within-group drag into the full task list by replacing only
   * that group's slots. Moving between groups remains an explicit selector action.
   */
  const handleReorderTasks = (groupId, from, to) => {
    const siblings = tasksIn(groupId);
    const reordered = reorderWorkflowItems(siblings, from, to);
    if (reordered === siblings) return;
    let position = 0;
    commit(selected.map((task) => ((task.taskGroupId ?? UNGROUPED) === groupId ? reordered[position++] : task)));
  };

  const handleAddTask = (groupId) => {
    const title = (taskDraftTitle[groupId] || "").trim();
    if (!title) return;

    const newTask = {
      localKey: `new-${++localKeySeed}`,
      taskTitle: title,
      taskGroupId: groupId === UNGROUPED ? null : groupId,
      mandatory: false,
    };
    const key = taskKey(newTask);
    commit([...selected, newTask]);
    setTaskDraftTitle((prev) => ({ ...prev, [groupId]: "" }));
    setExpandedGroups((prev) => ({ ...prev, [groupId]: true }));
    setSelectedKey(key);
  };

  /**
   * Renames a task in place. For an existing library task this renames the
   * shared entry across checklists using it.
   */
  const handleRenameTask = (task, title) => {
    const key = taskKey(task);
    setSelected((prev) => prev.map((t) => (sameTask(task, t) ? { ...t, taskTitle: title } : t)));
    if (title.trim() && taskErrors[key] === "Task title is required.") {
      setTaskErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleToggleMandatory = (task, mandatory) => {
    setSelected((prev) => prev.map((t) => (sameTask(task, t) ? { ...t, mandatory } : t)));
  };

  /**
   * Appends the moved task to the bottom of the target group so existing task
   * positions in that group are not disrupted. Moving between groups also
   * applies to matters already underway.
   */
  const handleMoveTask = (task, nextGroupId) => {
    const targetGroupId = nextGroupId === UNGROUPED ? null : Number(nextGroupId);
    const moved = { ...task, taskGroupId: targetGroupId };
    commit([...selected.filter((t) => !sameTask(task, t)), moved]);
    setExpandedGroups((prev) => ({ ...prev, [nextGroupId]: true }));
    setSelectedKey(taskKey(moved));
  };

  const handleRemoveTask = (task) => {
    const key = taskKey(task);
    const currentIndex = orderedTasks.findIndex((t) => taskKey(t) === key);
    const nextNeighbour = orderedTasks[currentIndex + 1] || orderedTasks[currentIndex - 1] || null;
    const nextKey = nextNeighbour ? taskKey(nextNeighbour) : null;

    commit(selected.filter((t) => !sameTask(task, t)));
    setDraftsByKey((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setTaskErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setSelectedKey(nextKey);
  };

  const handleTaskSettingsDraftChange = (task, nextDraft) => {
    const key = taskKey(task);
    setDraftsByKey((prev) => ({ ...prev, [key]: nextDraft }));
    setTaskErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleAddGroup = () => {
    if (!addGroupId) return;
    const id = Number(addGroupId);
    if (!extraGroupIds.includes(id) && !usedGroupIds.includes(id)) {
      setExtraGroupIds((prev) => [...prev, id]);
    }
    setExpandedGroups((prev) => ({ ...prev, [id]: true }));
    setAddGroupId("");
  };

  const handleEditGroup = (groupId) => {
    setEditingGroup(taskGroups.find((g) => g.id === groupId) || null);
    setGroupFormOpen(true);
  };

  const groupLabel = (groupId) => {
    if (groupId === UNGROUPED) return "Ungrouped";
    return taskGroups.find((g) => g.id === groupId)?.title || `Group ${groupId}`;
  };

  const requestClose = () => {
    if (loading) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    close?.();
  };

  const handleSubmit = async () => {
    if (loading) return;
    setSubmitted(true);

    if (!formData.name?.trim()) {
      toast.warning("Checklist Title is required.");
      return;
    }

    if (!selected.length) {
      toast.warning("Please add at least one task.");
      return;
    }

    // Validate every task before submitting so edits left in another task's
    // draft cannot be sent invalid; focus the first invalid task if any fails.
    const nextErrors = {};
    const validatedTasks = [];
    let firstInvalidTask = null;

    for (const task of orderedTasks) {
      const key = taskKey(task);
      if (!task.taskTitle?.trim()) {
        nextErrors[key] = "Task title is required.";
        if (!firstInvalidTask) firstInvalidTask = task;
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(draftsByKey, key)) {
        validatedTasks.push({
          ...task,
          taskTitle: task.taskTitle.trim(),
        });
        continue;
      }
      const draft = draftsByKey[key];
      const result = validateTaskSettingsDraft(draft);
      if (result.error) {
        nextErrors[key] = result.error;
        if (!firstInvalidTask) firstInvalidTask = task;
        continue;
      }
      validatedTasks.push({
        ...task,
        taskTitle: task.taskTitle.trim(),
        configuration: result.configuration,
        documentLinks: result.documentLinks,
      });
    }

    if (firstInvalidTask) {
      setTaskErrors(nextErrors);
      const invalidGroup = firstInvalidTask.taskGroupId ?? UNGROUPED;
      setExpandedGroups((prev) => ({ ...prev, [invalidGroup]: true }));
      setSelectedKey(taskKey(firstInvalidTask));
      toast.warning(nextErrors[taskKey(firstInvalidTask)]);
      return;
    }

    setTaskErrors({});
    setLoading(true);

    try {
      const { data } = await editCheckList({
        ...formData,
        // localKey only exists to give React a key before the server assigns
        // ids, so it does not belong in the payload.
        templateTaskList: validatedTasks.map(({ localKey, ...task }) => task),
      });

      if (data.success) {
        refresh?.();
        setTimeout(() => {
          close?.();
        });
      } else {
        toast.error("Something went wrong please try later.");
      }
    } catch (error) {
      console.error(error);
      toast.error("Something went wrong please try later.");
    } finally {
      setLoading(false);
    }
  };

  const handleSidebarKeyDown = (event, currentTask) => {
    // Only navigate across tasks in expanded groups so focus never lands on a hidden item.
    const visibleTasks = orderedTasks.filter((t) => expandedGroups[t.taskGroupId ?? UNGROUPED] !== false);
    const currentIndex = visibleTasks.findIndex((t) => sameTask(t, currentTask));
    if (currentIndex === -1) return;

    let nextIndex = null;
    if (event.key === "ArrowDown") {
      nextIndex = Math.min(currentIndex + 1, visibleTasks.length - 1);
    } else if (event.key === "ArrowUp") {
      nextIndex = Math.max(currentIndex - 1, 0);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = visibleTasks.length - 1;
    }

    if (nextIndex === null || nextIndex === currentIndex) return;
    event.preventDefault();
    const target = visibleTasks[nextIndex];
    if (target) {
      const targetKey = taskKey(target);
      setSelectedKey(targetKey);
      taskItemRefs.current[targetKey]?.focus();
    }
  };

  const unusedGroups = taskGroups.filter((g) => !visibleGroupIds.includes(g.id));

  return (
    <>
      <ModalHeader toggle={loading ? undefined : requestClose} className="bg-light p-3">
        Edit Check List
      </ModalHeader>

      <ModalBody className="workflow-group-modal-body position-relative" aria-busy={loading}>
        <fieldset disabled={loading} className="workflow-edit-fieldset border-0 p-0 m-0">
          {/* Top summary */}
          <div className="workflow-group-summary border rounded p-3 mb-3">
            <div className="row g-3 align-items-end">
              <div className="col-lg-5">
                <TextInputField
                  name="name"
                  autoComplete="off"
                  label="Checklist Title"
                  value={formData.name || ""}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  required={true}
                  invalid={!formData.name?.trim() && submitted}
                  invalidMessage="Checklist Title is required"
                />
              </div>
              <div className="col-lg-7">
                <div className="d-flex flex-wrap gap-2 justify-content-lg-end">
                  <span className="workflow-summary-pill bg-light text-body border">
                    Groups: <strong>{summaryCounts.groups}</strong>
                  </span>
                  <span className="workflow-summary-pill bg-light text-body border">
                    Tasks: <strong>{summaryCounts.tasks}</strong>
                  </span>
                  <span className="workflow-summary-pill bg-primary-subtle text-primary">
                    Required: <strong>{summaryCounts.required}</strong>
                  </span>
                  <span className="workflow-summary-pill bg-info-subtle text-info">
                    Scheduled: <strong>{summaryCounts.scheduled}</strong>
                  </span>
                  <span className="workflow-summary-pill bg-success-subtle text-success">
                    Linked Documents: <strong>{summaryCounts.linkedDocs}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Split sidebar + right task editor */}
          {groupsLoading ? (
            <div
              className="d-flex align-items-center justify-content-center gap-2 py-5 w-100"
              role="status"
              aria-live="polite"
              aria-busy="true"
            >
              <Spinner color="primary" size="sm" aria-hidden="true" />
              <span>Loading task groups…</span>
            </div>
          ) : (
            <div key={refreshKey} className="workflow-group-workspace">
              <aside className="workflow-task-sidebar border rounded d-flex flex-column" aria-label="Checklist task groups">
                <div className="p-2 border-bottom bg-light d-flex align-items-center gap-2">
                  <div className="flex-grow-1 min-w-0">
                    <SelectDropdown
                      ariaLabel="Select task group to add"
                      size="sm"
                      value={addGroupId}
                      placeholder="Add a task group..."
                      disabled={loading}
                      options={unusedGroups.map((g) => ({ value: String(g.id), label: g.title }))}
                      onChange={(val) => setAddGroupId(val)}
                    />
                  </div>
                  <Button color="primary" outline size="sm" className="flex-shrink-0" onClick={handleAddGroup} disabled={!addGroupId}>
                    Add Group
                  </Button>
                </div>

                <div className="workflow-task-sidebar-list p-2" role="listbox" aria-label="Checklist tasks">
                  {visibleGroupIds.length === 0 && (
                    <div className="alert alert-info mb-0 fs-13" role="alert">
                      Add a task group, then type the tasks that belong in it.
                    </div>
                  )}

                  {visibleGroupIds.map((groupId) => {
                    const groupTasks = tasksIn(groupId);
                    const isExpanded = expandedGroups[groupId] !== false;
                    return (
                      <div key={`group-${groupId}`} className="card border mb-2">
                        <div className="card-header d-flex align-items-center justify-content-between py-2 px-2 bg-light">
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-body text-decoration-none d-flex align-items-center gap-1 fw-semibold text-start min-w-0"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedGroups((prev) => ({ ...prev, [groupId]: !isExpanded }))}
                          >
                            <i className={isExpanded ? "ri-arrow-down-s-line" : "ri-arrow-right-s-line"} aria-hidden="true" />
                            <span className="text-truncate">{groupLabel(groupId)}</span>
                            <span className="text-muted fw-normal fs-12">({groupTasks.length})</span>
                          </button>

                          {groupId !== UNGROUPED && (
                            <button
                              type="button"
                              className="btn btn-link btn-sm p-0 flex-shrink-0 fs-12"
                              onClick={() => handleEditGroup(groupId)}
                            >
                              Edit group
                            </button>
                          )}
                        </div>

                        {isExpanded && (
                          <div className="card-body p-0">
                            {groupTasks.length === 0 && <p className="text-muted fs-12 mb-0 px-2 py-2">No tasks in this group.</p>}

                            <WorkflowSortableList disabled={loading} onMove={(from, to) => handleReorderTasks(groupId, from, to)}>
                              {groupTasks.map((task, index, siblings) => {
                                const key = taskKey(task);
                                const isSelected = key === selectedKey;
                                const draft = getDraftForTask(task);
                                const hasError = !!taskErrors[key];
                                const docCount = draft.links?.length || 0;
                                return (
                                  <div
                                    key={key}
                                    className={`workflow-sortable-row workflow-edit-sidebar-row ${isSelected ? "is-selected" : ""} ${hasError ? "is-error" : ""}`}
                                  >
                                    <WorkflowDragHandle
                                      index={index}
                                      count={siblings.length}
                                      label={task.taskTitle || "task"}
                                      disabled={loading}
                                      onMove={(from, to) => handleReorderTasks(groupId, from, to)}
                                    />
                                    <button
                                      ref={(el) => {
                                        taskItemRefs.current[key] = el;
                                      }}
                                      type="button"
                                      role="option"
                                      aria-selected={isSelected}
                                      className="workflow-edit-sidebar-btn"
                                      onClick={() => setSelectedKey(key)}
                                      onKeyDown={(e) => handleSidebarKeyDown(e, task)}
                                    >
                                      <div className="fw-medium fs-13 text-truncate">
                                        {index + 1}. {task.taskTitle || "Untitled task"}
                                      </div>
                                      <div className="d-flex align-items-center flex-wrap gap-1 mt-1">
                                        {task.mandatory && <span className="badge bg-primary-subtle text-primary">Required</span>}
                                        {draft.config?.matterDateField && <span className="badge bg-info-subtle text-info">Scheduled</span>}
                                        {docCount > 0 && (
                                          <span className="badge bg-light text-muted">
                                            {docCount} {docCount === 1 ? "doc" : "docs"}
                                          </span>
                                        )}
                                        {hasError && <span className="badge bg-danger-subtle text-danger">Needs fix</span>}
                                      </div>
                                    </button>
                                  </div>
                                );
                              })}
                            </WorkflowSortableList>

                            <div className="d-flex align-items-center gap-1 p-2 border-top bg-light">
                              <Input
                                type="text"
                                bsSize="sm"
                                placeholder="New task title..."
                                value={taskDraftTitle[groupId] || ""}
                                onChange={(e) => setTaskDraftTitle((prev) => ({ ...prev, [groupId]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleAddTask(groupId);
                                  }
                                }}
                              />
                              <Button
                                color="success"
                                size="sm"
                                className="flex-shrink-0"
                                onClick={() => handleAddTask(groupId)}
                                disabled={!(taskDraftTitle[groupId] || "").trim()}
                              >
                                Add
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </aside>

              <section className="workflow-task-detail border rounded p-3" aria-label="Selected task editor">
                {!selectedTask ? (
                  <div className="text-center text-muted py-5">
                    <i className="ri-task-line fs-24 d-block mb-2" aria-hidden="true" />
                    {visibleGroupIds.length === 0
                      ? "Add a task group on the left to start building this checklist."
                      : "Select or add a task on the left to configure its details, schedule and documents."}
                  </div>
                ) : (
                  <div>
                    <div className="d-flex flex-wrap align-items-start justify-content-between gap-2 pb-3 border-bottom mb-3">
                      <div>
                        <h5 className="mb-1 fs-15">Task Details</h5>
                        <p className="text-muted mb-0 fs-12">Changes stay in this checklist draft until you click Update.</p>
                      </div>
                      <Button color="danger" outline size="sm" onClick={() => handleRemoveTask(selectedTask)}>
                        <i className="ri-delete-bin-line me-1" aria-hidden="true" />
                        Remove task
                      </Button>
                    </div>

                    <div className="row g-3 pb-3 border-bottom mb-3">
                      <div className="col-md-7">
                        <label className="form-label" htmlFor="edit-checklist-task-title">
                          Task title <span className="text-danger">*</span>
                        </label>
                        <Input
                          id="edit-checklist-task-title"
                          type="text"
                          value={selectedTask.taskTitle || ""}
                          placeholder="Task title"
                          invalid={!selectedTask.taskTitle?.trim() && submitted}
                          onChange={(e) => handleRenameTask(selectedTask, e.target.value)}
                        />
                        <small className="text-muted">Renaming an existing library task updates its shared title.</small>
                      </div>

                      <div className="col-md-5">
                        <label className="form-label" htmlFor="edit-checklist-task-group">
                          Task group
                        </label>
                        <SelectDropdown
                          id="edit-checklist-task-group"
                          value={selectedTask.taskGroupId ?? UNGROUPED}
                          disabled={loading}
                          options={[
                            ...taskGroups.map((g) => ({ value: g.id, label: g.title })),
                            ...((selectedTask.taskGroupId ?? UNGROUPED) === UNGROUPED
                              ? [{ value: UNGROUPED, label: "Ungrouped" }]
                              : []),
                          ]}
                          onChange={(val) => handleMoveTask(selectedTask, val)}
                        />
                      </div>

                      <div className="col-12">
                        <label className="form-check-label d-flex align-items-center gap-2">
                          <Input
                            type="checkbox"
                            checked={!!selectedTask.mandatory}
                            onChange={(e) => handleToggleMandatory(selectedTask, e.target.checked)}
                          />
                          <span>Required task</span>
                        </label>
                      </div>
                    </div>

                    <WorkflowTaskSettingsForm
                      draft={getDraftForTask(selectedTask)}
                      onDraftChange={(next) => handleTaskSettingsDraftChange(selectedTask, next)}
                      files={files}
                      loading={libraryLoading}
                      libraryError={libraryError}
                      error={taskErrors[taskKey(selectedTask)] || ""}
                      disabled={loading}
                    />
                  </div>
                )}
              </section>
            </div>
          )}
        </fieldset>

        {loading && (
          <div
            className="position-absolute top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center rounded"
            style={{ background: "var(--vz-secondary-bg, #fff)", opacity: 0.9, zIndex: 2 }}
            role="status"
            aria-live="polite"
          >
            <div className="d-flex align-items-center gap-2 text-primary">
              <Spinner size="sm" aria-hidden="true" />
              <span>Updating checklist…</span>
            </div>
          </div>
        )}
      </ModalBody>

      <ModalFooter>
        <Button color="danger" outline onClick={requestClose} disabled={loading}>
          Cancel
        </Button>
        <Button color="success" onClick={handleSubmit} disabled={loading || !selected.length}>
          {loading && <Spinner size="sm" className="me-2" aria-hidden="true" />}
          {loading ? "Updating…" : "Update"}
        </Button>
      </ModalFooter>

      <TaskGroupForm
        isOpen={groupFormOpen}
        close={() => setGroupFormOpen(false)}
        refresh={() => {
          refreshTaskGroups();
          setRefreshKey((k) => k + 1);
        }}
        editing={editingGroup}
      />

      <Modal isOpen={confirmDiscard} toggle={() => setConfirmDiscard(false)} centered className="workflow-discard-modal">
        <ModalHeader toggle={() => setConfirmDiscard(false)}>Discard unsaved changes?</ModalHeader>
        <ModalBody>You have unsaved changes to this checklist. Closing now will discard them.</ModalBody>
        <ModalFooter>
          <Button color="light" onClick={() => setConfirmDiscard(false)}>
            Keep editing
          </Button>
          <Button
            color="danger"
            onClick={() => {
              setConfirmDiscard(false);
              close?.();
            }}
          >
            Discard changes
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
};

export default EditCheckList;
