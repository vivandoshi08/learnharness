import type { PluginFrontendContext } from "learnharness-plugin-api";

// Notifications are hints. Only a read of the shared profile can replace the
// current view. A reconnect must fetch even if the last known revision matches.
export function follow(
  ctx: PluginFrontendContext,
  signal: AbortSignal,
  refresh: (revision?: number) => Promise<void>,
) {
  if (signal.aborted) return;
  let busy = false;
  let pending: number | "resync" | undefined;
  async function drain() {
    while (!signal.aborted && pending !== undefined) {
      const hint = pending;
      pending = undefined;
      try {
        await refresh(hint === "resync" ? undefined : hint);
      } catch {
        // The mount reports read failures. A rejected refresh must not block
        // any newer notification that arrived during that read.
        if (!signal.aborted) console.warn("Research Learning refresh failed.");
      }
    }
    busy = false;
  }
  function request(revision?: number) {
    if (signal.aborted) return;
    pending = revision === undefined || pending === "resync" ? "resync" : Math.max(pending ?? 0, revision);
    if (busy) return;
    busy = true;
    queueMicrotask(drain);
  }
  const off = ctx.onNotification(({ topic, data }) => {
    if (topic !== "changed") return;
    const revision = data && typeof data === "object" && "revision" in data ? data.revision : undefined;
    request(
      typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 0 ? revision : undefined,
    );
  });
  const offResync = ctx.onResync(() => request());
  const resume = () => {
    if (!document.hidden) request();
  };
  document.addEventListener("visibilitychange", resume, { signal });
  window.addEventListener("focus", resume, { signal });
  window.addEventListener("pageshow", resume, { signal });
  signal.addEventListener(
    "abort",
    () => {
      off();
      offResync();
    },
    { once: true },
  );
}
