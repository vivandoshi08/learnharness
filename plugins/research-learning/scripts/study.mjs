// A project-local client. Never parse the private journal or load answer banks here.
import fs from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { checkNew, starterHash, fingerprint, prepare, readSource, openEditor } from "./editor.mjs";
import { concepts } from "../src/concepts.ts";
import { install } from "./obsidian-local.mjs";
import { sync } from "./sync.mjs";
import { acquire, instance, root, home } from "./profile.mjs";

const plugin = "research-learning";
async function withHost(fn) {
  process.chdir(root);
  const lease = acquire(process.argv.includes("--upgrade"));
  if (!lease) {
    if (process.argv.includes("--upgrade")) throw Error("Stop the running study app before upgrading.");
    if (!fs.existsSync(instance)) throw Error("A study operation is in progress. Read again shortly.");
    const { port, nonce } = JSON.parse(fs.readFileSync(instance, "utf8"));
    if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof nonce !== "string" || !nonce)
      throw Error("Invalid study launcher.");
    const call = async (input) => {
      const response = await fetch(`http://localhost:${port}/api/plugins/${plugin}/call`, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "study", input }),
        signal: AbortSignal.timeout(60000),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "Study request failed.");
      return body.result;
    };
    if ((await call({ op: "instance" })) !== nonce) throw Error("Unexpected server. Reopen the study app.");
    return fn(call);
  }
  let host;
  try {
    // config.ts captures the profile location on import, after acquiring the lease.
    const { getPluginHost } = await import("../../../src/server/plugins.ts");
    host = await getPluginHost();
    for (let wait = 0; wait < 150; wait++) {
      const p = host.list().find((p) => p.id === plugin);
      if (p?.status === "active") return await fn((input) => host.call(plugin, "study", input));
      if (!host.communityEnabled() || p?.status === "error") break;
      await delay(20);
    }
    throw Error("Research Learning is inactive. Check community plugins in the dedicated profile.");
  } finally {
    try {
      await host?.dispose();
    } finally {
      lease.close();
    }
  }
}

function summary(result, section, id) {
  const { revision, view: v, task, active } = result;
  // Keep independent checks isolated in every view, including history and progress.
  if (!v) return { revision, task, active };
  const turns = v.dialogue ?? [];
  const brief = ({ reference, ...turn }) => turn;
  // During a rolling upgrade, the previous app may still own the profile.
  const { next, active: unit, topic, gaps = [], recallDue } = v.companion ?? {};
  const base = { revision, focus: v.focus, feedback: v.feedback, recovery: v.recovery };
  switch (section) {
    case "progress":
      return {
        ...base,
        companion: v.companion,
        map: v.map,
        due: v.due,
        stats: v.stats,
        comparative: v.comparative,
      };
    case "notes": {
      const groups = concepts(turns.filter((t) => !t.imported));
      const project = (g) => ({
        subject: g.subject,
        concept: g.concept,
        id: g.turns.findLast((t) => t.answer)?.id,
        hasReference: !!g.reference,
      });
      if (!id) return { revision, notes: groups.map(project) };
      const group = groups.find((g) => g.turns.some((t) => t.id === id));
      if (!group) throw Error("Unknown local note. Read the note list first.");
      return {
        revision,
        ...project(group),
        reference: group.reference,
        takeaway: group.takeaway,
        gaps: group.openGaps.map((t) => t.gap),
        resolved: group.resolvedGaps.map(({ gap }) => gap.gap),
      };
    }
    case "history":
      return { ...base, dialogue: turns.slice(-20).map(brief) };
    case "evidence":
      return {
        ...base,
        evidence: v.current.filter((e) => e.skillId === v.focus).slice(-12),
        teach: v.teach?.filter((t) => t.skill === v.focus),
        assessments: v.assessment.slice(-3),
      };
    case "build":
      return {
        ...base,
        runner: v.runner,
        setup: v.setup,
        brief: v.brief,
        codeBrief: v.codeBrief,
        advancedBrief: v.advancedBrief,
        project: v.projects.find((p) => p.id === v.focus),
      };
    case "discover":
      return {
        ...base,
        discovery: v.discovery,
        experiments: v.experiments.filter((x) => x.skill === v.focus).slice(-3),
      };
    case "settings":
      return {
        ...base,
        recommend: v.recommend,
        paused: v.paused,
        runner: v.runner,
        history: v.history,
        threshold: String(v.threshold),
        target: String(v.target),
        policy: v.policy,
        zone: v.zone,
        offsets: v.offsets.join(","),
      };
    case "sources":
      return { ...base, sessions: result.sessions, graph: result.graph, links: v.links };
    case "all":
      return result;
    default:
      return {
        ...base,
        companion: v.companion && { topic, active: unit, next, gaps: gaps.slice(0, 4), recallDue },
        goal: v.goal,
        milestone: v.milestone,
        minutes: v.minutes,
        policy: v.policy,
        dialogue: turns.slice(-2).map(brief),
        turns: turns.length,
        activities: v.activities,
        due: v.due.length,
        saved: v.saved,
        units: v.map.map((u) => u.id),
        remainingExamFamilies: v.available,
      };
  }
}

async function main() {
  const installing = process.argv.includes("--install-vault");
  const text = installing || process.stdin.isTTY ? "" : fs.readFileSync(0, "utf8").trim();
  const { section = "today", ...input } = text ? JSON.parse(text) : { op: "read" };
  if (typeof input.op !== "string") throw Error("Specify an operation.");
  if (input.op !== "read" && !Number.isSafeInteger(input.revision))
    throw Error("Read first and include the displayed revision.");
  if (["design-review", "teach-review"].includes(input.op))
    throw Error("Use the human review form in the app. T3 cannot certify its own judgments.");
  // A deliberate attestation on operations that can carry a graded submission.
  // It protects against accidental use, not a dishonest local operator.
  if (
    ["answer", "next", "previous", "submit", "teach-submit", "commit", "run"].includes(input.op) &&
    input.relay !== "learner"
  )
    throw Error("Only relay the learner's own work. Include relay=learner.");
  const isEditor = input.op === "editor" || input.op === "read-file";
  const { editor } = input;
  delete input.editor;

  const mode = process.argv.includes("--restore-vault")
    ? "restore"
    : process.argv.includes("--vault")
      ? "on"
      : process.argv.includes("--no-vault")
        ? "off"
        : undefined;
  if (mode && input.op !== "read") throw Error("Change vault settings with a read.");
  const result = await withHost(async (call) => {
    if (!isEditor && input.sourceFile === undefined && editor === undefined) return call(input);
    const state = await call({ op: "read" });
    if (!state.view) throw Error("Finish or pause the active check before opening files.");
    if (state.revision !== input.revision)
      throw Error("The learner profile changed. Refresh before retrying.");
    const { sourceFile: name, revision } = input;
    if (editor !== undefined) {
      if (!editor || !["ask", "advance"].includes(input.op))
        throw Error("Attach the editor to a discussion question.");
      input.notebook = editor.name;
      checkNew(home, editor.name);
      input.starterHash = starterHash(editor.starter);
      if (input.sourceFile === undefined) return call(input);
    }
    if (input.op === "editor") {
      const pending = state.view.dialogue?.at(-1);
      let current = revision;
      if (input.id) {
        if (!pending || pending.id !== input.id || pending.imported || pending.answer !== undefined)
          throw Error("Choose the pending local question.");
        if (!pending.notebook) {
          if (input.reuse !== true) checkNew(home, name);
          else {
            readSource(home, name);
            if (typeof input.starter !== "string")
              throw Error("Include the original starter when attaching an existing file.");
          }
          current = (
            await call({
              op: "attach-file",
              id: pending.id,
              notebook: name,
              revision,
              starterHash: starterHash(input.starter),
            })
          ).revision;
        } else if (pending.notebook !== name) throw Error("A different file is attached to this turn.");
      }
      const pad = prepare(home, name, input.starter);
      return { revision: current, ...pad, opened: input.open !== false && openEditor(pad.path) };
    }
    const code = readSource(home, name);
    const fileVersion = fingerprint(code);
    if (input.op === "read-file") return { revision, sourceFile: name, code, fileVersion };
    if (input.fileVersion !== fileVersion) throw Error("Read the saved file again before relaying work.");
    if (input.relay !== "learner") throw Error("Only relay the learner's own file. Include relay=learner.");
    if (!code.trim()) throw Error("No work saved yet.");
    if (
      state.view.dialogue?.some(
        (t) => !t.imported && t.notebook === name && t.starterHash === starterHash(code),
      )
    )
      throw Error("Only the starter is saved. Wait for the learner’s work.");
    if (["reply", "advance"].includes(input.op)) {
      const pending = state.view.dialogue?.at(-1);
      if (!pending || pending.answer !== undefined || pending.id !== input.id || pending.imported)
        throw Error("Match a local pending discussion before saving a file response.");
      if (pending.notebook !== name) throw Error("Use this question’s attached notebook.");
      const fence = "`".repeat(Math.max(3, ...(code.match(/`+/g) ?? []).map((s) => s.length + 1)));
      const answer = name.endsWith(".py") ? fence + "python\n" + code + "\n" + fence : code;
      if (answer.length > 12000) throw Error("Use a Build draft for work over 12,000 characters.");
      return call({ ...input, answer });
    }
    if (!["save", "commit"].includes(input.op) || !name.endsWith(".py") || input.id !== state.view.focus)
      throw Error("Save a Python file to the current Build unit by id.");
    return call({ ...input, code });
  });
  const out =
    isEditor || ["native-plan", "export", "preview", "cancel"].includes(input.op)
      ? result
      : summary(result, section, input.id);
  if (editor && result.view) {
    const pad = prepare(home, editor.name, editor.starter);
    if (!pad.created)
      throw Error("Question saved but the notebook name was taken. Check the file before continuing.");
    out.editor = { ...pad, opened: editor.open !== false && openEditor(pad.path) };
  }
  if (result && typeof result.revision === "number" && ("view" in result || "task" in result)) {
    try {
      const report = sync(home, result, mode);
      if (report && result.view && out) out.vault = report;
      else if (mode && report) console.error("Vault setting saved. Active check remains private.");
    } catch (error) {
      if (mode) throw error;
      // The journal mutation already succeeded. Never replay the answer on a sync failure.
      console.error("Obsidian sync failed. The checkpoint is safe.", error.message);
      if (result.view && out) out.vault = { error: "Sync failed. Retry with a read." };
    }
  }
  if (installing) {
    if (!result.view || !out?.vault?.enabled) throw Error("Finish the active check first.");
    const { root } = install(home);
    console.log("Private vault", root);
    console.log("Learner Companion installed. Desktop launch is manual.");
    if (out.vault.conflicts.length) console.warn("Protected edited files", out.vault.conflicts);
    return;
  }
  process.stdout.write(JSON.stringify(out ?? null) + "\n");
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
