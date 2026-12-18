import { useCallback, useEffect, useRef, useState } from "react";
import { messagingError } from "./api";

const emptyList = () => ({ rows: [], nextPage: 0, total: 0, hasMore: false, loading: false, loaded: false, error: "" });

/** Paged lists stay local to this screen. Query changes abort and invalidate older responses immediately. */
export default function useMessagingList(fetchPage, { enabled = true, delay = 0 } = {}) {
  const [state, setState] = useState(emptyList);
  const request = useRef({ generation: 0, controller: null, busy: false });
  const lastAttempt = useRef({ page: 0, append: false });

  const load = useCallback(
    async (page = 0, append = false) => {
      if (!enabled || (append && request.current.busy)) return;
      request.current.controller?.abort();
      const generation = ++request.current.generation;
      const controller = new AbortController();
      request.current.controller = controller;
      request.current.busy = true;
      lastAttempt.current = { page, append };
      setState((current) => ({ ...current, loading: true, error: "" }));
      try {
        const body = await fetchPage(page, controller.signal);
        if (generation !== request.current.generation || controller.signal.aborted) return;
        setState((current) => {
          const incoming = body.data || [];
          const existing = append ? current.rows : [];
          // A conversation can shift across offset pages when another participant adds activity.
          const seen = new Set(existing.map((item) => String(item.id ?? item.userId)));
          const rows = [...existing, ...incoming.filter((item) => !seen.has(String(item.id ?? item.userId)))];
          return {
            rows,
            nextPage: page + 1,
            total: body.metadata?.page?.totalRecords || 0,
            hasMore: page + 1 < (body.metadata?.page?.totalPages || 0),
            loading: false,
            loaded: true,
            error: "",
          };
        });
      } catch (error) {
        if (generation !== request.current.generation || controller.signal.aborted) return;
        // Do not leave private records visible after a refresh is denied.
        const denied = [401, 403, 404].includes(error?.response?.status);
        setState((current) => ({ ...(denied ? emptyList() : current), loading: false, loaded: true, error: messagingError(error) }));
      } finally {
        if (generation === request.current.generation) request.current.busy = false;
      }
    },
    [enabled, fetchPage],
  );

  useEffect(() => {
    setState({ ...emptyList(), loading: enabled });
    const timer = enabled ? setTimeout(() => load(), delay) : null;
    return () => {
      clearTimeout(timer);
      request.current.controller?.abort();
      request.current.generation += 1;
      request.current.busy = false;
    };
  }, [enabled, delay, load]);

  return {
    ...state,
    upsert: useCallback(
      (row) =>
        setState((value) => ({
          ...value,
          rows: [row, ...value.rows.filter((existing) => String(existing.id) !== String(row.id))],
          loaded: true,
          total: value.rows.some((existing) => String(existing.id) === String(row.id)) ? value.total : value.total + 1,
        })),
      [],
    ),
    clear: useCallback(() => {
      request.current.controller?.abort();
      request.current.generation += 1;
      request.current.busy = false;
      setState(emptyList());
    }, []),
    refresh: useCallback(() => load(), [load]),
    loadMore: useCallback(() => load(state.nextPage, true), [load, state.nextPage]),
    retry: useCallback(() => load(lastAttempt.current.page, lastAttempt.current.append), [load]),
  };
}
