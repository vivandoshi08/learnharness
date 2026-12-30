import assert from "node:assert/strict";
import test from "node:test";
import { act, fresh, present, record, unit, type State } from "../src/engine.ts";

const hour = (i: number) => new Date(Date.parse("2026-03-07T20:00:00Z") + i * 3_600_000).toISOString();
const ask = { op: "ask", topic: "Errors", question: "What changes with units?" };
const reply = { op: "reply", answer: "I would measure the absolute error." };
const view = (s: State, h = 0) => present(s, hour(h)).view!;
const companion = (s: State, h = 0) => view(s, h).companion;

test("diagnostic, next question, provisional gap and resolution leave the skill map unchanged", () => {
  const s = fresh();
  const before = view(s).map;
  assert.equal(companion(s).next?.op, "diagnostic");
  act(s, ask, hour(0));
  const id = s.dialogue![0]!.id;
  act(
    s,
    { ...reply, ...ask, op: "advance", id, confidence: "0", gap: "Check units", topic: "Scaling" },
    hour(0),
  );
  const c = companion(s);
  assert.equal(c.active.confidence, 0);
  assert.equal(c.topic, "Scaling");
  assert.equal(c.next?.turn, s.dialogue![1]!.id);
  assert.equal(c.next?.op, "continue");
  act(s, { op: "close-question" }, hour(1));
  assert.equal(companion(s, 1).next?.turn, id);
  assert.equal(companion(s, 1).next?.op, "probe");
  act(s, ask, hour(1));
  act(s, { ...reply, resolves: id }, hour(2));
  assert.deepEqual(companion(s, 2).gaps, []);
  assert.equal(companion(s, 2).active.replies, 2);
  assert.deepEqual(view(s, 2).map, before);
  assert.deepEqual(s.evidence, []);
});

test("hints, post-answer feedback and recall windows are separate across the DST transition", () => {
  const s = fresh();
  s.zone = "America/Los_Angeles";
  act(s, ask, hour(0));
  act(s, { op: "assist", note: "Change the scale" }, hour(0));
  act(s, reply, hour(0));
  act(s, ask, hour(1));
  act(s, reply, hour(1));
  act(s, { op: "assist", id: s.dialogue!.at(-1)!.id, note: "Explanation" }, hour(2));
  const c = companion(s, 25);
  assert.equal(c.active.feedback, 1);
  assert.equal(c.active.prompted, 1);
  assert.equal(c.active.recallAt, hour(26));
  assert.equal(c.next?.op, "review");
  assert.deepEqual(c.recallDue, []);
  assert.deepEqual(companion(s, 26).recallDue, ["loss"]);
  record(s, hour(27), "loss", unit("loss").practice[0]!, "practice", "pass");
  assert.equal(companion(s, 27).active.recallAt, undefined);
  assert.equal(companion(s, 27).active.checks, 1);
  assert.equal(view(s, 27).map[0]!.level, null);
});

test("preferences and required repair take priority over discussion recall", () => {
  const s = fresh();
  act(s, ask, hour(0));
  act(s, reply, hour(0));
  act(s, { op: "pin", id: "probability" }, hour(1));
  assert.equal(companion(s, 25).next?.id, "probability");
  act(s, { op: "pin", id: "" }, hour(1));
  record(s, hour(20), "probability", unit("probability").practice[0]!, "practice", "fail");
  assert.equal(companion(s, 25).next?.id, "probability");
  act(s, { op: "postpone", id: "probability" }, hour(25));
  assert.equal(companion(s, 25).next?.id, "loss");
  s.paused = true;
  assert.deepEqual(companion(s, 25).recallDue, []);
  assert.notEqual(companion(s, 25).next?.op, "review");
  s.paused = false;
  act(s, { op: "postpone", id: "loss" }, hour(25));
  assert.notEqual(companion(s, 25).next?.id, "loss");
  s.recommend = false;
  assert.equal(companion(s, 70).next, null);
});

test("imported discussion cannot create a local gap, recall, or checked skill", () => {
  const s = fresh();
  act(s, ask, hour(0));
  act(s, { ...reply, gap: "Imported" }, hour(0));
  s.dialogue![0]!.imported = true;
  const c = companion(s, 48);
  assert.equal(c.gaps.length, 0);
  assert.equal(c.active.replies, 0);
  assert.deepEqual(c.recallDue, []);
  assert.equal(c.active.checks, 0);
  act(s, { op: "exam" }, hour(49));
  assert.equal(present(s, hour(49)).view, undefined);
});

test("the opening discussion completes before recommending a checked exercise", () => {
  const s = fresh();
  for (let i = 1; i <= 5; i++) {
    act(s, { ...ask, topic: "Diagnostic " + i + " of 5" }, hour(i));
    assert.equal(companion(s, i).next?.op, "continue");
    act(s, reply, hour(i));
    if (i < 5) {
      assert.equal(companion(s, i).next?.op, "diagnostic");
      assert.equal(companion(s, i).active.recallAt, undefined);
    }
  }
  assert.equal(companion(s, 5).next?.op, "review");
  assert.equal(companion(s, 5).active.recallAt, hour(29));
});
