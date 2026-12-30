import type { PluginBackendContext } from "learnharness-plugin-api";
import { coach, coachPreview } from "./coach.ts";
import {
  act,
  disclose,
  checkpoint,
  field,
  hash,
  present,
  preview,
  projectFor,
  record,
  unit,
  type Input,
  type State,
} from "./engine.ts";
import { transact } from "./storage.ts";
import { restore } from "./portable.ts";
import { prompts } from "./policy.ts";
import { run, recover } from "../../../tools/research-runner/index.ts";

function sources(ctx: PluginBackendContext, s: State) {
  if (!s.history || s.task || s.teach?.some((x) => x.status === "active")) return { sessions: [], graph: [] };
  const sessions = ctx.learning
    .listSessions()
    .filter((x) => !s.excluded.includes(x.id))
    .map((x) => ({
      id: x.id,
      title: x.title,
      status: x.busy
        ? "busy"
        : x.compacting
          ? "compacting"
          : !["teach", "practice"].includes(x.kind ?? "teach")
            ? "unsupported"
            : "settled",
    }));
  const graph = ctx.learning.graph().propositions.map((x) => ({ id: x.id, title: x.name }));
  return { sessions, graph };
}
function snapshot(ctx: PluginBackendContext, s: State, now: string) {
  const result = present(s, now);
  return { ...result, ...(result.view ? sources(ctx, s) : { sessions: [], graph: [] }) };
}
export type Snapshot = ReturnType<typeof snapshot>;
export function activate(ctx: PluginBackendContext) {
  ctx.registerSessionKind({
    id: "socratic",
    label: "Socratic",
    record: "graph",
    prompts: { prober: prompts.prober, teacher: prompts.teacher },
  });
  ctx.registerSessionKind({
    id: "reconstruction",
    label: "Reconstruction",
    shape: "practice",
    prompts: { practice: prompts.practice },
  });
  let running: AbortController | undefined;
  const selectPrompt = coach(ctx);
  // Emit after durable publication only. The shared events channel must never
  // carry a learner's answers, prompts, source code or check results.
  function changed<T extends { revision: number }>(result: T) {
    ctx.events.emit("changed", { revision: result.revision });
    return result;
  }
  void transact(ctx.storage, (s) => s.runner, false)
    .then((enabled) => (enabled ? recover() : undefined))
    .catch(() => {});
  ctx.handle("study", async (input) => {
    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input) ||
      JSON.stringify(input).length > 24_000_000
    )
      throw Error("Invalid request.");
    const c = input as Input,
      op = field(c, "op", 40, true),
      now = new Date().toISOString();
    // Verify the dedicated launcher before sending any learner text over loopback.
    if (op === "instance") return process.env.LH_STUDY_INSTANCE ?? "";
    if (op === "native-plan")
      return transact(
        ctx.storage,
        (s) => {
          if (!s.history || s.task || s.teach?.some((x) => x.status === "active")) return [];
          const session = field(c, "session", 250, true);
          if (s.excluded.includes(session)) return [];
          const info = ctx.learning.listSessions().find((x) => x.id === session);
          if (!info || info.busy || info.compacting) return [];
          const tree = ctx.learning.getSession(session)?.tree;
          return tree?.nodes.map((n) => n.title) ?? [];
        },
        false,
      );
    if (op === "read") return transact(ctx.storage, (s) => snapshot(ctx, s, now), false);
    if (typeof c.revision !== "number" || !Number.isSafeInteger(c.revision))
      throw Error("Refresh this page.");
    const expected = c.revision;
    if (op === "cancel") {
      running?.abort();
      return;
    }
    if (op === "export" || op === "preview")
      return transact(
        ctx.storage,
        (s) => {
          if (s.task || s.teach?.some((x) => x.status === "active")) throw Error("Finish or pause first.");
          if (op === "export") return checkpoint(s, now);
          const { incoming, conflicts } = preview(s, c, now);
          const info = restore(s, field(c, "data", 18_000_000, true), false, now);
          return { ...info, count: incoming.length, conflicts: conflicts + info.conflicts };
        },
        false,
        expected,
      );
    if (op === "coach") {
      if (running) throw Error("A check is already running.");
      const controller = (running = new AbortController());
      try {
        // Reserve before dispatch. A crash can consume the allowance, never duplicate it.
        const budget = c.budget;
        if (typeof budget !== "number" || !Number.isInteger(budget) || budget < 0 || budget > 2)
          throw Error("Invalid allowance.");
        const state = await transact(
          ctx.storage,
          (s) => {
            const t = s.task;
            if (!t || !c.preview || coachPreview(s) !== c.preview || budget + (t.calls ?? 0) > 2)
              throw Error("Refresh and confirm your call allowance.");
            t.calls = (t.calls ?? 0) + budget;
            act(s, { ...c, op: "draft" }, now);
            return s;
          },
          true,
          expected,
        );
        changed(state);
        const response = await selectPrompt(state, c, controller.signal);
        const snapshotAfterCoach = await transact(
          ctx.storage,
          (s) => {
            const t = s.task!;
            t.calls = (t.calls ?? 0) - budget + response.calls;
            t.coachStatus = response.status;
            if (response.question) {
              t.prompt = response.question;
              t.used = Math.max(t.used, 2) as 2 | 3 | 4;
              disclose(s, s.focus, t.items[t.index]!.family, now, "coaching question");
            }
            return snapshot(ctx, s, now);
          },
          true,
          expected + 1,
        );
        return changed(snapshotAfterCoach);
      } finally {
        running = undefined;
      }
    }
    if (op === "run") {
      if (running) throw Error("A check is already running.");
      const controller = (running = new AbortController());
      try {
        const { code, id } = await transact(
          ctx.storage,
          (s) => {
            const rev = projectFor(s).history.at(-1);
            if (
              !s.runner ||
              s.task ||
              s.teach?.some((x) => x.status === "active") ||
              !rev ||
              rev.hash !== hash(rev.code)
            )
              throw Error("Enable isolation and commit your source first.");
            return { code: rev.code, id: s.focus };
          },
          false,
          expected,
        );
        const signal = AbortSignal.any([ctx.signal, controller.signal]);
        await recover();
        const advanced = c.advanced === true;
        const result = await run(id, code, signal, advanced);
        const family = (advanced ? "transfer-" : "build-") + id;
        const snapshotAfterRun = await transact(
          ctx.storage,
          (s) => {
            const p = projectFor(s),
              rev = p.history.at(-1)!;
            if (advanced) result.output = "Transfer · " + result.output;
            if (rev.result) p.history.push({ ...rev, at: now, result });
            else rev.result = result;
            if (result.status === "pass" || result.status === "fail")
              record(
                s,
                rev.at,
                id,
                { ...unit(id).transfer, id: family, family, dimension: "implement", representation: "code" },
                "build",
                result.status,
                {
                  evaluator: "test",
                  source: { anchor: rev.hash, artifactId: rev.hash },
                  attemptId: rev.hash,
                  helpAllowed: 1,
                  helpUsed: rev.help ? 1 : 0,
                  uncued: !rev.help,
                  rubricVersion: result.revision,
                  observations: [result.status + " in " + result.durationMs + " ms"],
                },
              );
            return snapshot(ctx, s, now);
          },
          true,
          expected,
        );
        return changed(snapshotAfterRun);
      } finally {
        running = undefined;
      }
    }
    const result = await transact(
      ctx.storage,
      (s) => {
        if (op === "link") {
          const { sessions, graph } = sources(ctx, s),
            session = field(c, "session"),
            ref = field(c, "graph");
          const row = sessions.find((x) => x.id === session);
          if (!row || row.status !== "settled" || (ref && !graph.some((g) => g.id === ref)))
            throw Error("Select an available settled source.");
          const chat = ctx.learning.getSession(session);
          if (!chat || (chat.version ?? 1) !== 1) throw Error("Unsupported or missing source.");
          if (!s.links.some((x) => x.session === session && x.graph === ref && x.skill === s.focus))
            s.links.push({ skill: s.focus, session, graph: ref });
        } else act(s, c, now);
        return snapshot(ctx, s, now);
      },
      true,
      expected,
    );
    return op === "draft" ? result : changed(result);
  });
  return () => {
    running?.abort();
  };
}
