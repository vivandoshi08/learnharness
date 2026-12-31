import type { PluginStorage, PluginWriteScope } from "learnharness-plugin-api";
import { fresh, hash, type State } from "./engine.ts";
import { isEvidence } from "./evidence.ts";
import { validateTeach } from "./teach.ts";
import { isDiscussion, validDialogue } from "./dialogue.ts";
import { units } from "./curricula.ts";

const JOURNAL = "journal.jsonl";
const BACKUP = "migration-v0.json";
const QUARANTINE = "quarantine.txt";
const MAX_BYTES = 16 * 1024 * 1024; // SDK text file limit
const text = (value: unknown) => typeof value === "string";
const strings = (value: unknown) => Array.isArray(value) && value.every(text);
const skill = (name: string) => units.some((u) => u.id === name);
const help = (value: number) => Number.isInteger(value) && value >= 0 && value <= 4;
const fields = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
const notes = (value: unknown) => fields(value) && Object.values(value).every(text);
function validEntry(e: State["attempts"][number]["entry"]) {
  return (
    !!e &&
    text(e.answer) &&
    text(e.thinking) &&
    (e.confidence === undefined ||
      (typeof e.confidence === "number" && e.confidence >= 0 && e.confidence <= 1))
  );
}
function validTask(t: NonNullable<State["task"]>) {
  return (
    !!t &&
    text(t.id) &&
    text(t.started) &&
    (t.calls === undefined || (Number.isInteger(t.calls) && t.calls >= 0 && t.calls <= 2)) &&
    (t.submittedAt === undefined || (text(t.submittedAt) && Number.isFinite(Date.parse(t.submittedAt)))) &&
    (t.coachStatus === undefined || text(t.coachStatus)) &&
    text(t.version) &&
    text(t.prompt) &&
    ["learn", "practice", "assess"].includes(t.mode) &&
    ["placement", "guided", "repair", "review", "exam", "final"].includes(t.stage) &&
    (t.mode === "assess") === ["exam", "final"].includes(t.stage) &&
    (t.mode !== "assess" || (t.help === 0 && t.used === 0 && !t.prompt && !t.revealed)) &&
    ["active", "submitted"].includes(t.status) &&
    help(t.help) &&
    help(t.used) &&
    typeof t.revealed === "boolean" &&
    Number.isInteger(t.failures) &&
    t.failures >= 0 &&
    Number.isInteger(t.index) &&
    t.index >= 0 &&
    Array.isArray(t.items) &&
    t.index < t.items.length &&
    Array.isArray(t.skills) &&
    t.skills.length === t.items.length &&
    t.skills.every((x) => skill(x) || x === "integration") &&
    t.items.every((i) =>
      [i.id, i.family, i.question, i.answer, i.explanation, i.hint, i.dimension, i.representation].every(
        text,
      ),
    ) &&
    Array.isArray(t.entries) &&
    t.entries.length <= t.items.length &&
    t.entries.every((e) => e === null || validEntry(e)) &&
    (t.status !== "submitted" || t.items.every((_, i) => !!t.entries[i]?.answer)) &&
    t.seal === hash([t.items, t.skills, t.version])
  );
}

// The checksum detects accidental edits. Never trust it as schema validation or authentication.
function valid(value: unknown): value is State {
  if (!fields(value)) return false;
  const s = value as State;
  try {
    if (
      s.version !== 1 ||
      !Number.isSafeInteger(s.revision) ||
      s.revision < 0 ||
      !text(s.profile) ||
      !s.profile ||
      !skill(s.focus) ||
      (s.pin !== "" && !skill(s.pin)) ||
      !text(s.zone) ||
      !s.zone
    )
      return false;
    new Intl.DateTimeFormat("en", { timeZone: s.zone });
    const localDiscussion = (id: string) =>
      text(id) && isDiscussion(id) && !!s.dialogue?.some((t) => !t.imported && t.skill === id);
    return (
      (!s.goals ||
        (Array.isArray(s.goals) &&
          s.goals.every(
            (g) =>
              skill(g.id) &&
              [g.goal, g.milestone, g.application, g.pass, g.deadline].every(text) &&
              Number.isInteger(g.minutes) &&
              g.minutes > 0 &&
              g.minutes <= 720 &&
              [4, 5].includes(g.target),
          ))) &&
      (!s.interests || (Array.isArray(s.interests) && s.interests.every(skill))) &&
      (!s.lab ||
        (Array.isArray(s.lab) &&
          s.lab.every(
            (r) => text(r.id) && text(r.at) && Number.isInteger(r.steps) && r.steps >= 2 && r.steps <= 200,
          ))) &&
      (!s.feedbackReviews ||
        (Array.isArray(s.feedbackReviews) &&
          s.feedbackReviews.every((r) => text(r.id) && text(r.at) && text(r.reason) && notes(r.ratings)))) &&
      (!s.teach || (Array.isArray(s.teach) && s.teach.every(validateTeach))) &&
      (s.dialogue === undefined || validDialogue(s.dialogue)) &&
      (s.discussionFocus === undefined || localDiscussion(s.discussionFocus)) &&
      (!s.disclosures ||
        (Array.isArray(s.disclosures) &&
          s.disclosures.every((d) => [d.skill, d.family, d.at, d.kind].every(text)))) &&
      [s.feedback, s.goal, s.milestone, s.deadline, s.recovery ?? ""].every(text) &&
      [s.paused, s.runner, s.recommend, s.history].every((x) => typeof x === "boolean") &&
      [2, 3].includes(s.threshold) &&
      [4, 5].includes(s.target) &&
      Number.isInteger(s.minutes) &&
      s.minutes >= 1 &&
      s.minutes <= 720 &&
      ["Original", "Socratic", "Independent"].includes(s.policy) &&
      Array.isArray(s.offsets) &&
      s.offsets.length > 0 &&
      s.offsets.length <= 100 &&
      s.offsets.every((n, i) => Number.isInteger(n) && n > (s.offsets[i - 1] ?? 0) && n <= 3650) &&
      strings(s.excluded) &&
      strings(s.seen) &&
      Array.isArray(s.evidence) &&
      s.evidence.every((e) => isEvidence(e) && e.profileId === s.profile) &&
      Array.isArray(s.saved) &&
      s.saved.every(validTask) &&
      (s.task === null || validTask(s.task)) &&
      fields(s.support) &&
      Object.values(s.support).every(help) &&
      Array.isArray(s.links) &&
      s.links.every((l) => skill(l.skill) && text(l.session) && text(l.graph)) &&
      Array.isArray(s.postponed) &&
      s.postponed.every((p) => text(p.day) && (skill(p.id) || localDiscussion(p.id))) &&
      Array.isArray(s.comparisons) &&
      s.comparisons.every((c) => [c.at, c.design, c.outcome, c.skills].every(text)) &&
      Array.isArray(s.assessment) &&
      s.assessment.every((a) => [a.id, a.status, a.seal, a.at].every(text) && strings(a.results)) &&
      Array.isArray(s.attempts) &&
      s.attempts.every(
        (a) => [a.id, a.prompt, a.at, a.policy].every(text) && validEntry(a.entry) && strings(a.help),
      ) &&
      Array.isArray(s.experiments) &&
      s.experiments.every(
        (x) =>
          skill(x.skill) &&
          text(x.id) &&
          text(x.at) &&
          notes(x.proposal) &&
          hash(x.proposal) === x.hash &&
          Array.isArray(x.results) &&
          x.results.every(notes),
      ) &&
      Array.isArray(s.projects) &&
      s.projects.every(
        (p) =>
          skill(p.id) &&
          text(p.plan) &&
          text(p.code) &&
          typeof p.help === "boolean" &&
          (p.blocker === "" || skill(p.blocker)) &&
          Array.isArray(p.history) &&
          p.history.every(
            (r) =>
              text(r.at) &&
              text(r.code) &&
              hash(r.code) === r.hash &&
              text(r.plan) &&
              typeof r.help === "boolean" &&
              (!r.result ||
                ([r.result.revision, r.result.output, r.result.status].every(text) &&
                  Number.isFinite(r.result.durationMs))),
          ),
      )
    );
  } catch {
    return false;
  }
}

function parse(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

// A row is a complete checkpoint, including the entire append-only evidence history.
// Atomic replacement lets us inspect truncated JSON manually without poisoning an SDK
// scope on a malformed JSONL row. Compaction only removes redundant prior checkpoints.
function publish(files: PluginWriteScope, state: State, prior: string[]) {
  if (!valid(state)) throw Error("Invalid learner state. No changes were saved.");
  let data = JSON.stringify({ format: 1, state, checksum: hash(state) }) + "\n";
  let bytes = Buffer.byteLength(data);
  if (bytes > MAX_BYTES)
    throw Error("Profile exceeds the 16 MiB local limit. Export a checkpoint before continuing.");
  for (const line of prior.slice(-2).reverse()) {
    bytes += Buffer.byteLength(line) + 1;
    if (bytes > MAX_BYTES) break;
    data = line + "\n" + data;
  }
  files.replaceText(JOURNAL, data);
}

function recover(files: PluginWriteScope): { state: State; prior: string[] } {
  const raw = files.readText(JOURNAL);
  if (raw === undefined) return { state: fresh(), prior: [] };
  // Version zero was a bare profile. Only add defaults for fields absent in v0.
  if (!raw.endsWith("\n") || !raw.trimEnd().includes("\n")) {
    const old = parse(raw);
    if (fields(old) && old.version === 0) {
      const defaults = fresh();
      if (
        !old.profile ||
        !Array.isArray(old.evidence) ||
        !Object.keys(old).every((key) => Object.hasOwn(defaults, key))
      )
        throw Error("Incomplete v0 profile. Restore a backup.");
      const state = { ...defaults, ...old, version: 1 as const };
      if (!valid(state)) throw Error("Invalid v0 profile. Restore a backup.");
      files.replaceText(BACKUP, raw);
      publish(files, state, []);
      return { state, prior: [files.readText(JOURNAL)!.trimEnd()] };
    }
  }
  const prior: string[] = [];
  const lines = raw.split("\n");
  let damaged = lines.pop() !== "";
  let current: State | undefined;
  for (const line of lines) {
    const entry = parse(line);
    if (
      fields(entry) &&
      (("format" in entry && entry.format !== 1) || (fields(entry.state) && Number(entry.state.version) > 1))
    )
      throw Error("Unsupported journal version. Open it with a compatible plugin.");
    if (
      !fields(entry) ||
      entry.format !== 1 ||
      !valid(entry.state) ||
      hash(entry.state) !== entry.checksum ||
      (current && (current.profile !== entry.state.profile || current.revision >= entry.state.revision))
    ) {
      damaged = true;
      continue;
    }
    current = entry.state;
    prior.push(line);
  }
  if (!current) throw Error("No intact learner revision. Keep the journal and restore a matching backup.");
  if (damaged) {
    files.replaceText(QUARANTINE, raw);
    current.recovery =
      "Recovered revision " +
      current.revision +
      ". Check recent changes. A damaged copy is in quarantine.txt.";
    publish(files, current, prior.slice(0, -1));
    return { state: current, prior: files.readText(JOURNAL)!.trimEnd().split("\n") };
  }
  return { state: current, prior };
}

/** Serialized compare-and-write. Keep asynchronous work outside the callback and
 * recheck its original revision at publication, including after a failed response. */
export function transact<T>(
  storage: PluginStorage,
  change: (s: State) => T,
  write: boolean,
  expected?: number,
): Promise<T> {
  return storage.withWriteScope((files) => {
    const { state, prior } = recover(files);
    if (expected !== undefined && expected !== state.revision)
      throw Error("The learner profile changed. Refresh before retrying.");
    if (!write && !prior.length) publish(files, state, []);
    const profile = state.profile;
    const epoch = state.purgeEpoch;
    const excluded = JSON.stringify(state.excluded);
    const revision = state.revision;
    if (write) state.revision++;
    const result = change(state);
    if (
      result !== null &&
      (typeof result === "object" || typeof result === "function") &&
      typeof Reflect.get(result, "then") === "function"
    ) {
      void Promise.resolve(result).catch(() => {});
      throw Error("Learner transactions must be synchronous.");
    }
    if (write) {
      const purge =
        state.purgeEpoch !== epoch ||
        state.profile !== profile ||
        JSON.stringify(state.excluded) !== excluded;
      if (state.revision !== revision + 1) throw Error("Unexpected revision change.");
      if (purge) {
        // Empty side copies first; interruption can never restore removed records
        // from the revision history after publishing the new profile.
        files.replaceText(BACKUP, "");
        files.replaceText(QUARANTINE, "");
      }
      publish(files, state, purge ? [] : prior);
    }
    return result;
  });
}
