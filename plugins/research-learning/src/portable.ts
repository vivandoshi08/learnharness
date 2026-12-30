import { units, integrative } from "./curricula.ts";
import { fresh, hash, proposalFields, resultFields, type State } from "./engine.ts";
import { isEvidence } from "./evidence.ts";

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

// Checkpoints are data only. Do not import provider access, runner opt-in,
// original profile IDs, session data, drafts, secrets, answer keys or verdicts.
export function restore(
  s: State,
  raw: string,
  apply: boolean,
): { projects: number; experiments: number; conflicts: number } {
  requireField(!s.task && typeof raw === "string" && raw.length <= 1_800_000);
  const data = record(JSON.parse(raw));
  requireField(
    data.version === 1 && !("task" in data) && !("saved" in data) && list(data.evidence).every(isEvidence),
  );
  // Reject common credential markers after decoding JSON escapes. No pattern
  // detects every possible secret, so arbitrary fields are never copied over.
  if (
    /Bearer\s+[\w.~-]{16,}|(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(
      JSON.stringify(data),
    )
  )
    throw Error("Remove credentials before restoring this checkpoint.");

  const defaults = fresh();
  const patch: Partial<State> = {};
  let conflicts = 0;
  const families = new Set([...units.flatMap((u) => [...u.exam, ...(u.final ?? [])]), ...integrative].map((i) => i.family));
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
      support,
      seen: [...seen],
      projects: s.projects.concat(projects),
      experiments: s.experiments.concat(experiments),
    });
  }
  return { projects: projects.length, experiments: experiments.length, conflicts };
}
