import test from "node:test";
import assert from "node:assert/strict";
import { fresh, act, present } from "../src/engine.ts";
import { units } from "../src/curricula.ts";
test("placement keeps answers private, incorrect reasoning is never independent", () => {
  const s = fresh(),
    now = "2026-01-01T00:00:00.000Z";
  const send = (op: string, fields = {}) => act(s, { op, ...fields }, now);
  send("learn");
  for (const item of units[0]!.diagnostic) {
    assert.equal(present(s, now).task?.question, item.question);
    assert.equal(s.feedback, "");
    send("answer", { answer: item.answer, thinking: "majority vote" });
  }
  assert.equal(s.evidence[0]?.verdict, "partial");
  assert.ok(s.task?.items[0]?.question.includes("sum"));
});

test("a hint survives skipping, and a paused question cannot be selected concurrently", () => {
  const s = fresh(),
    now = "2026-01-01T00:00:00.000Z";
  const send = (op: string, fields = {}) => act(s, { op, ...fields }, now);
  send("practice");
  const first = s.task!.items[0]!;
  send("hint");
  send("skip");
  send("practice");
  assert.notEqual(s.task!.items[0]!.family, first.family);
  const other = s.task!.items[0]!;
  send("pause");
  send("practice");
  assert.notEqual(s.task!.items[0]!.family, other.family);
  send("skip");
  for (let i = 0; i < 8; i++) {
    send("practice");
    const chosen = s.task!.items[0]!;
    send("answer", { answer: chosen.answer });
    if (chosen.family === first.family) {
      assert.notEqual(s.evidence.at(-1)!.helpUsed, 0);
      assert.equal(s.evidence.at(-1)!.uncued, false);
      return;
    }
  }
  assert.fail("Did not reach the previously disclosed family");
});
test("an overnight wait after seeing or submitting a question cannot manufacture delayed credit", () => {
  const s = fresh();
  let time = Date.parse("2026-01-01T00:00:00Z");
  const send = (op: string, fields = {}) => act(s, { op, ...fields }, new Date(time).toISOString());
  send("explain");
  send("exam");
  const items = s.task!.items;
  time += 26 * 3600000;
  for (const [i, item] of items.entries())
    send(i === items.length - 1 ? "submit" : "next", { answer: item.answer });
  time += 26 * 3600000;
  send("grade");
  assert.ok(s.evidence.every((e) => !e.delayed));
  assert.equal(Date.parse(s.evidence.at(-1)!.occurredAt), time - 26 * 3600000);
  send("exam");
  for (const [i, item] of s.task!.items.entries()) send(i ? "submit" : "next", { answer: item.answer });
  send("grade");
  assert.ok(s.evidence.every((e) => !e.delayed));
});
test("a learner claiming a pass after a failed exam cannot certify the attempt", () => {
  const s = fresh(),
    now = "2026-01-01T00:00:00.000Z";
  const send = (op: string, fields = {}) => act(s, { op, ...fields }, now);
  send("exam");
  send("next", { answer: "wrong" });
  send("submit", { answer: "wrong" });
  send("grade");
  send("challenge", { id: s.evidence[0]!.id, reason: "I used a different convention" });
  send("resolve", { id: s.evidence.at(-1)!.id, reason: "Different units", verdict: "pass" });
  const v = present(s, now).view!;
  assert.ok(v.current.every((e) => e.verdict === "fail"));
  assert.equal(v.stats.independent.passes, 0);
});
test("exact misconception, negation, missing justification and guided recheck", () => {
  const now = "2026-01-01T00:00:00.000Z";
  for (const thinking of ["Two examples favor an increase", "majority vote decides, not the average"]) {
    const s = fresh();
    act(s, { op: "practice" }, now);
    act(s, { op: "answer", answer: s.task!.items[0]!.answer, thinking }, now);
    assert.equal(s.evidence[0]!.verdict, "partial");
    assert.equal(s.task!.stage, "repair");
  }
  const s = fresh();
  act(s, { op: "learn" }, now);
  for (const q of units[0]!.diagnostic) act(s, { op: "answer", answer: q.answer }, now);
  act(s, { op: "learn" }, now);
  act(s, { op: "answer", answer: s.task!.items[0]!.answer }, now);
  assert.equal(s.evidence.at(-1)!.verdict, "partial");
  assert.match(s.task!.prompt, /Reasoning/);
  const q = s.task!.items[0]!;
  for (let n = 0; n < 2; n++) act(s, { op: "answer", answer: "-999" }, now);
  assert.equal(s.task!.prompt, q.explanation);
  assert.notEqual(s.task!.items[0]!.id, q.id);
});
test("import rejects a foreign course, a future event, and an excluded source", () => {
  const s = fresh(),
    now = "2026-01-01T00:00:00.000Z";
  act(s, { op: "practice" }, now);
  act(s, { op: "answer", answer: "0" }, now);
  const event = s.evidence[0]!;
  const target = fresh();
  const load = (extra: object) =>
    act(
      target,
      { op: "import", data: JSON.stringify({ version: 1, evidence: [{ ...event, ...extra }] }) },
      now,
    );
  assert.throws(() => load({ courseId: "fake" }));
  assert.throws(() => load({ occurredAt: "2030-01-01T00:00:00.000Z" }));
  target.excluded.push("private");
  load({ source: { anchor: "local", sessionId: "private" } });
  assert.equal(target.evidence.length, 0);
});
test("pausing placement never turns a partial diagnostic into a grade preview", () => {
  const s = fresh(),
    now = "2026-01-01T00:00:00.000Z";
  act(s, { op: "learn" }, now);
  act(s, { op: "answer", answer: "-10" }, now);
  act(s, { op: "pause" }, now);
  assert.equal(present(s, now).view!.current.length, 0);
  act(s, { op: "learn" }, now);
  assert.equal(s.task!.index, 1);
  assert.equal(s.task!.stage, "placement");
});
