import assert from "node:assert/strict";
import test from "node:test";
import { act, fresh, record, unit, type State } from "../src/engine.ts";
import { plan } from "../src/planner.ts";

const hour = (n: number) => new Date(Date.parse("2026-03-07T20:00:00Z") + n * 3_600_000).toISOString();
function profile(minutes = 30) {
  const s = fresh();
  s.minutes = minutes;
  s.zone = "America/Los_Angeles";
  return s;
}
function goal(id: string, deadline: string, target: 4 | 5 = 4) {
  return {
    id,
    deadline,
    target,
    goal: "Independently solve " + id,
    milestone: "Week one " + id,
    minutes: 45,
    pass: "Solve two variants.",
    application: "Lab report.",
  };
}
function demonstrate(s: State, id: string, from = 0) {
  const u = unit(id);
  for (const i of [0, 1]) {
    for (const axis of u.required) {
      const item = u.exam.filter((x) => x.dimension === axis)[i]!;
      record(s, hour(from + 25 * i), id, item, "assess", "pass");
    }
  }
}
function build(s: State, at: number, advanced: boolean, success: boolean) {
  const family = (advanced ? "transfer-" : "build-") + "loss";
  record(
    s,
    hour(at),
    "loss",
    { ...unit("loss").transfer, id: family, family, dimension: "implement" },
    "build",
    success ? "pass" : "fail",
    {
      evaluator: "test",
      attemptId: "revision-" + at,
      source: { anchor: "revision-" + at },
    },
  );
}

test("cold starts, very short days and spare time preserve every minute", () => {
  const s = profile();
  for (const minutes of [1, 3, 5, 15, 30, 60, 120, 720]) {
    s.minutes = minutes;
    const p = plan(s, hour(0));
    assert.equal(p.activities[0]?.id, "loss");
    assert.equal(p.activities[0]?.op, "learn");
    assert.ok(p.activities.every((a) => a.minutes > 0 && a.reason.length > 10));
    assert.equal(p.reserve, Math.floor(minutes * 0.15));
    assert.equal(p.reserve + p.left + p.activities.reduce((n, a) => n + a.minutes, 0), minutes);
    assert.ok(p.left >= 0);
    if (minutes <= 15) assert.match(p.activities[0]!.reason, /checkpoint|question/i);
  }
  s.recommend = false;
  assert.deepEqual(plan(s, hour(0)).activities, []);
});

test("two goals share one calendar. Deadline, pin, swap, postpone and local midnight change priority", () => {
  const s = profile(35);
  s.goals = [goal("loss", "2026-03-10"), goal("probability", "2026-03-08")];
  const choices = () => plan(s, hour(0)).activities;
  assert.equal(choices()[0]?.id, "probability");
  assert.match(choices()[0]!.reason, /2026-03-08/);
  const alternate = choices()[1]!;
  act(s, { op: "pin", id: alternate.id }, hour(0));
  assert.equal(choices()[0]?.id, "loss");
  act(s, { op: "postpone", id: "loss" }, hour(0));
  assert.ok(!choices().some((a) => a.id === "loss"));
  assert.equal(plan(s, hour(13)).activities[0]?.id, "loss");
  act(s, { op: "pin", id: "" }, hour(13));
  s.goals[0]!.deadline = s.goals[1]!.deadline;
  assert.equal(plan(s, hour(13)).activities[0]?.id, "loss");
  act(s, { op: "focus", id: "probability" }, hour(13));
  assert.equal(plan(s, hour(13)).activities[0]?.id, "probability");
});

test("a distant goal drills down to a ready prerequisite. A project blocker requests an exact detour", () => {
  const s = profile(15);
  s.focus = "research";
  const [first] = plan(s, hour(0)).activities;
  assert.equal(first?.id, "loss");
  assert.match(first!.reason, /Research/i);
  s.paused = true;
  demonstrate(s, "loss");
  assert.equal(plan(s, hour(26)).activities[0]?.id, "autodiff");
  act(s, { op: "build", id: "decoder" }, hour(26));
  act(
    s,
    { op: "block", blocker: "attention", plan: "Compare two read heads.", code: "saved code" },
    hour(26),
  );
  assert.equal(plan(s, hour(26)).activities[0]?.id, "attention");
  assert.match(plan(s, hour(26)).activities[0]!.reason, /decoder|transformer/i);
  act(s, { op: "return", id: "decoder" }, hour(26));
  assert.equal(s.projects[0]!.code, "saved code");
});

test("review windows suppress duplicate dimensions, favor older work and return unused time to goals", () => {
  const s = profile(40);
  demonstrate(s, "loss");
  demonstrate(s, "probability", 24);
  s.focus = "probability";
  const p = plan(s, hour(500));
  assert.deepEqual(
    p.activities.filter((a) => a.review).map((a) => a.id),
    ["loss", "probability"],
  );
  assert.equal(
    p.activities.filter((a) => a.review).reduce((n, a) => n + a.minutes, 0),
    10,
  );
  s.minutes = 15;
  const q = plan(s, hour(500));
  assert.equal(
    q.activities.filter((a) => a.review).reduce((n, a) => n + a.minutes, 0),
    3,
  );
  assert.equal(q.activities[0]?.id, "loss");
  assert.deepEqual(plan(JSON.parse(JSON.stringify(s)), hour(500)), q);
  s.paused = true;
  assert.equal(plan(s, hour(500)).due.length, 0);
  assert.ok(!plan(s, hour(500)).activities.some((a) => a.review));
});

test("verified project evidence selects transfer work, repair or completion instead of repeating theory", () => {
  const s = profile(60);
  demonstrate(s, "loss");
  const current = (n: number) => plan(s, hour(n));
  const activity = (n: number) => current(n).activities.find((a) => a.id === "loss" && a.op === "build");
  assert.ok(!current(26).map[0]!.buildReady);
  assert.ok(activity(26));
  build(s, 26, false, true);
  assert.ok(activity(27)?.advanced);
  build(s, 52, true, true);
  assert.ok(current(52).map[0]!.buildReady);
  assert.ok(!activity(52));
  build(s, 85, false, false);
  assert.ok(!current(85).map[0]!.buildReady);
  assert.ok(activity(85)?.review);
  assert.match(activity(85)!.reason, /repair|rebuild|failed/i);
});

test("cross-topic interests remain visible without making every ML learner study probability", () => {
  const s = profile(60);
  assert.ok(!plan(s, hour(0)).activities.some((a) => a.id === "probability"));
  s.interests = ["probability"];
  assert.ok(plan(s, hour(0)).activities.some((a) => a.id === "probability"));
  act(s, { op: "postpone", id: "probability" }, hour(0));
  assert.ok(!plan(s, hour(0)).activities.some((a) => a.id === "probability"));
});

test("target level five routes a qualified learner to an available teach-back", () => {
  const s = profile(30);
  s.goals = [goal("loss", "2026-03-08", 5)];
  s.paused = true;
  demonstrate(s, "loss");
  const p = plan(s, hour(26));
  assert.equal(p.map[0]!.target, 5);
  assert.equal(p.map[0]!.ready, false);
  assert.equal(p.activities[0]?.op, "teach-start");
  assert.equal(p.activities[0]?.dimension, "derive");
});

test("Saving a track through the command API switches its specific milestone and daily budget back on", () => {
  const s = profile();
  act(
    s,
    { op: "plan", goal: "Fit a line.", milestone: "Check slopes.", minutes: "22", deadline: "2026-03-18" },
    hour(0),
  );
  act(s, { op: "focus", id: "probability" }, hour(0));
  act(
    s,
    {
      op: "plan",
      goal: "Reverse a conditional.",
      milestone: "Build a tree.",
      minutes: "35",
      deadline: "2026-03-08",
    },
    hour(0),
  );
  act(s, { op: "focus", id: "loss" }, hour(0));
  assert.equal(s.minutes, 22);
  assert.equal(s.goal, "Fit a line.");
  assert.equal(s.goals?.length, 2);
  const p = plan(s, hour(0));
  assert.match(p.activities[0]!.reason, /Build a tree/);
  assert.equal(p.reserve + p.left + p.activities.reduce((n, a) => n + a.minutes, 0), 22);
});

test("Calendar dates follow the local day through DST and changing time zones", () => {
  const s = profile();
  record(s, hour(0), "loss", unit("loss").exam[0]!, "assess", "pass");
  assert.equal(plan(s, hour(11)).due.length, 0);
  assert.equal(plan(s, hour(12)).due.length, 1);
  assert.equal(plan(s, hour(12)).day, "2026-03-08");
  assert.equal(plan(s, hour(35)).day, "2026-03-09");
  s.zone = "Pacific/Honolulu";
  assert.equal(plan(s, hour(12)).due.length, 0);
  s.zone = "America/Los_Angeles";
  assert.equal(plan(s, hour(12)).due.length, 1);
});

test("A saved implementation and unverified explanations never certify Build", () => {
  const s = profile();
  act(s, { op: "build", id: "loss" }, hour(0));
  act(s, { op: "commit", plan: "Match finite differences.", code: "def solve(data): return []" }, hour(0));
  for (const [i, t] of [1, 28].entries()) {
    const family = "unverified-" + i;
    record(
      s,
      hour(t),
      "loss",
      { ...unit("loss").transfer, id: family, family, dimension: "implement" },
      "build",
      "pass",
      { evaluator: "human" },
    );
  }
  assert.equal(plan(s, hour(29)).map[0]!.buildReady, false);
  assert.ok(plan(s, hour(29)).activities.some((a) => a.op === "build"));
});

test("A postponed prerequisite cannot be bypassed by automatically opening its dependent goal", () => {
  const s = profile(60);
  s.focus = "decoder";
  act(s, { op: "postpone", id: "loss" }, hour(0));
  const p = plan(s, hour(0));
  assert.ok(!p.activities.some((a) => a.id === "decoder" || a.id === "loss"));
  assert.ok(p.activities.every((a) => unit(a.id).prerequisites.length === 0));
});

test("A shorter complete interest can fit after a goal instead of cutting an unrelated project short", () => {
  const s = profile(30);
  act(s, { op: "build", id: "decoder" }, hour(0));
  act(s, { op: "save", plan: "Test the residual stream." }, hour(0));
  act(s, { op: "focus", id: "loss" }, hour(0));
  act(s, { op: "interest", id: "probability" }, hour(0));
  const p = plan(s, hour(0));
  assert.equal(p.activities[0]?.id, "loss");
  assert.equal(p.activities[1]?.id, "probability");
  assert.equal(p.activities[1]?.minutes, 10);
});
