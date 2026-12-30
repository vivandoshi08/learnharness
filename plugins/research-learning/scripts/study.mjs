// A project-local client. Never parse the private journal or load answer banks here.
import fs from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { acquire, instance, root } from "./profile.mjs";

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

function summary(result, section) {
  const { revision, view: v, task, active } = result;
  // Keep independent checks isolated in every view, including history and progress.
  if (!v) return { revision, task, active };
  const turns = v.dialogue ?? [];
  const base = { revision, focus: v.focus, feedback: v.feedback, recovery: v.recovery };
  switch (section) {
    case "progress":
      return { ...base, map: v.map, due: v.due, stats: v.stats, comparative: v.comparative };
    case "history":
      return { ...base, dialogue: turns.slice(-20) };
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
        goal: v.goal,
        milestone: v.milestone,
        minutes: v.minutes,
        policy: v.policy,
        dialogue: turns.slice(-2),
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
  const text = process.stdin.isTTY ? "" : fs.readFileSync(0, "utf8").trim();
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
  const result = await withHost((call) => call(input));
  const out = ["native-plan", "export", "preview", "cancel"].includes(input.op)
    ? result
    : summary(result, section);
  process.stdout.write(JSON.stringify(out ?? null) + "\n");
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
