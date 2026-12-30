import test from "node:test";
import assert from "node:assert/strict";
import { act, fresh, present, type State } from "../src/engine.ts";
import { plan } from "../src/planner.ts";
import { units } from "../src/curricula.ts";
import { teach, validateTeach } from "../src/teach.ts";

const base = Date.parse("2026-03-07T08:00:00Z");
const time = (hours: number) => new Date(base + hours * 3_600_000).toISOString();
function qualify(skill = "loss") {
  const s = fresh();
  for (const hour of [0, 25]) {
    act(s, { op: "exam", id: skill }, time(hour));
    const items = s.task!.items;
    items.forEach((q, i) =>
      act(s, { op: i === items.length - 1 ? "submit" : "next", answer: q.answer }, time(hour)),
    );
    act(s, { op: "grade" }, time(hour));
  }
  return s;
}
const start = (s: State, dimension = "derive", hour = 26) => {
  teach(s, { op: "teach-start", dimension }, time(hour));
  return s.teach!.at(-1)!;
};
const review = {
  op: "teach-review",
  verdict: "pass",
  reviewer: "A. Reviewer",
  reason: "Opposing derivatives cancel at w = 0 even though both residuals are nonzero.",
};
const answer =
  "Suppose x=1 for two records with y=1 and y=−1. At zero the derivatives are −2 and +2 but the squared errors are both one.";
test("Rubric appears only after committing the answer, never on start or abandonment", () => {
  assert.throws(() => start(fresh()), /level 4/i);
  const s = qualify();
  assert.throws(() => start(s, "implement"));
  const t = start(s);
  assert.ok(validateTeach(t));
  const rubric = units[0]!.teachBack![0]!.rubric;
  assert.ok(!JSON.stringify(present(s, time(26))).includes(rubric));
  assert.throws(() => start(s));
  assert.throws(() => teach(s, { ...review, id: t.id }, time(26)));
  assert.throws(() => teach(s, { op: "teach-submit", id: t.id, answer: "   " }, time(26)));
  teach(s, { op: "teach-leave", id: t.id }, time(26));
  assert.equal(t.status, "abandoned");
  assert.ok(validateTeach(t));
  assert.equal(t.rubric, undefined);
  const next = start(s);
  assert.notEqual(t.question, next.question);
  assert.equal(s.evidence.length, 4);
});

test("Two real exam passes per dimension, then two spaced human reviews per dimension earn level five", () => {
  let s = qualify();
  const level = () => plan(s, time(96)).map[0]!.level;
  assert.equal(level(), 4);
  const responses = [
    [26, "derive", answer, review.reason],
    [
      27,
      "transfer",
      "For L(x)=x² and step 1, x becomes −x. At step 0.25 the distance halves instead.",
      "Correct signed multiplier, explicit comparison of magnitudes and contraction.",
    ],
    [
      52,
      "derive",
      "All residuals are −y. The normal equation is 0w=0 and every slope has the same cost.",
      "Correct degeneracy argument using both predictions and the normal equation.",
    ],
    [
      77,
      "transfer",
      "At w=0 with x=1 and targets ±1 the batch slope is zero. A single example moves w by ±2η. Halve η to halve the jumps.",
      "Correct contrasting update sizes and a testable single-factor intervention.",
    ],
  ] as const;
  for (const [hour, dimension, response, rationale] of responses) {
    const t = start(s, dimension, hour);
    const id = t.id;
    const before = s.evidence.length;
    teach(s, { op: "teach-submit", id, answer: response }, time(hour));
    assert.equal(t.status, "submitted");
    assert.ok(validateTeach(t));
    assert.ok(t.rubric);
    assert.equal(s.evidence.length, before);
    assert.throws(() => teach(s, { op: "teach-submit", id, answer: "rewrite" }, time(hour)));
    assert.throws(() => teach(s, { ...review, id, reason: "" }, time(hour)));
    assert.throws(() => teach(s, { ...review, id, reviewer: "" }, time(hour)));
    assert.throws(() => teach(s, { ...review, id, verdict: "maybe" }, time(hour)));
    s = JSON.parse(JSON.stringify(s));
    teach(s, { ...review, id, reason: rationale }, time(hour + 1));
    assert.ok(validateTeach(s.teach!.at(-1)));
    assert.throws(() => teach(s, { ...review, id }, time(hour + 1)));
    assert.equal(s.evidence.length, before + 1);
    const e = s.evidence.at(-1)!;
    assert.equal(e.evaluator, "human");
    assert.equal(e.occurredAt, time(hour));
    assert.equal(e.attemptId, id);
    assert.ok(e.teachBack && e.edge && e.helpUsed === 0);
    assert.throws(() => start(s, dimension, hour + 23), /24 hours|level 5/i);
    assert.equal(level(), hour === 77 ? 5 : 4);
  }
  assert.equal(new Set(s.evidence.slice(-4).map((e) => e.familyId)).size, 4);
});
test("A changed response, unknown record, or changed rubric cannot pass validation", () => {
  const s = qualify();
  const t = start(s);
  assert.ok(!validateTeach(null));
  assert.ok(!validateTeach({ ...t, rubric: "spoiler" }));
  assert.ok(!validateTeach({ ...t, skill: "unknown" }));
  assert.ok(!validateTeach({ ...t, question: "Tampered?" }));
  teach(s, { op: "teach-submit", id: t.id, answer }, time(27));
  assert.ok(!validateTeach({ ...t, answer: "changed" }));
  assert.ok(!validateTeach({ ...t, rubric: "changed" }));
  assert.ok(!validateTeach({ ...t, submitted: time(4) }));
  teach(
    s,
    {
      ...review,
      id: t.id,
      verdict: "partial",
      reason: "The derivation stops before accounting for the example.",
    },
    time(28),
  );
  assert.equal(s.evidence.at(-1)?.verdict, "partial");
  assert.ok(!plan(s, time(28)).map[0]!.ready);
});

test("All eight units have distinct boundary cases, with no recycled prompt after exhaustion", () => {
  const prompts = new Set<string>();
  for (const u of units) {
    const s = qualify(u.id);
    for (const dim of u.required) {
      for (let i = 0; i < 3; i++) {
        const t = start(s, dim);
        assert.ok(!prompts.has(t.question));
        prompts.add(t.question);
        assert.match(t.question, /^[^?]+\?$/);
        teach(s, { op: "teach-leave", id: t.id }, time(26));
      }
      assert.throws(() => start(s, dim), /exhaust/i);
    }
  }
});

test("A delayed reviewer cannot manufacture a delayed check or ignore later disclosures", () => {
  const s = qualify();
  const { id } = start(s);
  teach(s, { op: "teach-submit", id, answer }, time(26));
  s.disclosures!.push({ skill: "loss", family: "general", at: time(49), kind: "lesson" });
  teach(s, { ...review, id }, time(52));
  const e = s.evidence.at(-1)!;
  assert.equal(e.occurredAt, time(26));
  assert.equal(e.delayed, false);
  assert.equal(e.instructionAt, time(25));
  assert.throws(() => start(s, "derive", 53), /24 hours/);
  assert.ok(start(s, "derive", 73));
});
