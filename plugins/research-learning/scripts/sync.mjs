import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { writeVault } from "./notes-io.mjs";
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
  if (mode === "off") {
    if (enabled(home)) {
      try {
        writeVault(path.join(home, "Learner"), [], {
          schema: 1,
          revision: result.revision,
          locked: true,
          disabled: true,
        });
      } finally {
        fs.unlinkSync(flag(home));
      }
    }
    return { enabled: false };
  }
  if (mode === "restore" && !result.view) throw Error("Finish the active check first.");
  if (!enabled(home) && mode !== "on") return;
  const root = path.join(home, "Learner");
  const { notes, index } = projectNotes(result);
  const generation =
    result.view &&
    createHash("sha256")
      .update(JSON.stringify([result.view.profile, result.view.purgeEpoch ?? 0]))
      .digest("hex");
  const report = writeVault(root, notes, index, { generation, restore: mode === "restore" });
  if (mode === "on" && !enabled(home)) fs.writeFileSync(flag(home), "Learner", { mode: 0o600, flag: "wx" });
  return { enabled: true, root, locked: index.locked, ...report };
}

// A running app can make changes without the T3 client. Observe journal mtime,
// never its contents. Re-read only the public snapshot via the leased server.
export function follow(home, port, nonce) {
  const journal = path.join(home, "profile/plugins/research-learning/data/journal.jsonl");
  const url = "http://localhost:" + port + "/api/plugins/research-learning/call";
  const call = async (op) => {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation: "study", input: { op } }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error("Study server unavailable.");
    return (await response.json()).result;
  };
  let running = false;
  let again = false;
  async function refresh() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      if (!enabled(home)) return;
      if ((await call("instance")) !== nonce) throw Error("Unexpected server.");
      const result = await call("read");
      const report = sync(home, result);
      if (report?.conflicts.length) console.warn("Edited notes protected. Run study to see conflicts.");
    } catch (error) {
      console.warn("Obsidian sync skipped. Retry from study.", error.message);
    } finally {
      running = false;
      if (again) {
        again = false;
        void refresh();
      }
    }
  }
  fs.watchFile(journal, { persistent: false, interval: 1200 }, refresh);
  setTimeout(refresh, 3500).unref();
  setInterval(refresh, 15 * 60_000).unref();
}
