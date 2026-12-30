import assert from "node:assert/strict";
import test from "node:test";
import type { Evidence } from "../src/contracts.ts";
import {
  analytics,
  effective,
  eventKey,
  isEvidence,
  localDay,
  project,
  skillLevel,
} from "../src/evidence.ts";

const time = (hours: number) => new Date(Date.parse("2026-03-07T17:00:00Z") + hours * 3600000).toISOString();
function check(id: string, hours: number, patch: Partial<Evidence> = {}): Evidence {
  return {
    version: 1,
    id,
    profileId: "one",
    courseId: "ml",
    skillId: "loss",
    dimension: "derive",
    graphRefs: [],
    source: { anchor: id },
    attemptId: id,
    itemId: id,
    familyId: id,
    occurredAt: time(hours),
    mode: "assess",
    representation: "math",
    helpAllowed: 0,
    helpUsed: 0,
    revealed: false,
    uncued: true,
    delayed: hours >= 24,
    verdict: "pass",
    evaluator: "reference",
    rubricVersion: "r1",
    policyVersion: "p1",
    observations: [],
    level: 4,
    ...patch,
  };
}
const a = check("a", 0),
  b = check("b", 25);
const state = (...rows: Evidence[]) => project(rows, time(960), "UTC")[0]!;

test("evidence has bounded, versioned provenance and canonical UTC timestamps", () => {
  assert.ok(isEvidence(a));
  assert.ok(isEvidence(JSON.parse(JSON.stringify(a))));
  for (const bad of [
    null,
    {},
    "",
    [],
    { ...a, version: 0 },
    { ...a, confidence: NaN },
    { ...a, confidence: 1.1 },
    { ...a, occurredAt: "2026-02-31T00:00:00Z" },
    { ...a, instructionAt: time(1) },
    { ...a, level: -1 },
    { ...a, helpUsed: 5 },
    { ...a, dimension: "memorize" },
    { ...a, source: { anchor: "" } },
    { ...a, graphRefs: [1] },
    { ...a, source: { anchor: "a", privateKey: "x" } },
    { ...a, observations: ["a".repeat(10000)] },
    { ...a, answerKey: "x" },
    { ...a, mode: "flashcards" },
  ])
    assert.equal(isEvidence(bad), false);
});

test("explicit provisional zero differs from unknown and never counts toward skill completion", () => {
  const placement = state({ ...a, mode: "learn", level: 0, provisional: true, verdict: "fail" });
  assert.equal(placement.placement, 0);
  assert.equal(placement.level, null);
  assert.equal(state(a).placement, null);
  assert.equal(skillLevel([state(a, b)], "loss", ["derive", "implement"]), null);
  assert.equal(skillLevel([state(a, b)], "loss", ["derive"]), 4);
  assert.equal(skillLevel([], "loss", []), null);
});

test("a retry, regrade, repeated family or same attempt cannot count twice", () => {
  const retry = { ...a, id: "retry" };
  assert.equal(eventKey(retry), eventKey(a));
  assert.notEqual(eventKey({ ...retry, rubricVersion: "v2" }), eventKey(a));
  assert.deepEqual(effective([a, retry, a, { ...retry, rubricVersion: "v2" }]), [a]);
  for (const field of ["attemptId", "familyId", "itemId"] as const)
    assert.equal(state(a, { ...b, [field]: a[field] }).level, null);
  assert.equal(state(a, b).level, 4);
  assert.equal(state(b, a).level, 4);
  assert.equal(state(a, { ...b, profileId: "two" }).level, null);
  assert.equal(state(a, { ...b, courseId: "other" }).level, null);
});

test("assistance, ambiguity, demonstrations and unreviewed opinions never certify independence", () => {
  for (const patch of [
    { helpUsed: "unknown" },
    { evaluator: "model" },
    { provisional: true },
    { verdict: "partial" },
    { revealed: true },
    { verdict: "ungraded" },
  ] as const)
    assert.equal(state(a, { ...b, ...patch }).level, null);
  assert.equal(state({ ...a, uncued: false }, { ...b, uncued: false }).level, null);
  assert.equal(state({ ...a, helpAllowed: 2, helpUsed: 2 }, b).level, 3);
  assert.equal(
    state({ ...a, helpAllowed: 2, helpUsed: 2 }, { ...b, helpAllowed: 2, helpUsed: 2 }).level,
    null,
  );
  assert.equal(state({ ...a, helpAllowed: 4 }, b).level, 4);
  assert.equal(state(a, { ...b, instructionAt: time(2) }).level, 3);
  assert.equal(state(a, check("show", 5, { revealed: true }), b).level, 3);
  assert.equal(state(a, check("c", 24)).level, 4);
});

test("only objective execution earns independent implementation", () => {
  const code = [a, b].map((e) => ({ ...e, dimension: "implement", representation: "code" }) as const);
  assert.ok((state(...code).level ?? 0) < 4);
  assert.equal(state(...code.map((e) => ({ ...e, evaluator: "test" }) as const)).level, 4);
});

test("level five requires independent work followed by two human reviews across a full day", () => {
  const teach = check("teach", 48, { level: 5, evaluator: "human", teachBack: true });
  const edge = check("edge", 72, { level: 5, evaluator: "human", edge: true });
  assert.equal(state(teach, edge).level, null);
  assert.equal(state(a, teach, b, edge).level, 5); // sorted by time, not append order
  assert.equal(state(a, b, teach).level, 4);
  for (const change of [
    { evaluator: "reference" },
    { evaluator: "model" },
    { verdict: "partial" },
    { helpUsed: 1 },
    { familyId: teach.familyId },
    { attemptId: teach.attemptId },
    { itemId: teach.itemId },
    { edge: false },
    { occurredAt: time(71) },
    { provisional: true },
    { revealed: true },
  ] as const)
    assert.equal(state(a, b, teach, { ...edge, ...change }).level, 4);
  assert.equal(state(a, b, { ...teach, uncued: false }, { ...edge, uncued: false }).level, 4);
  assert.equal(state(a, b, { ...teach, occurredAt: time(1) }, edge).level, 4);
  const miss = check("miss", 96, { verdict: "fail" });
  assert.equal(state(a, b, teach, edge, miss).level, 4);
  const follow = check("again", 120, { level: 5, evaluator: "human", edge: true, teachBack: true });
  assert.equal(state(a, b, teach, edge, miss, follow).level, 4);
  assert.equal(
    state(a, b, teach, edge, miss, follow, {
      ...follow,
      id: "other",
      attemptId: "other",
      familyId: "other",
      itemId: "other",
      occurredAt: time(144),
    }).level,
    5,
  );
});

test("family exposure caps a later variant at supported even across dimensions and replay", () => {
  for (const details of [
    { revealed: true, verdict: "pass" },
    { revealed: true, verdict: "fail" },
    { revealed: true, verdict: "ungraded" },
    { helpUsed: 2, verdict: "fail" },
    { helpUsed: 2, verdict: "ungraded" },
    { helpUsed: 1, verdict: "partial" },
  ] as const) {
    const disclosure = check("first", 1, { ...details, familyId: b.familyId, dimension: "explain" });
    const rows = [a, disclosure, b, b];
    assert.equal(state(...rows).level, 3);
    assert.deepEqual(state(...rows).independentIds, ["a"]);
    assert.deepEqual(state(...rows), state(...JSON.parse(JSON.stringify(rows))));
    assert.equal(analytics(rows).independent.total, 1);
    assert.equal(state(...rows, check("fresh", 73)).level, 4);
    assert.equal(state(a, { ...disclosure, skillId: "another" }, b).level, 4);
    assert.equal(state(a, b, { ...disclosure, occurredAt: time(72) }).level, 4);
  }
});

test("explicit disclosures do not mark grades pending or supply recall", () => {
  const shown = check("shown", 48, { revealed: true, verdict: "ungraded", helpUsed: 4 });
  assert.equal(state(a, b, shown).pending, false);
  assert.equal(state(a, b, shown).level, 4);
  assert.equal(state(a, b, { ...shown, revealed: false, helpUsed: 2 }).pending, false);
  assert.equal(state(a, b, { ...shown, revealed: false, helpUsed: 0 }).pending, true);
  assert.equal(state(a, b, { ...shown, verdict: "disputed" }).pending, true);
  assert.equal(
    state({ ...a, uncued: false }, shown, check("repeat", 73, { familyId: shown.familyId })).level,
    null,
  );
});

test("verified delayed failure regresses once, fresh checks repair and supersession replays", () => {
  const miss = check("miss", 72, { verdict: "fail", level: 0 });
  const contest = { ...miss, id: "claim", supersedes: miss.id, verdict: "disputed" } as const;
  const review = {
    ...contest,
    id: "review",
    supersedes: contest.id,
    evaluator: "human",
    verdict: "pass",
    level: 4,
  } as const;
  const regressed = state(a, b, miss, miss);
  assert.equal(regressed.level, 3);
  assert.equal(regressed.peak, 4);
  assert.equal(regressed.repair, true);
  assert.equal(regressed.due, "2026-03-10");
  const d = check("d", 96),
    e = check("e", 120);
  assert.equal(state(a, b, miss, d).level, 3);
  assert.equal(state(a, b, miss, d, e).level, 4);
  assert.equal(state(a, b, miss, d).due, "2026-03-12");
  assert.equal(state(a, b, miss, contest).level, 4);
  assert.equal(state(a, b, miss, contest).pending, true);
  assert.equal(state(a, b, miss, contest).disputed, true);
  assert.equal(state(a, miss, contest, d, e).level, null);
  assert.equal(state(a, b, miss, contest, review).pending, false);
  assert.deepEqual(effective([a, b, miss, contest, review, review]), [a, b, review]);
  assert.deepEqual(effective([a, b, miss, contest, { ...review, attemptId: "new" }]), [a, b, contest]);
  assert.equal(state(a, b, { ...miss, evaluator: "model" }).level, 4);
});

test("calendar dates respect timezone and DST, elapsed independence uses a separate clock", () => {
  const zone = "America/Los_Angeles";
  assert.equal(localDay(time(0), zone), "2026-03-07");
  const next = check("new", 23, { delayed: true });
  const [spring] = project([a, next], time(23), zone);
  assert.equal(spring?.level, 3);
  assert.equal(spring?.due, "2026-03-10");
  assert.equal(localDay(time(9), zone), "2026-03-07");
  assert.equal(project([check("sample", 9)], time(60), zone)[0]?.due, "2026-03-08");
  assert.equal(project([check("sample", 9)], time(60), "UTC")[0]?.due, "2026-03-09");
  assert.equal(project([a], time(72), zone, [2, 5])[0]?.stale, true);
  assert.throws(() => project([a], time(72), zone, [0, 2, 2]));
});

test("late daily successes skip intervening reviews, then move monthly, partial gets fresh task", () => {
  assert.equal(state(a, check("late", 24 * 8)).due, "2026-03-21");
  assert.equal(state(a, check("late", 24 * 31)).due, "2026-05-07");
  const partial = state(a, check("partial", 48, { verdict: "partial" }));
  assert.equal(partial.due, "2026-03-10");
  assert.equal(partial.pending, true);
  assert.equal(partial.disputed, false);
  assert.equal(partial.lastFamily, "partial");
  assert.equal(project([a, b], time(1), "UTC")[0]?.level, null);
});

test("analytics expose denominators, time, unseen transfer and missing measurements", () => {
  const c = check("c", 72, { verdict: "fail", confidence: 0.9, dimension: "transfer" });
  const d = check("d", 96, { familyId: "c", dimension: "transfer" });
  const rows = [{ ...a, confidence: 0.7 }, b, c, d, d, check("m", 100, { evaluator: "model" })];
  const stats = analytics(rows, 2);
  assert.deepEqual(stats.independent, { passes: 3, total: 4 });
  assert.deepEqual(stats.transfer, { passes: 0, total: 1 });
  assert.deepEqual(stats.calibration, { predicted: 0.8, observed: 0.5, total: 2, missing: 2 });
  assert.equal(stats.abandoned, 2);
  assert.equal(stats.omitted, 1);
  assert.equal(stats.medianHours, 25);
  assert.equal(analytics([]).calibration.observed, null);
  assert.equal(analytics([]).medianHours, null);
});

test("a delayed failure regresses, and repeating hinted material does not restore it", () => {
  const hint = check("hint", 48, { familyId: "familiar", verdict: "ungraded", helpUsed: 2 });
  const fail = check("miss", 96, { verdict: "fail" });
  const replay = check("repeated", 120, { familyId: "familiar" });
  const rows = [a, b, hint, fail];
  assert.equal(state(...rows).level, 3);
  const fresh = check("fresh", 144);
  assert.equal(state(...rows, replay, fresh).level, 3);
  assert.equal(state(...rows, replay, fresh, check("another", 168)).level, 4);
});
