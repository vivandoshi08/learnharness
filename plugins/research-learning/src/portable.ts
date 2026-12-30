import { units, integrative } from "./curricula.ts";
import { fresh, hash, proposalFields, resultFields, type State } from "./engine.ts";
import { isEvidence } from "./evidence.ts";
import { reviews } from "./review.ts";
import { contradiction } from "./policy.ts";
import { validDialogue } from "./dialogue.ts";

const fail = (): never => {
  throw Error("Invalid checkpoint. Check its version, fields and artifact digests.");
};
function requireField(ok: unknown): asserts ok {
  if (!ok) fail();
}
function record(value: unknown): Record<string, unknown> {
  requireField(
    value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype,
  );
  return value as Record<string, unknown>;
}
function list(value: unknown): unknown[] {
  requireField(Array.isArray(value));
  return value;
}
function text(value: unknown, limit = 4000) {
  requireField(typeof value === "string" && value.length <= limit);
  return value;
}
function number(value: unknown, min: number, max: number) {
  requireField(typeof value === "number" && Number.isInteger(value) && value >= min && value <= max);
  return value;
}
function skill(value: unknown) {
  const id = text(value, 128);
  requireField(units.some((u) => u.id === id));
  return id;
}
function timestamp(value: unknown) {
  const iso = text(value, 24);
  requireField(Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString() === iso);
  return iso;
}
function project(value: unknown): State["projects"][number] {
  const p = record(value);
  const history = list(p.history).map((entry) => {
    const r = record(entry),
      code = text(r.code, 60000);
    requireField(hash(code) === r.hash);
    // A checksum binds a revision to bytes, not to an author or a sandbox result.
    return { at: timestamp(r.at), code, plan: text(r.plan), hash: r.hash as string, help: true };
  });
  return {
    id: skill(p.id),
    code: text(p.code, 60000),
    plan: text(p.plan),
    blocker: p.blocker === "" ? "" : skill(p.blocker),
    help: true,
    history,
  };
}
function form(value: unknown, keys: string[]) {
  const fields = record(value);
  requireField(
    Object.keys(fields).length === keys.length && Object.keys(fields).every((k) => keys.includes(k)),
  );
  for (const k of keys) requireField(text(fields[k]).trim() !== "" || k === "privateNotes");
  return fields as Record<string, string>;
}
function experiment(value: unknown): State["experiments"][number] {
  const x = record(value),
    id = text(x.id, 128);
  requireField(/^[a-zA-Z0-9_-]+$/.test(id));
  const proposal = form(x.proposal, [...proposalFields, "artifact"]);
  const confidence = Number(proposal.confidence);
  requireField(confidence >= 0 && confidence <= 100 && hash(proposal) === x.hash);
  const results = list(x.results).map((entry) => {
    const r = form(entry, [...resultFields, "at"]);
    timestamp(r.at);
    return r;
  });
  return { id, at: timestamp(x.at), skill: skill(x.skill), proposal, hash: x.hash as string, results };
}

type Disclosure = NonNullable<State["disclosures"]>[number];
const kinds = new Set([
  "hint",
  "tell",
  "guided hint",
  "worked explanation",
  "coaching question",
  "dialogue help",
  "lesson",
  "graded reference",
  "controlled experiment",
  "comparison",
  "teach-back rubric",
  "imported rubric",
  "prior assistance",
  "imported code",
  "critique",
]);

// A portable record can restrict future independence but never grant credit.
// Keep a closed set of family identities, including non-question interventions.
function restrictions(s: State, data: Record<string, unknown>, now: string) {
  const families = new Map<string, Set<string>>();
  for (const u of units) {
    const items = [...u.diagnostic, ...u.practice, u.transfer, ...u.exam, ...u.final, ...reviews(u.id)];
    const ids = new Set([
      ...items.map((i) => i.family),
      "general",
      "discovery",
      "discovery-" + u.id,
      "build-" + u.id,
      "transfer-" + u.id,
    ]);
    if (u.id === "loss") for (const item of contradiction) ids.add(item.family);
    for (const axis of ["derive", "transfer"])
      for (const n of [0, 1, 2]) ids.add(["teach-v1", u.id, axis, n].join("-"));
    families.set(u.id, ids);
  }
  families.set("integration", new Set(integrative.map((i) => i.family)));
  requireField(!("courseId" in data) || data.courseId === "transformers" || data.courseId === "probability");
  const until = Date.parse(now);
  function check(id: string, family: string, at: string, course?: unknown) {
    const expected = id === "probability" ? "probability" : "transformers";
    requireField(
      (course === undefined || course === expected) &&
        (data.courseId === undefined || data.courseId === expected),
    );
    const artifact = id !== "integration" && families.has(id) && /^artifact-[a-f0-9]{64}$/.test(family);
    requireField((artifact || families.get(id)?.has(family)) && Date.parse(at) <= until);
  }
  const merged = [...(s.disclosures ?? [])];
  const key = (d: Disclosure) => JSON.stringify([d.skill, d.family, d.at, d.kind]);
  const seen = new Set(merged.map(key));
  const familyKey = (d: Disclosure) => JSON.stringify([d.skill, d.family]);
  const covered = new Map<string, string>();
  for (const d of merged) if ((covered.get(familyKey(d)) ?? "") < d.at) covered.set(familyKey(d), d.at);
  function add(d: Disclosure) {
    if (!seen.has(key(d))) merged.push(d);
    seen.add(key(d));
    if ((covered.get(familyKey(d)) ?? "") < d.at) covered.set(familyKey(d), d.at);
  }
  for (const value of list(data.disclosures === undefined ? [] : data.disclosures)) {
    const d = record(value);
    requireField(Object.keys(d).every((k) => ["skill", "family", "kind", "at", "courseId"].includes(k)));
    const id = text(d.skill, 128),
      family = text(d.family, 512),
      at = timestamp(d.at),
      kind = text(d.kind, 64);
    requireField(kinds.has(kind));
    check(id, family, at, d.courseId);
    // Only a local rubric disclosed immediately after its own committed answer
    // gets the same-attempt exception in teach.ts.
    add({ skill: id, family, at, kind: kind === "teach-back rubric" ? "imported rubric" : kind });
  }
  // Older exports may lack a ledger. Recover the most recent assisted event
  // for each missing family without copying any learner text or grade.
  const missing = new Map<string, Disclosure>();
  for (const e of list(data.evidence)) {
    requireField(isEvidence(e));
    check(e.skillId, e.familyId, e.occurredAt, e.courseId);
    if (e.source.sessionId && s.excluded.includes(e.source.sessionId)) continue;
    if (!e.revealed && (e.helpUsed === 0 || e.helpUsed === "unknown")) continue;
    const d = {
      skill: e.skillId,
      family: e.familyId,
      at: new Date(e.occurredAt).toISOString(),
      kind: "prior assistance",
    };
    const k = familyKey(d);
    if ((covered.get(k) ?? "") < d.at && (missing.get(k)?.at ?? "") < d.at) missing.set(k, d);
  }
  return merged.concat([...missing.values()]).sort((a, b) => a.at.localeCompare(b.at));
}

// Checkpoints are data only. Do not import provider access, runner opt-in,
// original profile IDs, session data, drafts, secrets, answer keys or verdicts.
export function restore(
  s: State,
  raw: string,
  apply: boolean,
  now = new Date().toISOString(),
): { projects: number; experiments: number; conflicts: number; dialogue?: number } {
  requireField(!s.task && typeof raw === "string" && raw.length <= 18_000_000);
  const data = record(JSON.parse(raw));
  requireField(data.version === 1 && !("task" in data) && !("saved" in data));
  // Reject common credential markers after decoding JSON escapes. No pattern
  // detects every possible secret, so arbitrary fields are never copied over.
  if (
    /Bearer\s+[\w.~-]{16,}|(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(
      JSON.stringify(data),
    )
  )
    throw Error("Remove credentials before restoring this checkpoint.");

  const disclosures = restrictions(s, data, now);
  const defaults = fresh();
  const patch: Partial<State> = {};
  let conflicts = 0;
  const incoming = data.dialogue === undefined ? [] : data.dialogue;
  requireField(
    validDialogue(incoming) && incoming.every((t) => (t.feedbackAt ?? t.answeredAt ?? t.at) <= now),
  );
  const local = s.dialogue ?? [];
  const pending = local.length > 0 && local.at(-1)?.answer === undefined;
  const prior = new Set(local.map((t) => t.id));
  const turns = incoming
    .filter((t) => {
      if (prior.has(t.id) || (pending && t.answer === undefined)) {
        conflicts++;
        return false;
      }
      return true;
    })
    .map((t) => ({ ...t, imported: true as const }));
  // An imported resolution can only close an imported observation. Preserve
  // the answer even if its source was skipped as a duplicate during this merge.
  const incomingIds = new Set(turns.map((t) => t.id));
  for (const t of turns) {
    if (t.resolves && !incomingIds.has(t.resolves)) {
      delete t.resolves;
      conflicts++;
    }
  }
  // Keep any local question last and open. Restored prose stays ungraded.
  if (turns.length)
    patch.dialogue = pending ? [...local.slice(0, -1), ...turns, local.at(-1)!] : [...local, ...turns];
  if (patch.dialogue) requireField(validDialogue(patch.dialogue));
  const families = new Set(
    [...units.flatMap((u) => [...u.exam, ...(u.final ?? [])]), ...integrative].map((i) => i.family),
  );
  const seen = new Set(s.seen);
  for (const entry of list(data.seen ?? [])) {
    const family = text(entry, 512);
    requireField(families.has(family));
    seen.add(family);
  }
  const ids = new Set(s.projects.map((p) => p.id));
  const projects = list(data.projects ?? [])
    .map(project)
    .filter((p) => {
      if (ids.has(p.id)) {
        conflicts++;
        return false;
      }
      ids.add(p.id);
      return true;
    });
  const journals = new Set(s.experiments.map((x) => x.id));
  const experiments = list(data.experiments ?? [])
    .map(experiment)
    .filter((x) => {
      if (journals.has(x.id)) {
        conflicts++;
        return false;
      }
      journals.add(x.id);
      return true;
    });
  const restored = new Set(experiments.map((x) => x.id));
  const lab = list(data.lab ?? [])
    .map((raw) => {
      const x = record(raw);
      return { id: text(x.id, 128), at: timestamp(x.at), steps: number(x.steps, 2, 200) };
    })
    .filter((x) => restored.has(x.id));
  const feedbackReviews = list(data.feedbackReviews ?? [])
    .map((raw) => {
      const x = record(raw),
        ratings = form(x.ratings, [
          "assumptions",
          "falsifiability",
          "controls",
          "tradeOffs",
          "evidence",
          "revision",
        ]);
      requireField(Object.values(ratings).every((v) => ["missing", "partial", "supported"].includes(v)));
      return { id: text(x.id, 128), at: timestamp(x.at), reason: text(x.reason, 2000), ratings };
    })
    .filter((x) => restored.has(x.id));
  const interests = list(data.interests ?? []).map(skill);
  const goals = list(data.goals ?? []).map((raw) => {
    const g = record(raw),
      deadline = text(g.deadline, 10);
    if (deadline) timestamp(deadline + "T00:00:00.000Z");
    return {
      id: skill(g.id),
      goal: text(g.goal),
      milestone: text(g.milestone),
      deadline,
      application: text(g.application),
      pass: text(g.pass),
      minutes: number(g.minutes, 1, 720),
      target: number(g.target, 4, 5) as 4 | 5,
    };
  });
  const support = { ...s.support };
  for (const [id, value] of Object.entries(record(data.support ?? {}))) {
    const n = number(value, 0, 4) as State["support"][string];
    if (Object.hasOwn(support, skill(id)) && support[id] !== n) conflicts++;
    else support[id] = n;
  }
  if (data.focus !== undefined) skill(data.focus);
  if (data.pin !== undefined && data.pin !== "") skill(data.pin);
  for (const field of ["goal", "milestone"] as const) if (data[field] !== undefined) text(data[field]);
  if (data.deadline !== undefined && data.deadline !== "") {
    const day = text(data.deadline, 10);
    timestamp(day + "T00:00:00.000Z");
  }
  if (data.minutes !== undefined) number(data.minutes, 1, 720);
  if (data.target !== undefined) number(data.target, 4, 5);
  if (data.threshold !== undefined) number(data.threshold, 2, 3);
  for (const field of ["paused", "recommend"])
    if (data[field] !== undefined) requireField(typeof data[field] === "boolean");
  if (data.policy !== undefined)
    requireField(["Original", "Independent", "Socratic"].includes(text(data.policy)));
  if (data.zone !== undefined) new Intl.DateTimeFormat("en", { timeZone: text(data.zone, 80) });
  if (data.offsets !== undefined) {
    const offsets = list(data.offsets);
    requireField(offsets.length > 0 && offsets.length <= 100);
    let last = 0;
    for (const n of offsets) last = number(n, last + 1, 3650);
  }
  // Preserve related goal fields together. Do not combine a local objective
  // with an unrelated imported milestone, deadline or time allocation.
  for (const group of [
    ["goal", "milestone", "deadline", "minutes", "target", "focus", "pin"],
    ["zone"],
    ["offsets"],
    ["policy"],
    ["threshold"],
    ["paused"],
    ["recommend"],
  ] as const) {
    const changed = group.filter(
      (key) => data[key] !== undefined && JSON.stringify(data[key]) !== JSON.stringify(s[key]),
    );
    if (!changed.length) continue;
    if (group.some((key) => JSON.stringify(s[key]) !== JSON.stringify(defaults[key]))) {
      conflicts++;
      continue;
    }
    for (const key of changed) Object.assign(patch, { [key]: data[key] });
  }
  if (apply) {
    Object.assign(s, patch, {
      ...(disclosures.length ? { disclosures } : {}),
      ...(lab.length ? { lab: [...(s.lab ?? []), ...lab] } : {}),
      ...(feedbackReviews.length
        ? { feedbackReviews: [...(s.feedbackReviews ?? []), ...feedbackReviews] }
        : {}),
      ...(interests.length ? { interests: [...new Set([...(s.interests ?? []), ...interests])] } : {}),
      ...(goals.length
        ? { goals: [...(s.goals ?? []), ...goals.filter((g) => !s.goals?.some((l) => l.id === g.id))] }
        : {}),
      support,
      seen: [...seen],
      projects: s.projects.concat(projects),
      experiments: s.experiments.concat(experiments),
    });
  }
  return {
    projects: projects.length,
    experiments: experiments.length,
    conflicts,
    ...(turns.length ? { dialogue: turns.length } : {}),
  };
}
