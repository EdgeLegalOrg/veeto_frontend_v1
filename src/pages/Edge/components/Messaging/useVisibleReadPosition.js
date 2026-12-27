import { useEffect } from "react";

/** Receiving a frame is not reading it: require a focused, visible thread at the saved-message end. */
export default function useVisibleReadPosition({ id, sequence, ready, lastReadSequence, readError, viewport, markRead }) {
  useEffect(() => {
    const node = viewport.current;
    if (!node || !ready || readError || sequence <= lastReadSequence || sequence <= 0) return;
    let timer;
    const visible = () => {
      if (document.visibilityState !== "visible" || !document.hasFocus() || node.scrollHeight - node.scrollTop - node.clientHeight > 8)
        return false;
      const message = node.querySelector(`[data-message-sequence="${sequence}"]`);
      if (!message) return false;
      const view = node.getBoundingClientRect(),
        rect = message.getBoundingClientRect();
      return view.height > 0 && rect.bottom > view.top && rect.top < view.bottom && rect.bottom <= view.bottom + 2;
    };
    const schedule = () => {
      clearTimeout(timer);
      if (visible())
        timer = setTimeout(() => {
          if (visible()) markRead(id, sequence);
        }, 350);
    };
    node.addEventListener("scroll", schedule);
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("focus", schedule);
    window.addEventListener("blur", schedule);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(node);
    schedule();
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
      node.removeEventListener("scroll", schedule);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("focus", schedule);
      window.removeEventListener("blur", schedule);
    };
  }, [id, sequence, ready, lastReadSequence, readError, viewport, markRead]);
}
