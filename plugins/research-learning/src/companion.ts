import type { State } from "./engine.ts";
import type { Evidence } from "./contracts.ts";
import type { plan } from "./planner.ts";
import { reviewed } from "./evidence.ts";
import { isDiscussion, normalizeLabel, type Turn } from "./dialogue.ts";

type Schedule = ReturnType<typeof plan>;
type Next = {
  id: string;
  op: "continue" | "probe" | "diagnostic" | Schedule["activities"][number]["op"];
  reason: string;
  turn?: string;
  advanced?: boolean;
  dimension?: string;
};

// A separate projection keeps conversational observations out of evidence replay.
// Both interfaces receive the same next step, including its reason and originating turn.
export function companion(s: State, now: string, schedule: Schedule, current: Evidence[]) {
  const { day, activities, map } = schedule;
  const latest = s.dialogue?.at(-1);
  const pending = latest && latest.answer === undefined ? latest : undefined;
  // The five-question opening diagnostic uses the plan's exact topic names.
  // Never infer placement from arbitrary lesson titles or counts.
  const diagnostic =
    latest &&
    !latest.imported &&
    !isDiscussion(latest.skill) &&
    latest.topic.match(/^Diagnostic ([1-5]) of 5$/);
  const placing = diagnostic && (pending || Number(diagnostic[1]) < 5);
  const answers = (s.dialogue ?? []).filter((t) => !t.imported && t.answer);
  const resolved = new Set(answers.map((t) => t.resolves).filter(Boolean));
  const gaps = answers
    .filter((t) => t.gap && !resolved.has(t.id))
    .reverse()
    .map((t) => ({ id: t.id, skill: t.skill, topic: t.topic, gap: t.gap! }));
  const allowed = (id: string) => !s.postponed.some((p) => p.id === id && p.day >= day);
  const checks = current.filter(reviewed);
  // Keep course skills and ungraded discussions in separate namespaces. A
  // discussion can have an open question before it has a single answer.
  const titles = new Map(map.map((u) => [u.id, u.title]));
  const grouped = new Map<string, Turn[]>();
  const discussionHelp = new Map<string, string>();
  for (const turn of s.dialogue ?? []) {
    if (turn.imported && turn !== pending) continue;
    if (isDiscussion(turn.skill)) {
      titles.set(turn.skill, turn.subject + " · " + turn.concept);
      // A hint followed by a skip still starts a new recall window.
      if (!turn.imported && (turn.feedbackAt || turn.assisted))
        discussionHelp.set(turn.skill, turn.feedbackAt ?? turn.answeredAt ?? turn.at);
    }
    if (turn.answer && !turn.imported) {
      const replies = grouped.get(turn.skill) ?? [];
      replies.push(turn);
      grouped.set(turn.skill, replies);
    }
  }
  const units = [...titles].map(([id, title]) => {
    const replies = grouped.get(id) ?? [];
    const recent = replies.at(-1);
    const custom = isDiscussion(id);
    const graded = custom ? [] : checks.filter((e) => e.skillId === id);
    const checkedAt = graded
      .filter((e) => e.dimension !== "implement" && e.dimension !== "design")
      .map((e) => e.occurredAt)
      .sort()
      .at(-1);
    const last = recent?.answeredAt ?? recent?.at;
    const help = custom
      ? discussionHelp.get(id)
      : (s.disclosures ?? [])
          .filter((d) => d.skill === id)
          .map((d) => d.at)
          .sort()
          .at(-1);
    const anchor = last && help && help > last ? help : last;
    // A conversation can prompt a delayed check. It never earns retention credit.
    const recallAt =
      !placing && !s.paused && allowed(id) && anchor && (!checkedAt || checkedAt < anchor)
        ? new Date(Date.parse(anchor) + 86_400_000).toISOString()
        : undefined;
    const context = pending?.skill === id ? pending : recent;
    return {
      id,
      title,
      subject: context?.subject,
      concept: context?.concept,
      topic: recent?.topic,
      last,
      recallAt,
      checks: graded.length,
      replies: replies.length,
      prompted: replies.filter((t) => t.assisted).length,
      feedback: replies.filter((t) => t.feedbackAt).length,
      confidence: recent?.confidence,
    };
  });
  const selected = s.discussionFocus && titles.has(s.discussionFocus) ? s.discussionFocus : s.focus;
  const active = units.find((u) => u.id === (pending?.skill ?? selected))!;
  const recall = units
    .filter((u) => u.recallAt && u.recallAt <= now)
    .sort((a, b) => a.recallAt!.localeCompare(b.recallAt!));
  const priority = activities[0];
  function next(): Next | null {
    if (!s.recommend) return null;
    if (placing && latest && allowed(latest.skill) && !pending)
      return {
        id: latest.skill,
        op: "diagnostic",
        reason:
          "Continue with diagnostic question " +
          (Number(diagnostic[1]) + 1) +
          " of 5. Feedback follows the last question.",
      };
    if (pending && allowed(pending.skill))
      return {
        id: pending.skill,
        op: "continue",
        turn: pending.id,
        reason: placing
          ? "Finish the five diagnostic questions before reviewing feedback."
          : pending.assisted
            ? "Try the next step in your own words. A hint is already recorded for this question."
            : "Explain your prediction before testing it. A fresh example will check whether it transfers.",
      };
    if (!isDiscussion(active.id) && priority && (priority.id === s.pin || priority.review)) return priority;
    const gap = gaps.find((g) => allowed(g.skill) && g.skill === active.id);
    if (gap)
      return {
        id: gap.skill,
        op: "probe",
        turn: gap.id,
        reason: "Try a different example to check the open question about your reasoning.",
      };
    // A general subject has no private question bank or automatic grader.
    // Revisit it in conversation without redirecting the tutor to an ML exercise.
    const due = recall.find((u) =>
      isDiscussion(active.id)
        ? isDiscussion(u.id) && normalizeLabel(u.subject!) === normalizeLabel(active.subject!)
        : !isDiscussion(u.id),
    );
    if (due && isDiscussion(due.id))
      return {
        id: due.id,
        op: "probe",
        turn: grouped.get(due.id)!.at(-1)!.id,
        reason: "Recall the idea on a fresh example without hints. This discussion is ungraded.",
      };
    if (isDiscussion(active.id)) {
      const prior = grouped.get(active.id)?.at(-1);
      if (!prior || !allowed(active.id)) return null;
      return {
        id: active.id,
        op: "probe",
        turn: prior.id,
        reason: "Apply the idea to a new example in your own words. This discussion is ungraded.",
      };
    }
    if (due)
      return {
        id: due.id,
        op: "review",
        reason: "It’s been at least a day since discussion. Try a fresh problem without hints.",
      };
    if (active.recallAt && !active.checks && !s.projects.some((p) => p.id === active.id))
      return {
        id: active.id,
        op: "review",
        reason: "Test the idea on a new problem without hints. Delayed recall comes later.",
      };
    if (
      !answers.length &&
      !pending &&
      (!latest || latest.imported) &&
      !s.evidence.length &&
      !s.projects.length &&
      !s.experiments.length &&
      !s.goal &&
      s.focus === "loss" &&
      allowed(s.focus) &&
      s.policy === "Socratic"
    )
      return {
        id: s.focus,
        op: "diagnostic",
        reason: "Start with a house price prediction to see which math to revisit.",
      };
    return priority ?? null;
  }
  return {
    active,
    topic: pending?.topic ?? active.topic,
    pending: pending?.id,
    at: pending?.at ?? active.last,
    units,
    gaps,
    next: next(),
    recallDue: recall.map((u) => u.id),
  };
}
