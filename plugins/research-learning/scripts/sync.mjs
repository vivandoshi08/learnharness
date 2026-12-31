import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { withVaultLock } from "./notes-io.mjs";
import { projectNotes } from "./vault.mjs";

const flag = (home) => path.join(home, "obsidian-v1");
function enabled(home) {
  const file = flag(home);
  if (!fs.existsSync(file)) return false;
  if (!fs.lstatSync(file).isFile() || fs.readFileSync(file, "utf8") !== "Learner")
    throw Error("Invalid sync configuration.");
  return true;
}

export function sync(home, result, mode) {
  const root = path.join(home, "Learner");
  if (mode === "off") {
    if (enabled(home))
      withVaultLock(root, (write) => {
        if (!enabled(home)) return;
        try {
          write([], { schema: 1, revision: result.revision, locked: true, disabled: true });
        } finally {
          fs.unlinkSync(flag(home));
        }
      });
    return { enabled: false };
  }
  if (mode === "restore" && !result.view) throw Error("Finish the active check first.");
  if (!enabled(home) && mode !== "on") return;
  const { notes, index, retired } = projectNotes(result);
  const generation =
    result.view &&
    createHash("sha256")
      .update(JSON.stringify([result.view.profile, result.view.purgeEpoch ?? 0]))
      .digest("hex");
  return withVaultLock(root, (write) => {
    if (!enabled(home)) {
      if (mode !== "on") return;
      // Persist the explicit opt-in before publishing any private Markdown
      // so an interrupted write is retried on the next checkpoint.
      fs.writeFileSync(flag(home), "Learner", { mode: 0o600, flag: "wx" });
    }
    const report = write(notes, index, { generation, retired, restore: mode === "restore" });
    return { enabled: true, root, locked: index.locked, ...report };
  });
}

// A running app can make changes without the T3 client. Observe journal mtime,
// never its contents. Re-read only the public snapshot via the leased server.
export function follow(home, port, nonce) {
  const journal = path.join(home, "profile/plugins/research-learning/data/journal.jsonl");
  const controller = new AbortController();
  const url = "http://localhost:" + port + "/api/plugins/research-learning/call";
  const call = async (op) => {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation: "study", input: { op } }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) throw Error("Study server unavailable.");
    return (await response.json()).result;
  };
  let running = false;
  let again = false;
  async function refresh() {
    if (controller.signal.aborted) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      if (!enabled(home)) return;
      if ((await call("instance")) !== nonce) throw Error("Unexpected server.");
      const result = await call("read");
      if (controller.signal.aborted || (again && result.view)) return;
      const report = sync(home, result);
      if (report?.conflicts.length) console.warn("Edited notes protected. Run study to see conflicts.");
    } catch (error) {
      if (!controller.signal.aborted) console.warn("Obsidian sync skipped. Retry from study.", error.message);
    } finally {
      running = false;
      if (again) {
        again = false;
        void refresh();
      }
    }
  }
  fs.watchFile(journal, { persistent: false, interval: 1200 }, refresh);
  const initial = setTimeout(refresh, 3500).unref();
  const periodic = setInterval(refresh, 15 * 60_000).unref();
  return () => {
    controller.abort();
    fs.unwatchFile(journal, refresh);
    clearTimeout(initial);
    clearInterval(periodic);
  };
}
