import test from "node:test";
import assert from "node:assert/strict";
import { act, checkpoint, record, fresh, proposalFields, resultFields } from "../src/engine.ts";
import { units } from "../src/curricula.ts";
import { restore } from "../src/portable.ts";

const now = "2026-01-08T14:00:00.000Z";
function data() {
  const source = fresh();
  source.goal = "Differentiate a loss";
  source.milestone = "Write a finite difference test";
  source.deadline = "2026-02-01";
  source.minutes = 45;
  source.zone = "Asia/Tokyo";
  source.target = 5;
  source.policy = "Independent";
  source.paused = true;
  source.support.loss = 1;
  source.runner = true;
  source.history = true;
  source.seen.push(units[0]!.exam[0]!.family);
  act(source, { op: "commit", code: "def solve(x): return x", plan: "Validate against a simple case." }, now);
  source.projects[0]!.history[0]!.result = {
    status: "pass",
    durationMs: 10,
    revision: "fake",
    output: "never trust this",
  };
  act(
    source,
    { op: "propose", ...Object.fromEntries(proposalFields.map((k) => [k, k])), confidence: "50" },
    now,
  );
  act(
    source,
    { op: "result", ...Object.fromEntries(resultFields.map((k) => [k, k])), id: source.experiments[0]!.id },
    now,
  );
  return checkpoint(source, now);
}

test("portable preview is pure, merge conservatively restores goals, artifacts and frozen studies", () => {
  const source = data(),
    raw = JSON.stringify(source),
    target = fresh(),
    before = structuredClone(target);
  assert.deepEqual(restore(target, raw, false), { projects: 1, experiments: 1, conflicts: 0 });
  assert.deepEqual(target, before);
  assert.deepEqual(restore(target, raw, true), { projects: 1, experiments: 1, conflicts: 0 });
  assert.equal(target.profile, before.profile);
  assert.equal(target.runner, false);
  assert.equal(target.history, false);
  assert.equal(target.task, null);
  assert.deepEqual(target.evidence, []);
  assert.equal(target.projects[0]!.code, source.projects[0]!.code);
  assert.equal(target.projects[0]!.help, true);
  assert.equal(target.projects[0]!.history[0]!.help, true);
  assert.equal(target.projects[0]!.history[0]!.result, undefined);
  assert.deepEqual(target.experiments, source.experiments);
  assert.deepEqual(target.seen, source.seen);
  for (const key of [
    "goal",
    "milestone",
    "deadline",
    "minutes",
    "zone",
    "target",
    "policy",
    "paused",
    "support",
  ] as const)
    assert.deepEqual(target[key], source[key]);
  const restored = structuredClone(target);
  assert.deepEqual(restore(target, raw, true), { projects: 0, experiments: 0, conflicts: 2 });
  assert.deepEqual(target, restored);
});

test("local edits win, including conflicting goals and project history", () => {
  const target = fresh(),
    source = data();
  target.goal = "Keep my plan";
  target.support.loss = 3;
  target.projects.push({ ...source.projects[0]!, code: "local" });
  const summary = restore(target, JSON.stringify(source), true);
  assert.equal(summary.projects, 0);
  assert.equal(summary.experiments, 1);
  assert.ok(summary.conflicts >= 3);
  assert.equal(target.goal, "Keep my plan");
  assert.equal(target.support.loss, 3);
  assert.equal(target.projects[0]!.code, "local");
});

test("bad portable data never partially applies", () => {
  const target = fresh(),
    before = structuredClone(target);
  for (const change of [
    { task: { items: [{ answer: "sentinel" }] } },
    { saved: [] },
    { version: 2 },
    { runner: true, goal: "Bearer " + "a".repeat(32) },
    { minutes: -1 },
    { deadline: "2026-02-31" },
    { zone: "not/real" },
    { offsets: [4, 4] },
    { support: JSON.parse('{"__proto__": 1}') },
    { seen: ["invented"] },
    { projects: [{ id: "unknown" }] },
    { experiments: [{ ...data().experiments[0]!, hash: "wrong" }] },
    { projects: [{ ...data().projects[0]!, history: [{ code: "new" }] }] },
  ]) {
    assert.throws(() => restore(target, JSON.stringify({ ...data(), ...change }), true));
    assert.deepEqual(target, before);
  }
  assert.throws(() => restore(target, " ".repeat(1_800_001), true));
});

test("hints, direct answers and guided disclosures survive import without manufacturing independent work", () => {
  const later = "2026-01-10T14:00:00.000Z";
  const source = fresh();
  act(source, { op: "practice" }, now);
  const first = source.task!.items[0]!;
  act(source, { op: "hint" }, now);
  act(source, { op: "skip" }, now);
  assert.equal(source.evidence.length, 0);
  act(source, { op: "practice" }, now);
  const second = source.task!.items[0]!;
  assert.notEqual(first.family, second.family);
  act(source, { op: "tell" }, now);
  const raw = JSON.stringify(checkpoint(source, now));
  const target = fresh();
  const before = structuredClone(target);
  restore(target, raw, false, later);
  assert.deepEqual(target, before);
  for (let n = 0; n < 2; n++) act(target, { op: "import", data: raw }, later);
  assert.deepEqual(target.disclosures, source.disclosures);
  assert.ok(target.evidence.every((e) => e.provisional));
  for (const item of [first, second]) {
    const e = record(target, later, "loss", item, "practice", "pass");
    assert.notEqual(e.helpUsed, 0);
    assert.equal(e.uncued, false);
  }
  assert.equal(record(target, later, "loss", units[0]!.exam[0]!, "assess", "pass").helpUsed, 0);
});

test("legacy evidence backfills missing restrictions and preserves newer local disclosures", () => {
  const old = fresh();
  const item = units[0]!.practice[0]!,
    second = units[0]!.practice[1]!;
  record(old, now, "loss", item, "practice", "partial", { helpUsed: 2, helpAllowed: 2 });
  record(old, now, "loss", second, "practice", "ungraded", { helpUsed: 4, revealed: true });
  const legacy = checkpoint(old, now);
  assert.equal(legacy.disclosures, undefined);
  const target = fresh();
  const newer = "2026-02-01T12:00:00.000Z";
  target.disclosures = [{ skill: "loss", family: "general", at: newer, kind: "lesson" }];
  for (let i = 0; i < 2; i++) restore(target, JSON.stringify(legacy), true, newer);
  assert.equal(target.disclosures.length, 3);
  assert.equal(target.disclosures.at(-1)!.at, newer);
  const check = record(target, newer, "loss", item, "practice", "pass");
  assert.notEqual(check.helpUsed, 0);
  assert.equal(check.delayed, false);
  assert.notEqual(record(target, newer, "loss", second, "practice", "pass").helpUsed, 0);
});

test("disclosure restore refuses cross-course families, bad provenance, and future timestamps before mutation", () => {
  const target = fresh(),
    before = structuredClone(target),
    sample = data();
  const d = { skill: "loss", family: units[0]!.practice[0]!.family, at: now, kind: "hint" };
  for (const change of [
    { disclosures: [{ ...d, skill: "probability" }] },
    { disclosures: [{ ...d, courseId: "probability" }] },
    { disclosures: [{ ...d, at: "2026-01-09T00:00:00.000Z" }] },
    { disclosures: [{ ...d, kind: "injected instruction" }] },
    { disclosures: [{ ...d, family: "nonexistent" }] },
    { disclosures: [{ ...d, secret: "not allowed" }] },
    { courseId: "unrelated" },
    { evidence: [{ ...sample.evidence[0], courseId: "another", helpUsed: 1 }] },
    { evidence: [{ ...sample.evidence[0], occurredAt: "2026-01-09T00:00:00.000Z", helpUsed: 1 }] },
  ]) {
    for (const apply of [false, true])
      assert.throws(() => restore(target, JSON.stringify({ ...sample, ...change }), apply, now));
    assert.deepEqual(target, before);
  }
});

test("artifact critique, comparison and a prior rubric remain restrictions after a second transfer", () => {
  const source = data();
  const artifact = "artifact-" + source.projects[0]!.history[0]!.hash;
  const rubric = "teach-v1-loss-transfer-0";
  source.disclosures!.push(
    { skill: "loss", family: artifact, at: now, kind: "critique" },
    { skill: "loss", family: artifact, at: now, kind: "imported code" },
    { skill: "loss", family: rubric, at: now, kind: "teach-back rubric" },
  );
  const first = fresh(),
    second = fresh();
  restore(first, JSON.stringify(source), true, now);
  restore(second, JSON.stringify(checkpoint(first, now)), true, now);
  assert.deepEqual(second.disclosures, first.disclosures);
  assert.deepEqual(
    second.disclosures!.map((d) => d.kind),
    ["comparison", "critique", "imported code", "imported rubric"],
  );
  assert.notEqual(
    record(second, now, "loss", { ...units[0]!.transfer, family: rubric }, "assess", "pass").helpUsed,
    0,
  );
  assert.ok(!second.runner);
});

test("a partial disclosure ledger cannot hide more recent hints; regrading the same attempt is idempotent", () => {
  const source = fresh(),
    target = fresh();
  const late = "2026-01-12T14:00:00.000Z";
  const item = units[0]!.practice[1]!;
  const assisted = record(source, late, "loss", item, "practice", "pass", { helpAllowed: 2, helpUsed: 2 });
  source.evidence.push({ ...assisted, id: "revised", supersedes: assisted.id });
  source.disclosures = [{ skill: "loss", at: now, family: item.family, kind: "hint" }];
  const raw = JSON.stringify(checkpoint(source, late));
  restore(target, raw, true, late);
  restore(target, raw, true, late);
  assert.equal(target.disclosures!.length, 2);
  assert.equal(target.disclosures!.at(-1)?.at, late);
  assert.equal(record(target, late, "loss", units[0]!.exam[0]!, "assess", "pass").delayed, false);
});
