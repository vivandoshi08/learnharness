import test from "node:test";
import assert from "node:assert/strict";
import { act, checkpoint, fresh, proposalFields, resultFields } from "../src/engine.ts";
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
