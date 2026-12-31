import { createHash, randomUUID } from "node:crypto";
import type { Evidence, Item, Help, Unit, Level, Verdict } from "./contracts.ts";
import { units, integrative, matches, tracks } from "./curricula.ts";
import { analytics, effective, isEvidence, localDay } from "./evidence.ts";
import { plan } from "./planner.ts";
import { companion } from "./companion.ts";
import { contradiction, policy, reasonGap, question } from "./policy.ts";
import { compare } from "./comparison.ts";
import { coachPreview } from "./coach.ts";
import { experiment } from "./lab.ts";
import { reviews } from "./review.ts";
import { restore } from "./portable.ts";
import { teach, type Teach } from "./teach.ts";
import { dialogue, eraseSubject, isDiscussion, type Turn } from "./dialogue.ts";
import { advancedBriefs, briefs, setup } from "../../../tools/research-runner/index.ts";
export const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const uid = () => randomUUID() as string;
export const unit = (id: string) => {
  const u = units.find((x) => x.id === id);
  if (!u) throw Error("Choose a course unit.");
  return u;
};
type Entry = { answer: string; thinking: string; confidence?: number };
type Task = {
  calls?: number;
  coachStatus?: string;
  id: string;
  mode: "learn" | "practice" | "assess";
  stage: "placement" | "guided" | "repair" | "review" | "exam" | "final";
  items: Item[];
  skills: string[];
  index: number;
  entries: Entry[];
  started: string;
  submittedAt?: string;
  status: "active" | "submitted";
  seal: string;
  help: Help;
  used: Help;
  failures: number;
  revealed: boolean;
  prompt: string;
  version: string;
};
type Revision = {
  at: string;
  code: string;
  plan: string;
  hash: string;
  help: boolean;
  result?: { status: string; output: string; durationMs: number; revision: string };
};
type Project = {
  id: string;
  plan: string;
  code: string;
  blocker: string;
  history: Revision[];
  help: boolean;
};
type Experiment = {
  id: string;
  skill: string;
  at: string;
  proposal: Record<string, string>;
  results: Record<string, string>[];
  hash: string;
};
export type State = {
  dialogue?: Turn[];
  discussionFocus?: string;
  purgeEpoch?: number;
  goals?: {
    id: string;
    goal: string;
    milestone: string;
    deadline: string;
    minutes: number;
    target: 4 | 5;
    application: string;
    pass: string;
  }[];
  interests?: string[];
  lab?: { id: string; at: string; steps: number }[];
  feedbackReviews?: { id: string; at: string; ratings: Record<string, string>; reason: string }[];
  teach?: Teach[];
  disclosures?: { skill: string; family: string; at: string; kind: string }[];
  recovery?: string;
  version: 1;
  revision: number;
  profile: string;
  focus: string;
  minutes: number;
  target: 4 | 5;
  zone: string;
  offsets: number[];
  goal: string;
  milestone: string;
  deadline: string;
  policy: "Socratic" | "Original" | "Independent";
  recommend: boolean;
  paused: boolean;
  runner: boolean;
  threshold: number;
  pin: string;
  postponed: { id: string; day: string }[];
  evidence: Evidence[];
  task: Task | null;
  saved: Task[];
  seen: string[];
  assessment: { at: string; id: string; status: string; results: string[]; seal: string }[];
  feedback: string;
  support: Record<string, Help>;
  projects: Project[];
  experiments: Experiment[];
  excluded: string[];
  history: boolean;
  attempts: { id: string; at: string; prompt: string; entry: Entry; policy: string; help: string[] }[];
  links: { skill: string; session: string; graph: string }[];
  comparisons: { at: string; design: string; outcome: string; skills: string }[];
};
export function fresh(): State {
  return {
    version: 1,
    revision: 0,
    profile: uid(),
    focus: "loss",
    minutes: 30,
    target: 4,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    offsets: [1, 3, 7, 14, 30],
    goal: "",
    milestone: "",
    deadline: "",
    policy: "Socratic",
    recommend: true,
    paused: false,
    runner: false,
    threshold: 2,
    pin: "",
    postponed: [],
    evidence: [],
    task: null,
    saved: [],
    seen: [],
    assessment: [],
    feedback: "",
    support: {},
    projects: [],
    experiments: [],
    excluded: [],
    history: false,
    attempts: [],
    links: [],
    comparisons: [],
  };
}
export type Input = Record<string, unknown> & { op: string };
export function field(c: Input, key: string, max = 4000, required = false) {
  const v = c[key] ?? "";
  if (typeof v !== "string" || v.length > max || (required && !v.trim()))
    throw Error("Check " + key + " (maximum " + max + " characters).");
  return v.trim();
}
function number(c: Input, key: string, min: number, max: number) {
  const n = Number(field(c, key, 16, true));
  if (!Number.isFinite(n) || n < min || n > max) throw Error("Check " + key);
  return n;
}
function entry(c: Input, required = true): Entry {
  const confidence = field(c, "confidence") ? { confidence: number(c, "confidence", 0, 100) / 100 } : {};
  return { answer: field(c, "answer", 2000, required), thinking: field(c, "thinking"), ...confidence };
}
export function disclose(s: State, skill: string, family: string, at: string, kind: string) {
  (s.disclosures ??= []).push({ skill, family, at, kind });
}
export function record(
  s: State,
  now: string,
  id: string,
  item: Item,
  mode: Evidence["mode"],
  verdict: Verdict,
  details: Partial<Evidence> = {},
) {
  const previous = s.evidence
    .filter((e) => e.skillId === id && !e.provisional && e.occurredAt <= now)
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const disclosures = s.disclosures?.filter((d) => d.skill === id && d.at <= now) ?? [];
  const exposed = disclosures.some((d) => d.family === item.family);
  const instructionAt = [
    previous.filter((e) => e.revealed || e.helpUsed !== 0).at(-1)?.occurredAt,
    disclosures.at(-1)?.at,
    previous[0]?.occurredAt,
    s.evidence.find((e) => e.skillId === id && e.helpUsed !== "unknown" && e.occurredAt <= now)?.occurredAt,
  ]
    .filter(Boolean)
    .sort()
    .at(-1);
  const e: Evidence = {
    version: 1,
    id: uid(),
    profileId: s.profile,
    courseId: id === "probability" ? "probability" : "transformers",
    skillId: id,
    dimension: item.dimension,
    graphRefs: s.links.filter((l) => l.skill === id && l.graph).map((l) => l.graph),
    source: { anchor: item.id },
    attemptId: uid(),
    itemId: item.id,
    familyId: item.family,
    occurredAt: now,
    mode,
    representation: item.representation,
    helpAllowed: 0,
    helpUsed: 0,
    revealed: false,
    uncued: true,
    delayed: !!instructionAt && Date.parse(now) - Date.parse(instructionAt) >= 86400000,
    ...(instructionAt ? { instructionAt } : {}),
    verdict,
    evaluator: "reference",
    rubricVersion: "bank-v1",
    policyVersion: policy,
    observations: [],
    level: 4,
    edge: !!item.edge,
    ...details,
  };
  if (exposed && e.helpUsed === 0) {
    e.helpUsed = 1;
    e.uncued = false;
    e.observations.push("Previously exposed family");
  }
  if (!isEvidence(e)) throw Error("Evidence failed verification.");
  s.evidence.push(e);
  return e;
}
function focus(s: State, id: string) {
  s.focus = unit(id).id;
  delete s.discussionFocus;
  const g = s.goals?.find((x) => x.id === id);
  if (s.goals?.length) {
    s.goal = g?.goal ?? "";
    s.milestone = g?.milestone ?? "";
    s.deadline = g?.deadline ?? "";
    if (g) {
      s.minutes = g.minutes;
      s.target = g.target;
    }
  }
}
function begin(s: State, now: string, stage: Task["stage"], items: Item[], skills: string[], help: Help) {
  const exam = ["exam", "final"].includes(stage);
  if (!items.length || items.length !== skills.length) throw Error("Missing check.");
  const id = uid();
  s.task = {
    id,
    mode: exam ? "assess" : stage === "guided" || stage === "review" ? "practice" : "learn",
    stage,
    items,
    skills,
    index: 0,
    entries: [],
    started: now,
    status: "active",
    seal: hash([items, skills, policy]),
    help,
    used: 0,
    failures: 0,
    revealed: false,
    prompt: "",
    version: policy,
  };
  s.feedback = "";
  if (exam) s.seen.push(...items.map((i) => i.family));
}
function practice(s: State, now: string, u: Unit, review = false) {
  const pool = review ? [...reviews(u.id), ...u.practice, u.transfer] : [...u.practice, u.transfer];
  const prior = s.evidence.filter((e) => e.skillId === u.id);
  const last = prior.at(-1);
  const d = plan(s, now).due.find((x) => x.skillId === u.id && x.dimension !== "implement")?.dimension;
  const options = pool.filter(
    (i) => i.family !== last?.familyId && !s.saved.some((t) => t.items.some((a) => a.family === i.family)),
  );
  if (!options.length) throw Error("Resume a saved question first.");
  options.sort(
    (a, b) =>
      Number(s.disclosures?.some((x) => x.family === a.family) ?? false) -
      Number(s.disclosures?.some((x) => x.family === b.family) ?? false),
  );
  const item =
    options.find((i) => (!review || i.dimension === d) && !prior.some((e) => e.itemId === i.id)) ??
    options.find((i) => i.dimension === d && !s.disclosures?.some((x) => x.family === i.family)) ??
    options[prior.length % options.length]!;
  const fade = prior.filter((e) => e.verdict === "pass" && !e.provisional).length >= 2;
  begin(
    s,
    now,
    review ? "review" : "guided",
    [item],
    [u.id],
    s.policy === "Independent" || review ? 0 : (s.support[u.id] ?? (fade ? 1 : 2)),
  );
}
function assess(s: State, now: string, u: Unit, final: boolean) {
  const list = final ? units.filter((x) => x.id !== "probability") : [u];
  const items: Item[] = [],
    skills: string[] = [];
  function take(bank: Item[], id: string) {
    const item = bank.find((i) => !s.seen.includes(i.family) && !items.some((j) => j.family === i.family));
    if (!item) throw Error("Fresh families exhausted. Choose practice or request an author review.");
    items.push(item);
    skills.push(id);
  }
  for (const x of list) {
    if (final) take(x.final ?? x.exam, x.id);
    else
      for (const d of x.required)
        take(
          x.exam.filter((i) => i.dimension === d),
          x.id,
        );
  }
  if (final) take(integrative, "integration");
  begin(s, now, final ? "final" : "exam", items, skills, 0);
}
function grade(s: State, t: Task, now: string) {
  if (t.status !== "submitted" || hash([t.items, t.skills, t.version]) !== t.seal)
    throw Error("Cannot verify sealed attempt.");
  const results: string[] = [];
  for (const [i, item] of t.items.entries()) {
    const a = t.entries[i]!,
      skill = t.skills[i]!;
    const verdict = !matches(item, a.answer)
      ? "fail"
      : skill === "loss" && reasonGap(a.thinking)
        ? "partial"
        : "pass";
    const e = record(s, t.submittedAt ?? t.started, skill, item, "assess", verdict, {
      attemptId: t.id,
      source: { anchor: t.id + "-" + i },
      ...(a.confidence !== undefined ? { confidence: a.confidence } : {}),
      observations: [item.explanation],
    });
    if (e.instructionAt && Date.parse(t.started) - Date.parse(e.instructionAt) < 86400000) e.delayed = false;
    s.attempts.push({
      id: e.id,
      at: e.occurredAt,
      entry: a,
      prompt: item.question,
      policy: t.version,
      help: [],
    });
    results.push(skill + " · " + verdict + " — " + item.explanation);
  }
  t.items.forEach((item, i) => disclose(s, t.skills[i]!, item.family, now, "graded reference"));
  s.assessment.push({ id: t.id, seal: t.seal, at: now, status: "graded", results });
  s.task = null;
  s.feedback = results.join("\n");
  if (t.stage === "final")
    s.feedback +=
      "\n" +
      (results.every((r) => r.includes(" · pass ")) &&
      plan(s, now)
        .map.slice(0, 7)
        .every((x) => x.ready)
        ? plan(s, now)
            .map.slice(0, 7)
            .every((m) =>
              m.states.some(
                (d) =>
                  d.dimension === "implement" && d.level !== null && d.level >= 4 && !d.pending && !d.repair,
              ),
            )
          ? "Course target demonstrated."
          : "Theory final passed. Independent project checks remain."
        : "Revisit missed checks and outstanding dimensions.");
}
function answer(s: State, t: Task, c: Input, now: string) {
  const a = entry(c),
    i = t.index,
    item = t.items[i]!,
    id = t.skills[i]!,
    u = unit(id);
  if (t.stage === "placement") {
    // Keep the whole diagnostic private even if the learner pauses, exports or opens Progress.
    t.entries[i] = a;
    if (++t.index < t.items.length) return;
    for (const [j, prompt] of t.items.entries()) {
      const response = t.entries[j]!;
      const gap = id === "loss" && reasonGap(response.thinking);
      const correct = matches(prompt, response.answer);
      const row = record(s, now, id, prompt, "learn", gap ? "partial" : correct ? "pass" : "fail", {
        provisional: true,
        level: correct && !gap ? 2 : 0,
        uncued: false,
        delayed: false,
        ...(response.confidence !== undefined ? { confidence: response.confidence } : {}),
        observations: gap ? ["Check for majority voting instead of summing signed gradients."] : [],
      });
      s.attempts.push({
        id: row.id,
        at: now,
        entry: response,
        prompt: prompt.question,
        policy: t.version,
        help: [],
      });
    }
    const misconception =
      id === "loss" &&
      s.evidence
        .slice(-t.items.length)
        .some((x) => x.observations.some((o) => o.includes("majority voting")));
    if (misconception)
      begin(
        s,
        now,
        "repair",
        contradiction,
        contradiction.map(() => id),
        4,
      );
    else s.task = null;
    s.feedback =
      "Placement complete · provisional only. " +
      s.evidence
        .slice(-t.items.length)
        .map((x, j) => "Q" + (j + 1) + " " + x.verdict)
        .join(" · ");
    return;
  }
  const gap = id === "loss" && t.stage !== "repair" && reasonGap(a.thinking);
  const correct =
    item.answer === "no" || item.answer === "decrease"
      ? a.answer.toLowerCase() === item.answer
      : matches(item, a.answer);
  const unreasoned = correct && t.mode === "learn" && t.stage === "guided" && !a.thinking;
  const verdict = gap || unreasoned ? "partial" : correct ? "pass" : "fail";

  const e = record(s, now, id, item, t.mode, verdict, {
    helpAllowed: t.help,
    helpUsed: t.used,
    revealed: t.revealed,
    uncued: !t.used && t.stage !== "repair",
    provisional: t.stage === "repair" || gap,
    level: t.stage === "repair" ? 2 : t.used ? 3 : 4,
    ...(a.confidence !== undefined ? { confidence: a.confidence } : {}),
    observations: gap ? ["Check for majority voting instead of summing signed gradients."] : [],
  });
  if (e.instructionAt && Date.parse(t.started) - Date.parse(e.instructionAt) < 86400000) e.delayed = false;
  s.attempts.push({
    id: e.id,
    at: now,
    prompt: item.question,
    entry: a,
    policy: t.version,
    help: t.prompt ? [t.prompt] : [],
  });
  t.entries[i] = a;
  if (unreasoned) {
    t.prompt = "Which step makes your result follow? Add it in Reasoning, or pause to work silently.";
    return;
  }
  if (gap) {
    begin(
      s,
      now,
      "repair",
      contradiction,
      contradiction.map(() => id),
      4,
    );
    s.feedback = "The number alone does not establish the rule.";
    return;
  }
  if (!correct && t.help >= 3 && ++t.failures < s.threshold) {
    disclose(s, id, item.family, now, "guided hint");
    t.used = Math.max(t.used, 2) as Help;
    t.prompt = t.failures === 1 ? item.hint : "Check one assumption against a limiting case.";
    s.feedback = "Check that step. " + item.hint;
    t.entries.splice(i, 1);
    return;
  }
  if (t.stage === "repair" && correct && ++t.index < t.items.length) {
    t.used = 0;
    t.prompt = "";
    t.failures = 0;
    s.feedback = "";
    return;
  }
  s.task = null;
  if (t.help >= 2) disclose(s, id, item.family, now, "worked explanation");
  if (!correct && t.help >= 3) {
    if (
      ![...u.practice, u.transfer].some(
        (x) =>
          x.family !== item.family && !s.saved.some((task) => task.items.some((q) => q.family === x.family)),
      )
    ) {
      s.feedback = item.explanation + " Resume a saved task to recheck.";
      return;
    }
    practice(s, now, u);
    s.task!.used = 2;
    s.task!.prompt = item.explanation;
  }
  s.feedback =
    (correct ? "Reference matched. " : "This result differs from the reference. ") +
    (t.help >= 2 ? item.explanation : "Review your assumptions or try a fresh check.");
}
export const proposalFields = [
  "assumptions",
  "priorKnowledge",
  "mechanism",
  "alternativeOrReason",
  "prediction",
  "confidence",
  "intervention",
  "controls",
  "falsification",
  "baseline",
  "dataset",
  "seed",
  "codeRevision",
];
export const resultFields = [
  "outcome",
  "results",
  "alternativeExplanation",
  "reflection",
  "nextQuestion",
  "privateNotes",
];
function pairs(keys: string[], c: Input) {
  return Object.fromEntries(keys.map((k) => [k, field(c, k, 4000, k !== "privateNotes")]));
}
export function projectFor(s: State) {
  let p = s.projects.find((x) => x.id === s.focus);
  if (!p) {
    p = { id: s.focus, code: "", plan: "", history: [], blocker: "", help: false };
    s.projects.push(p);
  }
  return p;
}
export function checkpoint(s: State, now: string) {
  const { task, saved, ...rest } = s;
  return {
    ...rest,
    summary: plan(s, now),
    unfinished: [task, ...saved].filter(Boolean).map((t) => ({ stage: t!.stage, started: t!.started })),
  };
}
export function preview(s: State, c: Input, now = new Date().toISOString()) {
  const data = JSON.parse(field(c, "data", 18_000_000, true));
  if (
    data?.version !== 1 ||
    !Array.isArray(data.evidence) ||
    !data.evidence.every(isEvidence) ||
    data.evidence.some((e: Evidence) => e.skillId !== "integration" && !units.some((u) => u.id === e.skillId))
  )
    throw Error("Unsupported checkpoint.");
  if (
    data.evidence.some(
      (e: Evidence) =>
        e.occurredAt > now || e.courseId !== (e.skillId === "probability" ? "probability" : "transformers"),
    )
  )
    throw Error("Check the course and device clock.");
  const existing = new Set(s.evidence.map((e) => e.id));
  const incoming: Evidence[] = data.evidence.filter(
    (e: Evidence) => !existing.has(e.id) && (!e.source.sessionId || !s.excluded.includes(e.source.sessionId)),
  );
  return { incoming, conflicts: data.evidence.length - incoming.length };
}
export function act(s: State, c: Input, now: string) {
  const t = s.task,
    op = c.op;
  if (!t && op.startsWith("teach-")) {
    if (op === "teach-start" && c.id) focus(s, field(c, "id"));
    return teach(s, c, now);
  }
  if (s.teach?.some((x) => x.status === "active")) throw Error("Finish or leave your teach-back first.");
  if (t?.mode === "assess") {
    if (op === "grade") return grade(s, t, now);
    if (t.status !== "active") throw Error("Submitted. Retry grading.");
    if (op === "leave") {
      s.assessment.push({ at: now, id: t.id, seal: t.seal, status: "abandoned", results: [] });
      s.task = null;
      s.feedback = "Left assessment. These families are retired.";
      return;
    }
    if (!["draft", "next", "previous", "submit"].includes(op))
      throw Error("Submit or leave before requesting help.");
    t.entries[t.index] = entry(c, op === "submit" || op === "next");
    if (op === "submit") {
      if (!t.items.every((_, i) => t.entries[i]?.answer)) throw Error("Answer each problem first.");
      t.status = "submitted";
      t.submittedAt = now;
    } else if (op !== "draft")
      t.index = Math.min(t.items.length - 1, Math.max(0, t.index + (op === "next" ? 1 : -1)));
    return;
  }
  if (t) {
    const item = t.items[t.index]!;
    if (op === "harder" || op === "easier") {
      if (t.stage === "placement" || t.stage === "review")
        throw Error("Pause placement or review before changing assistance.");
      t.help = Math.max(0, Math.min(4, t.help + (op === "easier" ? 1 : -1))) as Help;
      s.support[s.focus] = t.help;
      t.entries[t.index] = entry(c, false);
      return;
    }
    if (op === "answer") return answer(s, t, c, now);
    if (op === "draft") {
      t.entries[t.index] = entry(c, false);
      return;
    }
    if (op === "pause" || op === "skip") {
      if (op === "pause") {
        if (c.answer !== undefined) t.entries[t.index] = entry(c, false);
        s.saved.push(t);
      }
      s.task = null;
      s.feedback = op === "pause" ? "Saved. Resume from Today." : "Skipped without credit.";
      return;
    }
    if (op === "tell" || op === "hint") {
      if (t.stage === "placement" || t.stage === "review" || (t.help < 2 && op !== "tell"))
        throw Error("Leave this check before requesting help.");
      disclose(s, t.skills[t.index]!, item.family, now, op);
      if (c.answer !== undefined) t.entries[t.index] = entry(c, false);
      t.used = op === "tell" ? 4 : (Math.max(2, t.used) as Help);
      t.revealed ||= op === "tell";
      t.prompt = op === "tell" ? item.answer + " · " + item.explanation : item.hint;
      if (op === "tell") {
        record(s, now, t.skills[t.index]!, item, t.mode, "ungraded", {
          helpAllowed: t.help,
          helpUsed: 4,
          revealed: true,
          uncued: false,
          observations: ["Requested solution"],
        });
        s.feedback = t.prompt;
        s.task = null;
      }
      return;
    }
    throw Error("Pause the current item before switching.");
  }
  const id = field(c, "id", 512);
  const u = unit(s.focus);
  if (op !== "formalize") s.feedback = "";
  switch (op) {
    case "ask":
    case "reply":
    case "attach-file":
    case "formalize":
    case "advance":
    case "assist":
    case "close-question":
      dialogue(s, c, now);
      if (op === "ask" || op === "advance") {
        const skill = s.dialogue!.at(-1)!.skill;
        if (isDiscussion(skill)) s.discussionFocus = skill;
        else if (c.unit !== undefined) focus(s, skill);
        else delete s.discussionFocus;
      }
      return;
    case "erase-subject":
      return eraseSubject(s, c);
    case "focus":
      focus(s, id);
      return;
    case "interest": {
      unit(id);
      const interests = new Set(s.interests);
      if (interests.has(id)) interests.delete(id);
      else interests.add(id);
      s.interests = [...interests];
      return;
    }
    case "pin":
      s.pin = id ? unit(id).id : "";
      return;
    case "postpone":
      if (!isDiscussion(id) || !s.dialogue?.some((t) => !t.imported && t.skill === id)) unit(id);
      s.postponed.push({ id, day: localDay(now, s.zone) });
      return;
    case "resume": {
      const i = s.saved.findIndex((x) => x.id === id);
      if (i < 0) throw Error("No saved item.");
      s.task = s.saved.splice(i, 1)[0]!;
      focus(s, s.task.skills[0]!);
      return;
    }
    case "learn":
    case "practice":
    case "review":
    case "exam":
    case "final": {
      const x = id ? unit(id) : u;
      focus(s, x.id);
      if (op === "exam" || op === "final") return assess(s, now, x, op === "final");
      if (s.policy === "Original" && op !== "review") {
        s.feedback =
          "Open the native " +
          (op === "learn" ? "Teach" : "Practice") +
          " session picker. Use this brief: " +
          x.objective;
        return;
      }
      if (
        op === "learn" &&
        s.policy === "Socratic" &&
        !s.evidence.some(
          (e) => e.skillId === x.id && e.mode === "learn" && e.provisional && e.helpUsed !== "unknown",
        )
      ) {
        const prior = s.saved.findIndex((t) => t.stage === "placement" && t.skills[0] === x.id);
        if (prior >= 0) {
          s.task = s.saved.splice(prior, 1)[0]!;
          return;
        }
        return begin(
          s,
          now,
          "placement",
          x.diagnostic,
          x.diagnostic.map(() => x.id),
          0,
        );
      }
      practice(s, now, x, op === "review");
      if (op === "learn" && s.policy === "Socratic") {
        s.task!.help =
          s.support[x.id] ??
          (s.evidence.filter((e) => e.skillId === x.id && !e.provisional && e.verdict === "pass").length >= 2
            ? 2
            : 4);
        s.task!.mode = "learn";
      }
      return;
    }
    case "explain": {
      s.feedback = u.explanation;
      disclose(s, u.id, "general", now, "lesson");
      record(s, now, u.id, u.practice[0]!, "learn", "ungraded", {
        revealed: true,
        helpAllowed: 4,
        helpUsed: 4,
        uncued: false,
        observations: ["Read explanation"],
      });
      return;
    }
    case "reviewed": {
      const a = s.assessment.find((x) => x.id === id && x.status === "graded");
      if (a) a.status = "reviewed";
      return;
    }
    case "challenge":
    case "resolve": {
      const e = effective(s.evidence).find((x) => x.id === id);
      if (!e || (op === "resolve" && e.verdict !== "disputed")) throw Error("Refresh the evidence.");
      const verdict = op === "challenge" ? "disputed" : field(c, "verdict");
      if (!["pass", "partial", "fail", "disputed"].includes(verdict)) throw Error("Unknown verdict");
      if (op === "challenge" && e.verdict === "disputed") throw Error("Review the existing challenge.");
      const original = op === "challenge" ? e : s.evidence.find((x) => x.id === e.supersedes);
      if (!original) throw Error("Missing original judgment.");
      const note = field(c, "reason", 1500, true);
      // A learner's alternate judgment is part of the audit trail. It cannot
      // override an objective result or remove a regression.
      const changed = op === "resolve" && verdict !== original.verdict;
      s.evidence.push({
        ...original,
        id: uid(),
        supersedes: e.id,
        verdict: op === "challenge" ? "disputed" : original.verdict,
        observations: [
          now + " · " + (changed ? "Proposed " + verdict + " · original verdict retained. " : "") + note,
        ],
      });
      if (changed) s.feedback = "Your objection is recorded. The verified result stands until a fresh check.";
      return;
    }
    case "settings": {
      s.recommend = c.recommend === true;
      s.paused = c.paused === true;
      s.runner = c.runner === true;
      s.history = c.history === true;
      s.threshold = c.threshold === "3" ? 3 : 2;
      s.target = c.target === "5" ? 5 : 4;
      const goal = s.goals?.find((g) => g.id === s.focus);
      if (goal) goal.target = s.target;
      s.policy = c.policy === "Original" || c.policy === "Independent" ? c.policy : "Socratic";
      const zone = field(c, "zone", 80, true);
      localDay(now, zone);
      s.zone = zone;
      const offsets = field(c, "offsets", 100, true).split(",").map(Number);
      if (!offsets.every((n, i) => Number.isInteger(n) && n > (offsets[i - 1] ?? 0) && n <= 3650))
        throw Error("Enter increasing day offsets.");
      s.offsets = offsets;
      return;
    }
    case "plan":
      s.minutes = Math.floor(number(c, "minutes", 1, 720));
      s.goal = field(c, "goal");
      s.milestone = field(c, "milestone");
      s.deadline = field(c, "deadline", 10);
      if (s.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(s.deadline)) throw Error("Invalid date.");
      s.goals = [
        ...(s.goals ?? []).filter((g) => g.id !== u.id),
        {
          id: u.id,
          goal: s.goal,
          milestone: s.milestone,
          minutes: s.minutes,
          deadline: s.deadline,
          target: s.target,
          application: field(c, "application") || u.project,
          pass: field(c, "pass") || u.rubric,
        },
      ];
      return;
    case "support":
      if (c.help === "auto") {
        delete s.support[u.id];
        return;
      }
      s.support[u.id] = Math.round(number(c, "help", 0, 4)) as Help;
      return;
    case "build":
      focus(s, id || s.focus);
      projectFor(s);
      return;
    case "save":
    case "commit":
    case "critique":
    case "block": {
      const p = projectFor(s);
      p.plan = field(c, "plan", 4000, op !== "save");
      field(c, "code", 60000, op === "commit");
      // Preserve significant indentation and final newlines in submitted source.
      p.code = typeof c.code === "string" ? c.code : "";
      if (op === "block") {
        p.blocker = unit(field(c, "blocker")).id;
        focus(s, p.blocker);
        return;
      }
      if (op === "commit") {
        const digest = hash(p.code);
        const priorHelp = s.disclosures
          ?.filter(
            (x) =>
              x.skill === p.id &&
              ["comparison", "critique", "imported code", "dialogue help"].includes(x.kind),
          )
          .at(-1);
        const assisted = !!priorHelp && Date.parse(now) - Date.parse(priorHelp.at) < 86400000;
        p.help = assisted || p.history.some((r) => r.hash === digest && r.help);
        p.history.push({ at: now, plan: p.plan, code: p.code, hash: digest, help: p.help });
      }
      if (op === "critique") {
        if (!p.history.length || p.history.at(-1)?.hash !== hash(p.code))
          throw Error("Commit this revision first.");
        p.help = true;
        p.history.at(-1)!.help = true;
        disclose(s, p.id, "artifact-" + hash(p.code), now, "critique");
        s.feedback =
          u.rubric +
          "\n" +
          (!p.code.includes("def solve") ? "Check the entry point. " : "") +
          (!p.code.includes("return") ? "No return statement found. " : "") +
          "Which counterexample would expose a silent error?";
      }
      return;
    }
    case "return":
      focus(s, id);
      projectFor(s).blocker = "";
      return;
    case "scale": {
      const exp = s.experiments.find((x) => x.id === id && x.skill === "loss");
      if (!exp || hash(exp.proposal) !== exp.hash) throw Error("Commit a prediction first.");
      const steps = number(c, "steps", 2, 200);
      experiment(steps);
      (s.lab ??= []).push({ id, at: now, steps });
      disclose(s, "loss", "loss-scaling", now, "controlled experiment");
      return;
    }
    case "reflect":
    case "design-review": {
      const exp = s.experiments.find((x) => x.id === id);
      if (!exp?.results.length) throw Error("Record a result before reflection.");
      const ratings = pairs(
        ["assumptions", "falsifiability", "controls", "tradeOffs", "evidence", "revision"],
        { ...c, revision: c.revisionRating },
      );
      if (!Object.values(ratings).every((x) => ["missing", "partial", "supported"].includes(x)))
        throw Error("Complete each criterion.");
      const reason = field(c, "reason", 2000, true);
      if (op === "design-review") {
        const reviewer = field(c, "reviewer", 100, true);
        if (reason.length < 20)
          throw Error("Cite observations from the experiment in at least 20 characters.");
        const original = s.evidence.find(
          (e) => e.mode === "discover" && e.source.anchor === id && e.verdict === "ungraded",
        );
        if (!original || original.provisional || s.evidence.some((e) => e.supersedes === original.id))
          throw Error("This investigation is already reviewed or imported.");
        const verdict = Object.values(ratings).every((x) => x === "supported")
          ? "pass"
          : Object.values(ratings).some((x) => x === "missing")
            ? "fail"
            : "partial";
        s.evidence.push({
          ...original,
          id: uid(),
          supersedes: original.id,
          evaluator: "human",
          verdict,
          observations: [reviewer + " · " + reason.slice(0, 1500)],
        });
      }
      (s.feedbackReviews ??= []).push({ id, at: now, ratings, reason });
      return;
    }
    case "propose": {
      const proposal = pairs(proposalFields, c);
      number(c, "confidence", 0, 100);
      proposal.artifact = s.projects.find((p) => p.id === u.id)?.history.at(-1)?.hash ?? "manual";
      s.experiments.push({ id: uid(), skill: u.id, at: now, proposal, hash: hash(proposal), results: [] });
      return;
    }
    case "result": {
      const exp = s.experiments.find((x) => x.id === id);
      if (!exp || hash(exp.proposal) !== exp.hash) throw Error("Missing frozen prediction.");
      const result = pairs(resultFields, c);
      exp.results.push({ ...result, at: now });
      if (exp.results.length === 1) {
        disclose(s, exp.skill, "discovery", now, "comparison");
        const project = s.projects.find((p) => p.id === exp.skill);
        if (project) {
          project.help = true;
          const rev = project.history.at(-1);
          if (rev) rev.help = true;
        }
      }
      if (exp.results.length === 1)
        record(
          s,
          now,
          exp.skill,
          {
            ...unit(exp.skill).transfer,
            id: "investigation-" + id,
            family: "discovery-" + exp.skill,
            dimension: "design",
            representation: "empirical",
          },
          "discover",
          "ungraded",
          {
            source: { anchor: id, artifactId: exp.hash },
            helpAllowed: 1,
            observations: [result.outcome!.slice(0, 200)],
          },
        );
      return;
    }
    case "compare":
      s.comparisons.push({
        at: now,
        design: field(c, "design", 500, true),
        outcome: field(c, "outcome", 500, true),
        skills: field(c, "skills", 500, true),
      });
      return;
    case "unlink": {
      const graph = field(c, "graph"),
        skill = unit(field(c, "skill")).id;
      s.links = s.links.filter((l) => l.session !== id || l.graph !== graph || l.skill !== skill);
      if (!s.links.some((l) => l.skill === skill && l.graph === graph))
        for (const e of s.evidence)
          if (e.skillId === skill) e.graphRefs = e.graphRefs.filter((r) => r !== graph);
      return;
    }
    case "erase-unit": {
      if (c.confirm !== "ERASE") throw Error("Confirm removal.");
      unit(id);
      const erased = new Set(s.evidence.filter((e) => e.skillId === id).map((e) => e.id));
      const exams = new Set(s.evidence.filter((e) => e.skillId === id).map((e) => e.attemptId));
      const journals = new Set(s.experiments.filter((x) => x.skill === id).map((x) => x.id));
      s.evidence = s.evidence.filter((e) => !erased.has(e.id));
      s.assessment = s.assessment.filter((a) => !exams.has(a.id));
      s.attempts = s.attempts.filter((a) => !erased.has(a.id));
      s.links = s.links.filter((l) => l.skill !== id);
      s.projects = s.projects.filter((p) => p.id !== id);
      for (const p of s.projects) if (p.blocker === id) p.blocker = "";
      s.experiments = s.experiments.filter((x) => x.skill !== id);
      s.lab = s.lab?.filter((x) => !journals.has(x.id)) ?? [];
      s.feedbackReviews = s.feedbackReviews?.filter((x) => !journals.has(x.id)) ?? [];
      s.saved = s.saved.filter((x) => !x.skills.includes(id));
      s.teach = s.teach?.filter((x) => x.skill !== id) ?? [];
      if (s.dialogue) s.dialogue = s.dialogue.filter((x) => x.skill !== id);
      s.goals = s.goals?.filter((g) => g.id !== id) ?? [];
      s.interests = s.interests?.filter((x) => x !== id) ?? [];
      s.comparisons = s.comparisons.filter(
        (x) =>
          !x.skills
            .split(",")
            .map((k) => k.trim())
            .includes(id),
      );
      s.disclosures = s.disclosures?.filter((x) => x.skill !== id) ?? [];
      s.postponed = s.postponed.filter((x) => x.id !== id);
      if (s.pin === id) s.pin = "";
      if (s.focus === id) {
        s.goal = "";
        s.milestone = "";
        s.deadline = "";
      }
      delete s.support[id];
      s.purgeEpoch = (s.purgeEpoch ?? 0) + 1;
      return;
    }
    case "exclude":
      if (!id) throw Error("Choose a saved session.");
      s.excluded.push(id);
      s.links = s.links.filter((l) => l.session !== id);
      s.evidence = s.evidence.filter((e) => e.source.sessionId !== id);
      return;
    case "import": {
      const { incoming } = preview(s, c, now);
      const count = s.projects.length;
      restore(s, field(c, "data", 18_000_000, true), true, now);
      for (const p of s.projects.slice(count))
        disclose(s, p.id, "artifact-" + hash(p.code), now, "imported code");
      for (const e of incoming)
        s.evidence.push({ ...e, profileId: s.profile, provisional: true, helpUsed: "unknown" });
      s.feedback = "Imported as provisional evidence.";
      return;
    }
    case "purge":
      if (c.confirm !== "ERASE") throw Error("Type ERASE to confirm.");
      Object.assign(s, fresh(), { revision: s.revision });
      delete s.recovery;
      delete s.purgeEpoch;
      delete s.teach;
      delete s.dialogue;
      delete s.discussionFocus;
      delete s.disclosures;
      delete s.lab;
      delete s.feedbackReviews;
      delete s.goals;
      delete s.interests;
      return;
    default:
      throw Error("Unknown action.");
  }
}
export function present(s: State, now: string) {
  const t = s.task;
  const task = t
    ? {
        preview: coachPreview(s),
        calls: t.calls ?? 0,
        coachStatus: t.coachStatus ?? "",
        id: t.id,
        mode: t.mode,
        stage: t.stage,
        index: t.index,
        total: t.items.length,
        status: t.status,
        started: t.started,
        entry: t.entries[t.index] ?? { answer: "", thinking: "" },
        question: question(t.items[t.index]!.question),
        help: t.help,
        prompt: t.prompt,
      }
    : null;
  if (t) return { revision: s.revision, task };
  const active = s.teach?.find((x) => x.status === "active");
  if (active) return { revision: s.revision, task: null, active };
  const { task: privateTask, saved, seen, ...rest } = s;
  const schedule = plan(s, now);
  const current = effective(s.evidence);
  const u = unit(s.focus);
  return {
    revision: s.revision,
    task,
    view: {
      ...rest,
      comparative: compare(s),
      ...schedule,
      companion: companion(s, now, schedule, current),
      saved: saved.map((x) => ({ id: x.id, stage: x.stage, skill: x.skills[0] })),
      tracks,
      current,
      stats: analytics(s.evidence, s.assessment.filter((a) => a.status === "abandoned").length),
      available: u.exam.filter((i) => !seen.includes(i.family)).length,
      brief: u.project,
      advancedBrief: advancedBriefs[u.id] ?? "",
      codeBrief: briefs[u.id] ?? "",
      setup,
      discovery: u.discovery,
      experiments: s.experiments.map((e) => ({
        ...e,
        runs: s.lab?.filter((r) => r.id === e.id).map((r) => ({ ...r, results: experiment(r.steps) })) ?? [],
        reference: e.results.length ? unit(e.skill).reference : "",
        rubric: e.results.length ? unit(e.skill).rubric : "",
      })),
    },
  };
}
