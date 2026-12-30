import { createHash } from "node:crypto";
import type { PluginBackendContext } from "learnharness-plugin-api";
import type { Input, State } from "./engine.ts";
import { units } from "./curricula.ts";
import { policy } from "./policy.ts";

// Only these authored prompts can be shown. The selector cannot create a new
// answer, assessment, tool request, instruction or follow-up turn.
const questions = {
  prediction: "What do you expect to happen before doing the calculation?",
  boundary: "Which limiting case would help you test your reasoning?",
  assumption: "Which assumption does your first step depend on?",
  representation: "How would you express the same relationship in another form?",
  contradiction: "What observation would contradict your current approach?",
};
const choices = Object.entries(questions)
  .map(([id, q]) => id + " — " + q)
  .join("\n");
const publicItems = units.flatMap((unit) =>
  [...unit.practice, unit.transfer].map((item) => ({
    skill: unit.id,
    id: item.id,
    family: item.family,
    question: item.question,
  })),
);

export function coachPreview(s: State): string {
  const t = s.task;
  if (
    !t ||
    t.stage !== "guided" ||
    (t.mode !== "learn" && t.mode !== "practice") ||
    t.status !== "active" ||
    (t.help !== 3 && t.help !== 4) ||
    t.revealed ||
    s.policy !== "Socratic" ||
    s.teach?.some((x) => x.status === "active")
  )
    return "";
  const item = t.items[t.index];
  const known = publicItems.find(
    (x) =>
      x.skill === t.skills[t.index] &&
      x.id === item?.id &&
      x.family === item.family &&
      x.question === item.question,
  );
  if (!known || known.question.length > 1000) return "";
  // Whitelisting replaces redaction. No user text, metadata, history or hidden
  // item fields enter the provider message, even when a draft exists.
  return (
    'Select one reasoning prompt for this exercise. Do not solve it. Return only a JSON object with one key, "choice", and one of these IDs as its string value.\n' +
    choices +
    "\nExercise: " +
    known.question
  );
}

type Result = { question: string; calls: number; status: string };
const fallback = (calls: number, why: string): Result => ({
  question: questions.assumption,
  calls,
  status: "Local · " + why,
});

// A strict lexical check also rejects duplicate JSON keys, which JSON.parse
// by itself would silently collapse to the last value.
function selection(raw: string) {
  if (raw.length > 96) return;
  const id = /^\s*\{\s*"choice"\s*:\s*"([a-z]+)"\s*\}\s*$/.exec(raw)?.[1];
  return id && Object.hasOwn(questions, id) ? questions[id as keyof typeof questions] : undefined;
}

async function bounded<T>(promise: Promise<T>, signal: AbortSignal) {
  let abort: () => void;
  const stopped = new Promise<never>((_, reject) => {
    abort = () => reject(new Error("Request stopped"));
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([promise, stopped]);
  } finally {
    signal.removeEventListener("abort", abort!);
  }
}

export function coach(ctx: PluginBackendContext) {
  const cache = new Map<string, string>();
  ctx.signal.addEventListener("abort", () => cache.clear(), { once: true });
  return async (s: State, c: Input, signal: AbortSignal): Promise<Result> => {
    const preview = coachPreview(s);
    if (!preview || c.op !== "coach" || preview !== c.preview)
      throw Error("Confirm the current coaching preview first.");
    const budget = c.budget;
    if (typeof budget !== "number" || !Number.isInteger(budget) || budget < 0 || budget > 2)
      throw Error("Choose a call limit from zero to two.");
    let calls = 0;
    const cancelled = () => ({ question: "", calls, status: "cancelled" });
    if (ctx.signal.aborted || signal.aborted) return cancelled();
    if (!budget) return fallback(0, "call limit reached");
    const owner = AbortSignal.any([signal, ctx.signal]);
    try {
      const catalog = await bounded(
        ctx.inference.catalog(),
        AbortSignal.any([owner, AbortSignal.timeout(5000)]),
      );
      if (owner.aborted) return cancelled();
      const slot = catalog.slots.cheap;
      if (
        !slot ||
        !catalog.providers.some((p) => p.id === slot.model.provider && p.keyPresent) ||
        !catalog.models.some((m) => m.provider === slot.model.provider && m.id === slot.model.id)
      )
        return fallback(0, "configure the Cheap model slot");
      const model = {
        provider: slot.model.provider,
        id: slot.model.id,
        ...(slot.thinkingLevel ? { thinkingLevel: slot.thinkingLevel } : {}),
      };
      const key = createHash("sha256")
        .update(JSON.stringify([s.profile, s.task!.id, policy, s.task!.version, model, preview]))
        .digest("hex");
      const cached = cache.get(key);
      if (cached) return { calls: 0, status: "cached", question: cached };
      while (calls < budget) {
        if (owner.aborted) return cancelled();
        const guard = AbortSignal.any([owner, AbortSignal.timeout(15000)]);
        const content = calls
          ? preview + "\nInvalid response format. Return one allowed choice and no other text."
          : preview;
        calls++;
        const result = await bounded(
          ctx.inference.complete({
            model,
            purpose: "user",
            signal: guard,
            context: { messages: [{ role: "user", content, timestamp: Date.now() }] },
            options: {
              maxTokens: 64,
              timeoutMs: 15000,
              maxRetries: 0,
              toolChoice: "none",
              cacheRetention: "none",
            },
          }),
          guard,
        );
        if (owner.aborted) return cancelled();
        if (guard.aborted || result.stopReason === "error" || result.stopReason === "aborted")
          return fallback(calls, "model unavailable");
        const part = result.content[0];
        if (result.stopReason !== "stop" || result.content.length !== 1 || part?.type !== "text") continue;
        const question = selection(part.text);
        if (!question) continue;
        if (cache.size >= 64) cache.delete(cache.keys().next().value!);
        cache.set(key, question);
        return { question, calls, status: "selected" };
      }
      return fallback(calls, "invalid model response");
    } catch {
      return owner.aborted ? cancelled() : fallback(calls, "model unavailable");
    }
  };
}
