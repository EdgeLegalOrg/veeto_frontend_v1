import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Input, Spinner } from "reactstrap";
import { toast } from "react-toastify";
import { addTaskComment, fetchTaskComments } from "pages/Edge/apis";
import { formatDateFunc } from "pages/Edge/utils/utilFunc";
import { userInitials } from "pages/Edge/utils/userInitials";

const formatDateTime = (value) => formatDateFunc(value, "DD-MM-YYYY h:mm A") || "";

/**
 * Task-scoped comment history and composer.
 * Guards against out-of-order responses when switching tasks rapidly and
 * uses modal-owned drafts so filtering cannot discard unsent text.
 */
const TaskCommentsSection = ({ trackerId, taskId, isOpen, canWrite, draft, onDraftChange, onSaved, saving, onSavingChange }) => {
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [nextBeforeId, setNextBeforeId] = useState(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const requestCounter = useRef(0);
  const activeTaskId = useRef(taskId);
  activeTaskId.current = taskId;

  useEffect(() => {
    if (!isOpen) {
      setNextBeforeId(null);
      setComments([]);
      setLoadError("");
      setLoading(false);
    }
  }, [isOpen]);

  const loadComments = useCallback(
    async (signal, beforeId = null) => {
      const requestId = ++requestCounter.current;
      if (!isOpen || !trackerId || !taskId) {
        setComments([]);
        setLoadError("");
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError("");
      if (!beforeId) setComments([]);

      try {
        const { data } = await fetchTaskComments(trackerId, taskId, { signal, params: { beforeId } });
        if (requestId !== requestCounter.current || activeTaskId.current !== taskId) {
          return;
        }
        if (data?.success) {
          const page = data.data?.commentList || [];
          setComments((previous) => beforeId ? [...page, ...previous.filter((entry) => !page.some((older) => older.id === entry.id))] : page);
          setNextBeforeId(data.data?.hasMore ? data.data.nextBeforeId : null);
        } else {
          setLoadError(data?.error?.message || "Could not load comments for this task.");
        }
      } catch (error) {
        if (error?.name === "CanceledError" || error?.code === "ERR_CANCELED" || signal?.aborted) {
          return;
        }
        if (requestId === requestCounter.current && activeTaskId.current === taskId) {
          setLoadError(error?.response?.data?.error?.message || "Could not load comments for this task.");
        }
      } finally {
        if (requestId === requestCounter.current && activeTaskId.current === taskId) {
          setLoading(false);
        }
      }
    },
    [isOpen, trackerId, taskId],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadComments(controller.signal);
    return () => {
      controller.abort();
      requestCounter.current += 1;
    };
  }, [loadComments]);

  const handleAddComment = async () => {
    const targetTaskId = taskId;
    const submittedDraft = draft;
    const text = draft.trim();
    if (!text || !trackerId || !targetTaskId || saving || loading || !canWrite) {
      return;
    }

    onSavingChange(targetTaskId, true);
    try {
      const { data } = await addTaskComment(trackerId, targetTaskId, text);
      if (data?.success) {
        onSaved(targetTaskId, submittedDraft, !mounted.current);
        if (mounted.current && activeTaskId.current === targetTaskId) {
          requestCounter.current += 1;
          setComments(data.data?.commentList || []);
          setNextBeforeId(data.data?.hasMore ? data.data.nextBeforeId : null);
          setLoading(false);
          setLoadError("");
        }
      } else {
        toast.error(data?.error?.message || "Could not add the comment, please try later.");
      }
    } catch (error) {
      toast.error(error?.response?.data?.error?.message || "Could not add the comment, please try later.");
    } finally {
      onSavingChange(targetTaskId, false);
    }
  };

  return (
    <div className="workflow-task-comments pt-3 border-top">
      <div className="d-flex align-items-center justify-content-between mb-2">
        <h6 className="fs-14 mb-0">Comments</h6>
        {!loading && !loadError && <span className="text-muted fs-12">{comments.length} loaded</span>}
      </div>

      {loading && (
        <div className="d-flex align-items-center gap-2 text-muted mb-3 fs-13" role="status" aria-live="polite">
          <Spinner size="sm" aria-hidden="true" />
          Loading comments…
        </div>
      )}

      {!loading && loadError && (
        <div className="alert alert-danger d-flex align-items-center justify-content-between gap-2 py-2 px-3 fs-13" role="alert">
          <span>{loadError}</span>
          <Button size="sm" color="danger" outline disabled={saving} onClick={() => loadComments(undefined, nextBeforeId)}>
            Retry
          </Button>
        </div>
      )}

      {!loading && !loadError && comments.length === 0 && <p className="text-muted fs-13 mb-3">No comments on this task yet.</p>}

      {nextBeforeId && !loading && !loadError && (
        <Button size="sm" color="primary" outline className="mb-3" disabled={saving} onClick={() => loadComments(undefined, nextBeforeId)}>
          Load older comments
        </Button>
      )}

      {!loadError && comments.length > 0 && (
        <div className="workflow-comment-list mb-3">
          {comments.map((entry) => (
            <div key={`task-comment-${entry.id}`} className="d-flex mb-3 workflow-comment">
              <div className="avatar-xs me-2 flex-shrink-0">
                <div className="avatar-title bg-light rounded-circle text-primary fs-14" title={entry.staffName || "Unknown user"}>
                  {entry.staffName?.trim() ? userInitials(entry.staffName) : <i className="ri-user-3-line" />}
                </div>
              </div>
              <div className="flex-grow-1 min-w-0">
                <div className="d-flex align-items-center flex-wrap gap-2">
                  <span className="fw-semibold fs-13">{entry.staffName || "Unknown user"}</span>
                  <span className="text-muted fs-12">{formatDateTime(entry.createdAt)}</span>
                </div>
                <p className="text-muted mb-0 fs-13 workflow-comment-body">{entry.comment}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div>
        <Input
          type="textarea"
          rows={3}
          maxLength={4000}
          placeholder={!canWrite ? "You have read-only access to task comments." : "Add a comment for this task..."}
          value={draft}
          disabled={!canWrite || saving || loading || !taskId}
          onChange={(e) => onDraftChange(taskId, e.target.value)}
        />
        <div className="d-flex justify-content-between align-items-center mt-2">
          <span className="text-muted fs-12">{draft.length > 0 ? `${draft.length}/4000` : ""}</span>
          <Button color="primary" size="sm" disabled={!canWrite || saving || loading || !taskId || !draft.trim()} onClick={handleAddComment}>
            {saving ? (
              <>
                <Spinner size="sm" className="me-1" aria-hidden="true" />
                Saving...
              </>
            ) : (
              "Add Comment"
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default TaskCommentsSection;
