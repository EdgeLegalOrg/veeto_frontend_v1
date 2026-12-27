import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { attachmentError, getAttachmentPolicy, prepareAttachmentStorage, uploadMessageAttachment } from "./api";
import { attachmentDate, validateAttachmentSelection } from "./attachmentUtils";

const empty = () => ({ policy: null, policyLoading: false, conversations: {} });
export const EMPTY_ATTACHMENT_DRAFT = Object.freeze({ files: [], checking: 0, errors: [] });

/** Session-owned drafts survive navigation. One upload at a time limits memory/network pressure. */
export default function useAttachmentDrafts(blocked) {
  const [state, setState] = useState(empty);
  const current = useRef(state),
    mounted = useRef(true),
    generation = useRef(0);
  const requests = useRef(new Set()),
    active = useRef(null),
    policyRequest = useRef(null);
  const storage = useRef({ ready: false, promise: null });
  const draftVersions = useRef({});
  const change = useCallback((fn) => {
    current.current = fn(current.current);
    if (mounted.current) setState(current.current);
  }, []);
  const changeDraft = useCallback(
    (id, fn) =>
      change((value) => ({
        ...value,
        conversations: { ...value.conversations, [id]: fn(value.conversations[id] || EMPTY_ATTACHMENT_DRAFT) },
      })),
    [change],
  );
  const cancel = useCallback(() => {
    generation.current += 1;
    requests.current.forEach((controller) => controller.abort());
    requests.current.clear();
    active.current = null;
    policyRequest.current = null;
    storage.current = { ready: false, promise: null };
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancel();
    };
  }, [cancel]);
  useEffect(() => {
    if (blocked) {
      cancel();
      change(empty);
    }
  }, [blocked, cancel, change]);

  const policy = useCallback(() => {
    if (current.current.policy) return Promise.resolve(current.current.policy);
    if (policyRequest.current) return policyRequest.current;
    const controller = new AbortController(),
      revision = generation.current;
    requests.current.add(controller);
    change((value) => ({ ...value, policyLoading: true }));
    const request = getAttachmentPolicy(controller.signal)
      .then(({ data }) => {
        if (controller.signal.aborted || revision !== generation.current) throw new Error("Attachment selection cancelled.");
        if (
          !Number.isInteger(data?.maxFilesPerMessage) ||
          data.maxFilesPerMessage < 1 ||
          !Number.isFinite(data.maxFileSizeBytes) ||
          data.maxFileSizeBytes <= 0 ||
          !Array.isArray(data.blockedExtensions) ||
          data.blockedExtensions.some((value) => typeof value !== "string")
        )
          throw new Error("Attachment settings are unavailable. Please contact your administrator.");
        change((value) => ({ ...value, policy: data }));
        return data;
      })
      .finally(() => {
        requests.current.delete(controller);
        if (policyRequest.current === request) policyRequest.current = null;
        if (revision === generation.current) change((value) => ({ ...value, policyLoading: false }));
      });
    policyRequest.current = request;
    return request;
  }, [change]);

  const ensureStorage = useCallback((id, signal) => {
    if (storage.current.ready) return Promise.resolve();
    if (storage.current.promise) return storage.current.promise;
    const owner = storage.current;
    owner.promise = prepareAttachmentStorage(id, signal)
      .then(({ data }) => {
        if (signal.aborted) throw new Error("Upload cancelled.");
        if (!data?.uploadsEnabled) throw new Error(data?.message || "Messaging storage has not been configured.");
        owner.ready = true;
      })
      .finally(() => {
        owner.promise = null;
      });
    return owner.promise;
  }, []);

  useEffect(() => {
    if (blocked || active.current) return;
    let next;
    for (const [id, draft] of Object.entries(state.conversations)) {
      const file = draft.files.find((entry) => entry.status === "queued");
      if (file) {
        next = { id, file };
        break;
      }
    }
    if (!next) return;
    const { id, file } = next,
      controller = new AbortController(),
      revision = generation.current;
    const operation = { id, key: file.key, controller };
    active.current = operation;
    requests.current.add(controller);
    const patch = (fn) => {
      if (revision === generation.current && !controller.signal.aborted)
        changeDraft(id, (draft) => ({ ...draft, files: draft.files.map((entry) => (entry.key === file.key ? fn(entry) : entry)) }));
    };
    patch((entry) => ({ ...entry, status: "uploading", error: "", progress: null }));
    (async () => {
      try {
        await ensureStorage(id, controller.signal);
        if (controller.signal.aborted) return;
        const { data } = await uploadMessageAttachment(id, file.file, controller.signal, ({ loaded, total }) =>
          patch((entry) => ({ ...entry, progress: total ? Math.min(100, Math.round((loaded * 100) / total)) : null })),
        );
        const expiresAt = attachmentDate(data?.expiresAt);
        if (data?.id == null || !expiresAt) throw new Error("Upload confirmation is unavailable. Retry the file upload.");
        patch((entry) => ({
          ...entry,
          status: "ready",
          progress: 100,
          expiresAt,
          attachment: { id: data.id, originalFilename: data.originalFilename, sizeBytes: data.sizeBytes, contentType: data.contentType },
        }));
      } catch (error) {
        const message = await attachmentError(error);
        if (!controller.signal.aborted && revision === generation.current) {
          storage.current.ready = false;
          patch((entry) => ({ ...entry, status: "failed", error: message }));
        }
      } finally {
        requests.current.delete(controller);
        if (active.current === operation) {
          active.current = null;
          // Start the next queued file even when the preceding selection was removed while uploading.
          if (revision === generation.current) change((value) => ({ ...value, conversations: { ...value.conversations } }));
        }
      }
    })();
  }, [state.conversations, blocked, changeDraft, change, ensureStorage]);

  useEffect(() => {
    const expiries = Object.values(state.conversations)
      .flatMap((draft) => draft.files)
      .filter((file) => file.status === "ready")
      .map((file) => new Date(file.expiresAt).getTime());
    if (!expiries.length) return;
    const timer = setTimeout(
      () =>
        change((value) => ({
          ...value,
          conversations: Object.fromEntries(
            Object.entries(value.conversations).map(([id, draft]) => [
              id,
              {
                ...draft,
                files: draft.files.map((file) =>
                  file.status === "ready" && new Date(file.expiresAt).getTime() <= Date.now()
                    ? { ...file, status: "expired", error: "This unsent upload expired. Upload it again before sending." }
                    : file,
                ),
              },
            ]),
          ),
        })),
      Math.max(0, Math.min(...expiries) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [state.conversations, change]);

  const add = useCallback(
    async (id, files) => {
      if (blocked || !files.length) return;
      const revision = generation.current,
        draftVersion = draftVersions.current[id] || 0;
      const stillCurrent = () => revision === generation.current && draftVersion === (draftVersions.current[id] || 0);
      changeDraft(id, (draft) => ({ ...draft, checking: draft.checking + 1, errors: [] }));
      try {
        const limits = await policy();
        if (!stillCurrent()) return;
        changeDraft(id, (draft) => {
          const { accepted, errors } = validateAttachmentSelection(files, limits, draft.files.length);
          return {
            ...draft,
            errors,
            files: [
              ...draft.files,
              ...accepted.map((file) => ({
                key: uuidv4(),
                file,
                status: "queued",
                progress: null,
                error: "",
                attachment: null,
                expiresAt: null,
              })),
            ],
          };
        });
      } catch (error) {
        const message = await attachmentError(error);
        if (stillCurrent()) changeDraft(id, (draft) => ({ ...draft, errors: [message] }));
      } finally {
        if (stillCurrent()) changeDraft(id, (draft) => ({ ...draft, checking: Math.max(0, draft.checking - 1) }));
      }
    },
    [blocked, policy, changeDraft],
  );
  const remove = useCallback(
    (id, key) => {
      if (active.current?.key === key) active.current.controller.abort();
      changeDraft(id, (draft) => ({ ...draft, files: draft.files.filter((file) => file.key !== key) }));
    },
    [changeDraft],
  );
  const retry = useCallback(
    (id, key) =>
      changeDraft(id, (draft) => ({
        ...draft,
        files: draft.files.map((file) =>
          file.key === key && ["failed", "expired"].includes(file.status)
            ? { ...file, status: "queued", error: "", attachment: null, expiresAt: null }
            : file,
        ),
      })),
    [changeDraft],
  );
  const clear = useCallback(
    (id) => {
      draftVersions.current[id] = (draftVersions.current[id] || 0) + 1;
      if (String(active.current?.id) === String(id)) active.current?.controller.abort();
      changeDraft(id, () => EMPTY_ATTACHMENT_DRAFT);
    },
    [changeDraft],
  );
  const getReady = useCallback((id) => {
    const draft = current.current.conversations[id] || EMPTY_ATTACHMENT_DRAFT;
    if (draft.checking || draft.files.some((file) => file.status !== "ready" || new Date(file.expiresAt).getTime() <= Date.now()))
      return null;
    return draft.files.map((file) => file.attachment);
  }, []);
  const error = useCallback((id, message) => changeDraft(id, (draft) => ({ ...draft, errors: message ? [message] : [] })), [changeDraft]);
  return { ...state, add, remove, retry, clear, getReady, error };
}
