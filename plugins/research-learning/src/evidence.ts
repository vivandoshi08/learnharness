import type { Dimension, Evidence, Level } from "./contracts.ts";

const DAY = 86_400_000;
const fields = new Set([
  "version",
  "id",
  "profileId",
  "courseId",
  "skillId",
  "dimension",
  "graphRefs",
  "source",
  "attemptId",
  "itemId",
  "familyId",
  "occurredAt",
  "mode",
  "representation",
  "helpAllowed",
  "helpUsed",
  "revealed",
  "uncued",
  "delayed",
  "confidence",
  "verdict",
  "evaluator",
  "rubricVersion",
  "policyVersion",
  "observations",
  "supersedes",
  "level",
  "edge",
  "teachBack",
  "provisional",
  "instructionAt",
]);
const dimensions = ["explain", "derive", "implement", "transfer", "retain", "design", "judge"];
const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const id = (v: unknown) => typeof v === "string" && v.length <= 512 && !!v.trim();
const oneOf = (v: unknown, allowed: string[]) => typeof v === "string" && allowed.includes(v);
const integer = (v: unknown, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
function utc(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(v)) return false;
  return (
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString() === (v.length === 20 ? v.slice(0, -1) + ".000Z" : v)
  );
}

/** For JSON input. Reject unknown fields to avoid including arbitrary payloads in checkpoints. */
export function isEvidence(v: unknown): v is Evidence {
  if (!object(v) || v.version !== 1 || !Object.keys(v).every((k) => fields.has(k))) return false;
  const s = v.source;
  return (
    [
      v.id,
      v.profileId,
      v.courseId,
      v.skillId,
      v.attemptId,
      v.itemId,
      v.familyId,
      v.rubricVersion,
      v.policyVersion,
    ].every(id) &&
    object(s) &&
    Object.keys(s).every((k) => ["anchor", "artifactId", "sessionId"].includes(k)) &&
    id(s.anchor) &&
    (s.artifactId === undefined || id(s.artifactId)) &&
    (s.sessionId === undefined || id(s.sessionId)) &&
    (v.supersedes === undefined || (id(v.supersedes) && v.supersedes !== v.id)) &&
    utc(v.occurredAt) &&
    (v.instructionAt === undefined ||
      (utc(v.instructionAt) && Date.parse(v.instructionAt) <= Date.parse(v.occurredAt))) &&
    integer(v.level, 5) &&
    integer(v.helpAllowed, 4) &&
    (integer(v.helpUsed, 4) || v.helpUsed === "unknown") &&
    (v.confidence === undefined ||
      (typeof v.confidence === "number" && v.confidence >= 0 && v.confidence <= 1)) &&
    [v.revealed, v.uncued, v.delayed].every((x) => typeof x === "boolean") &&
    [v.edge, v.teachBack, v.provisional].every((x) => x === undefined || typeof x === "boolean") &&
    oneOf(v.dimension, dimensions) &&
    oneOf(v.mode, ["learn", "practice", "build", "discover", "assess"]) &&
    oneOf(v.representation, ["verbal", "math", "code", "visual", "empirical"]) &&
    oneOf(v.verdict, ["pass", "partial", "fail", "ungraded", "disputed"]) &&
    oneOf(v.evaluator, ["test", "reference", "human", "model"]) &&
    Array.isArray(v.graphRefs) &&
    v.graphRefs.length <= 256 &&
    v.graphRefs.every(id) &&
    Array.isArray(v.observations) &&
    v.observations.length <= 32 &&
    v.observations.every((x) => typeof x === "string" && x.length <= 2048)
  );
}

const skill = (e: Evidence) => [e.profileId, e.courseId, e.skillId];
const occurrence = (e: Evidence) => [
  ...skill(e),
  e.dimension,
  e.source.sessionId,
  e.source.artifactId,
  e.source.anchor,
  e.attemptId,
  e.itemId,
];
export const eventKey = (e: Evidence) => JSON.stringify([...occurrence(e), e.rubricVersion]);

/** An amended judgment cannot silently change the circumstances of an attempt. */
function sameAttempt(a: Evidence, b: Evidence) {
  return (
    JSON.stringify(occurrence(a)) === JSON.stringify(occurrence(b)) &&
    a.occurredAt === b.occurredAt &&
    a.mode === b.mode &&
    a.familyId === b.familyId &&
    a.representation === b.representation &&
    a.helpAllowed === b.helpAllowed &&
    a.helpUsed === b.helpUsed &&
    a.revealed === b.revealed &&
    a.uncued === b.uncued &&
    a.delayed === b.delayed &&
    a.instructionAt === b.instructionAt &&
    a.policyVersion === b.policyVersion &&
    a.confidence === b.confidence &&
    (!a.provisional || !!b.provisional) &&
    !(a.evaluator !== "model" && b.evaluator === "model")
  );
}

/** Consume journal order first. A correction replaces its live predecessor in place,
 * preserving the original ordering of simultaneous observations and rejecting forks. */
export function effective(evidence: Evidence[]): Evidence[] {
  const latest = new Map<string, Evidence>();
  const seen = new Set<string>();
  for (const e of evidence) {
    if (!isEvidence(e)) continue;
    const identity = JSON.stringify([e.profileId, e.id]);
    if (seen.has(identity)) continue;
    const key = JSON.stringify(occurrence(e));
    const prior = latest.get(key);
    if (prior ? e.supersedes !== prior.id || !sameAttempt(prior, e) : e.supersedes !== undefined) continue;
    latest.set(key, e);
    seen.add(identity);
  }
  return [...latest.values()].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
}

function calendar(zone: string) {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    calendar: "iso8601",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return (iso: string) => formatter.format(Date.parse(iso));
}
export const localDay = (iso: string, zone: string) => calendar(zone)(iso);

// These UTC values are calendar ordinals, never instants in the learner's zone.
const add = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
function nextMonth(day: string) {
  const date = new Date(day);
  const max = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 2, 0)).getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + 1, Math.min(max, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export type DimensionState = Pick<Evidence, "profileId" | "courseId" | "skillId" | "dimension"> & {
  level: Level | null;
  placement: Level | null;
  peak: Level | null;
  pending: boolean;
  disputed: boolean;
  due: string | null;
  repair: boolean;
  stale: boolean;
  lastAt: string;
  lastFamily: string;
  qualifyingIds: string[];
  independentIds: string[];
  firstIndependentAt: string | null;
};

type Check = { row: Evidence; cap: Level; recall: boolean; spaced: boolean };
const separate = (a: Evidence, b: Evidence) =>
  a.familyId !== b.familyId && a.attemptId !== b.attemptId && a.itemId !== b.itemId;

function pairLevel(a: Check, b: Check): Level {
  if (!(a.recall || b.recall) || !separate(a.row, b.row)) return 0;
  const cap = Math.min(a.cap, b.cap);
  if (cap < 4 || !(a.spaced || b.spaced)) return Math.min(3, cap) as Level;
  return 4;
}

export const reviewed = (e: Evidence) =>
  !e.provisional &&
  e.evaluator !== "model" &&
  !e.revealed &&
  e.helpUsed !== "unknown" &&
  e.verdict !== "disputed" &&
  e.verdict !== "ungraded";

const disclosed = (e: Evidence) => e.revealed || (typeof e.helpUsed === "number" && e.helpUsed > 0);

type Timed = { row: Evidence; elapsed: number; exposed: boolean };
function timed(rows: Evidence[]): Timed[] {
  const anchors = new Map<string, number>();
  const shown = new Set<string>();
  return rows.map((row) => {
    const key = JSON.stringify(skill(row));
    const at = Date.parse(row.occurredAt);
    // Each disclosure resets the time boundary across every dimension of this skill.
    const prior = anchors.get(key);
    const explicit = row.instructionAt ? Date.parse(row.instructionAt) : -Infinity;
    // A code critique is attached to the committed artifact. A new implementation
    // must still clear the engine's delay gate and the distinct-family gate.
    const family = JSON.stringify([
      ...skill(row),
      row.familyId,
      row.mode === "build" ? row.source.artifactId : null,
    ]);
    // Read before writing: a later intervention must never rewrite an earlier
    // independent check, even if both occur in the same wall-clock millisecond.
    const exposed = shown.has(family);
    if (disclosed(row)) shown.add(family);
    const anchor = disclosed(row) ? at : Math.max(prior ?? -Infinity, explicit);
    const start = Number.isFinite(anchor) ? anchor : at;
    anchors.set(key, start);
    return { row, elapsed: at - start, exposed };
  });
}

function dimensionState(rows: Timed[], day: (iso: string) => string, today: string, offsets: number[]) {
  const first = rows[0]!.row;
  const state: DimensionState = {
    profileId: first.profileId,
    courseId: first.courseId,
    skillId: first.skillId,
    dimension: first.dimension,
    level: null,
    peak: null,
    placement: null,
    pending: false,
    disputed: false,
    repair: false,
    stale: false,
    due: null,
    lastAt: first.occurredAt,
    lastFamily: first.familyId,
    qualifyingIds: [],
    independentIds: [],
    firstIndependentAt: null,
  };
  let start: string | null = null;
  const checks: Check[] = [];
  const reviews: Evidence[] = [];
  const families = new Set<string>();
  for (const { row: e, elapsed, exposed } of rows) {
    state.lastAt = e.occurredAt;
    state.lastFamily = e.familyId;
    if (e.verdict === "disputed") state.disputed = true;
    if (e.provisional && e.mode === "learn" && !e.revealed && e.verdict !== "disputed")
      state.placement = e.level;
    if (!reviewed(e)) {
      // Telling or hinting is a disclosure, not an attempt waiting for a verdict.
      if (e.verdict === "ungraded" && disclosed(e)) continue;
      if (!e.provisional || state.disputed) state.pending = true;
      continue;
    }
    const date = day(e.occurredAt);
    state.pending = state.disputed || e.verdict === "partial";
    if (e.verdict === "partial") {
      state.due = add(date, 1);
      continue;
    }
    if (e.verdict === "fail") {
      state.repair = true;
      state.due = date;
      start = null;
      if (e.delayed && e.helpUsed === 0) {
        if (state.level !== null) state.level = Math.max(0, state.level - 1) as Level;
        checks.length = 0;
        reviews.length = 0;
        families.clear();
        state.qualifyingIds = [];
        state.independentIds = [];
      }
      continue;
    }
    if (state.disputed) continue;
    const unaided = e.helpUsed === 0 && !exposed;
    // An assessed explanation is additional evidence following independent
    // performance. It cannot substitute for either of the original checks.
    if (e.level === 5) {
      if ((state.level ?? 0) < 4 || e.evaluator !== "human" || !unaided || !(e.edge || e.teachBack)) continue;
      if (
        reviews.some(
          (prior) =>
            separate(prior, e) &&
            (prior.uncued || e.uncued) &&
            (prior.edge || e.edge) &&
            (prior.teachBack || e.teachBack) &&
            Date.parse(e.occurredAt) - Date.parse(prior.occurredAt) >= DAY &&
            elapsed >= DAY,
        )
      )
        state.level = state.peak = 5;
      reviews.push(e);
      state.independentIds.push(e.id);
      state.qualifyingIds.push(e.id);
    }
    state.repair = false;
    start ??= date;
    state.due = offsets.map((n) => add(start!, n)).find((target) => target > date) ?? nextMonth(date);
    if (e.level === 5) continue;
    const cap =
      !unaided || (e.dimension === "implement" && e.evaluator !== "test")
        ? (Math.min(3, e.level) as Level)
        : e.level;
    if (!cap) continue;
    const check = { row: e, cap, recall: e.uncued && unaided, spaced: e.delayed && elapsed >= DAY };
    if (cap >= 4) state.independentIds.push(e.id);
    state.qualifyingIds.push(e.id);
    if (
      cap > (state.level ?? 0) &&
      checks.length > 0 &&
      (checks[0]!.row.familyId !== e.familyId || families.size > 1)
    ) {
      for (const prior of checks) {
        const earned = pairLevel(prior, check);
        if (earned <= (state.level ?? 0)) continue;
        state.level = earned;
        if (earned > (state.peak ?? 0)) state.peak = earned;
        if (earned >= 4) state.firstIndependentAt ??= e.occurredAt;
        if (earned === cap) break;
      }
    }
    checks.push(check);
    families.add(e.familyId);
  }
  state.stale = !!state.due && state.due < today;
  return state;
}

function summarize(rows: Timed[], now: string, zone: string, offsets: number[]) {
  if (
    !offsets.length ||
    offsets.length > 100 ||
    offsets.some((d, i) => !Number.isInteger(d) || d <= (offsets[i - 1] ?? 0) || d > 3650)
  )
    throw new RangeError("Invalid review offsets");
  const day = calendar(zone);
  const today = day(now);
  const groups = new Map<string, Timed[]>();
  for (const event of rows) {
    const key = JSON.stringify([...skill(event.row), event.row.dimension]);
    const group = groups.get(key);
    if (group) group.push(event);
    else groups.set(key, [event]);
  }
  return [...groups.values()].map((group) => dimensionState(group, day, today, offsets));
}

export function project(
  evidence: Evidence[],
  now: string,
  zone: string,
  offsets = [1, 3, 7, 14, 30],
): DimensionState[] {
  if (!utc(now)) throw new RangeError("Expected a UTC projection time");
  const at = Date.parse(now);
  return summarize(
    timed(effective(evidence.filter((e) => e && Date.parse(e.occurredAt) <= at))),
    now,
    zone,
    offsets,
  );
}

/** Supply one profile and course. A missing required dimension cannot be averaged away. */
export function skillLevel(states: DimensionState[], skillId: string, required: Dimension[]): Level | null {
  if (!required.length) return null;
  const rows = states.filter((s) => s.skillId === skillId);
  if (new Set(rows.map((s) => JSON.stringify([s.profileId, s.courseId]))).size > 1) return null;
  let minimum: Level = 5;
  for (const dimension of required) {
    const level = rows.find((s) => s.dimension === dimension)?.level;
    if (level == null) return null;
    if (level < minimum) minimum = level;
  }
  return minimum;
}

type Count = { passes: number; total: number };
const count = (): Count => ({ passes: 0, total: 0 });
function addResult(counter: Count, passed: boolean) {
  counter.total++;
  if (passed) counter.passes++;
}

/** Rates are item-level, across reviewed, non-disclosed attempts. Pass a single
 * learner's course or a predeclared arm of a comparison for meaningful results. */
export function analytics(evidence: Evidence[], abandoned = 0) {
  const rows = timed(effective(evidence));
  const seen = new Set<string>();
  const independent = count(),
    transfer = count(),
    projects = count();
  const intervals = new Map<number, Count>();
  const bySkill = new Map<string, { skillId: string; assisted: number; total: number; unknown: number }>();
  const methods = { test: 0, reference: 0, human: 0, model: 0 };
  const first = new Map<string, number>();
  let omitted = 0,
    total = 0,
    predicted = 0,
    observed = 0;
  for (const { row: e, elapsed, exposed } of rows) {
    const family = JSON.stringify([...skill(e), e.familyId]);
    const unseen = !seen.has(family);
    seen.add(family);
    const key = JSON.stringify([...skill(e), e.dimension]);
    if (!first.has(key)) first.set(key, Date.parse(e.occurredAt));
    const activity = bySkill.get(e.skillId) ?? { skillId: e.skillId, assisted: 0, total: 0, unknown: 0 };
    activity.total++;
    if (e.helpUsed === "unknown") activity.unknown++;
    else if (e.helpUsed !== 0 || e.revealed || exposed) activity.assisted++;
    bySkill.set(e.skillId, activity);
    methods[e.evaluator]++;
    if (!reviewed(e)) {
      omitted++;
      continue;
    }
    const passed = e.verdict === "pass";
    if (e.helpUsed === 0 && !exposed) {
      addResult(independent, passed);
      if (e.dimension === "transfer" && unseen) addResult(transfer, passed);
      if (e.delayed) {
        const days = Math.floor(elapsed / DAY);
        const interval = intervals.get(days) ?? count();
        addResult(interval, passed);
        intervals.set(days, interval);
      }
    }
    if (e.mode === "build" && e.evaluator === "test") addResult(projects, passed);
    if (e.confidence !== undefined) {
      total++;
      predicted += e.confidence;
      if (passed) observed++;
    }
  }
  const hours: number[] = [];
  if (rows.length) {
    const states = summarize(rows, rows.at(-1)!.row.occurredAt, "UTC", [1, 3, 7, 14, 30]);
    for (const s of states) {
      if (!s.firstIndependentAt) continue;
      const key = JSON.stringify([s.profileId, s.courseId, s.skillId, s.dimension]);
      hours.push((Date.parse(s.firstIndependentAt) - first.get(key)!) / 3_600_000);
    }
  }
  hours.sort((a, b) => a - b);
  const mid = Math.floor(hours.length / 2);
  return {
    independent,
    transfer,
    projects,
    methods,
    abandoned,
    omitted,
    calibration: {
      predicted: total ? predicted / total : null,
      observed: total ? observed / total : null,
      total,
      missing: rows.length - omitted - total,
    },
    delayed: [...intervals].map(([days, result]) => ({ days, ...result })).sort((a, b) => a.days - b.days),
    assistance: [...bySkill.values()],
    medianHours: hours.length ? (hours[mid]! + hours[Math.floor((hours.length - 1) / 2)]!) / 2 : null,
    confirmedDimensions: hours.length,
    observedDimensions: first.size,
  };
}
