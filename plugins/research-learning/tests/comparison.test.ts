import test from "node:test";
import assert from "node:assert/strict";
import { act, fresh, type State } from "../src/engine.ts";
import { compare } from "../src/comparison.ts";

const at = (h: number) => new Date(Date.parse("2026-01-01T09:00:00Z") + h * 3_600_000).toISOString();
const design = "prediction-first vs explanation-first";
function register(s: State, skills = "loss,attention", policy = design) {
  act(
    s,
    {
      op: "compare",
      skills,
      design: policy,
      outcome: "I expect a higher delayed pass rate in the first group.",
    },
    at(0),
  );
}
function prediction(s: State, id: string, h: number) {
  act(s, { op: "practice", id }, at(h));
  act(s, { op: "answer", answer: s.task!.items[0]!.answer }, at(h));
}
function explanation(s: State, id: string, h: number) {
  act(s, { op: "focus", id }, at(h));
  act(s, { op: "explain" }, at(h));
}
function exam(s: State, id: string, h: number, miss = -1) {
  act(s, { op: "exam", id }, at(h));
  const items = s.task!.items;
  items.forEach((q, i) =>
    act(s, { op: i === items.length - 1 ? "submit" : "next", answer: i === miss ? "9999" : q.answer }, at(h)),
  );
  act(s, { op: "grade" }, at(h));
}
function enrolled() {
  const s = fresh();
  register(s);
  prediction(s, "loss", 1);
  explanation(s, "attention", 2);
  return s;
}
test("paired held-out outcomes are reproducible, scoped, versioned and observational", () => {
  const s = enrolled();
  exam(s, "loss", 26);
  assert.match(compare(s)[0]!.summary, /0\/0/);
  exam(s, "attention", 27, 0);
  const prior = structuredClone(s);
  const rows = compare(s);
  assert.equal(rows.length, 1);
  assert.match(rows[0]!.title, /prediction-first/);
  assert.match(rows[0]!.summary, /prediction-first 2\/2/);
  assert.match(rows[0]!.summary, /explanation-first 1\/2/);
  assert.match(rows[0]!.summary, /matched-v1/);
  assert.match(rows[0]!.summary, /selection/i);
  assert.match(rows[0]!.summary, /small/i);
  assert.deepEqual(prior, s);
  assert.deepEqual(compare(JSON.parse(JSON.stringify(s))), rows);
  exam(s, "loss", 60);
  exam(s, "attention", 60);
  assert.match(compare(s)[0]!.summary, /explanation-first 1\/2/);
});

test("pre-enrollment attempts and wrong-order interventions cannot be silently relabeled", () => {
  const s = fresh();
  prediction(s, "loss", -100);
  explanation(s, "attention", -100);
  exam(s, "loss", -50);
  exam(s, "attention", -50);
  register(s);
  explanation(s, "loss", 1);
  prediction(s, "attention", 1);
  exam(s, "loss", 30);
  exam(s, "attention", 30);
  const summary = compare(s)[0]!.summary;
  assert.match(summary, /0\/0/);
  assert.match(summary, /order/i);
});

test("match only shared dimensions, exclude disclosures, unknown provenance, disputed and model grades", () => {
  const initial = enrolled();
  exam(initial, "loss", 26);
  exam(initial, "attention", 27, 0);
  for (const change of [
    { helpUsed: 1 },
    { helpUsed: "unknown" },
    { uncued: false },
    { revealed: true },
    { provisional: true },
    { evaluator: "model" },
    { familyId: "invented" },
    { itemId: "invented" },
    { verdict: "disputed" },
    { delayed: false },
    { instructionAt: at(25) },
    { profileId: "other" },
    { mode: "practice" },
    { rubricVersion: "old-bank" },
  ]) {
    const s = structuredClone(initial);
    Object.assign(
      s.evidence.find((e) => e.skillId === "loss" && e.mode === "assess" && e.dimension === "derive")!,
      change,
    );
    const summary = compare(s)[0]!.summary;
    assert.match(summary, /prediction-first 1\/1/, JSON.stringify(change));
    assert.match(summary, /explanation-first 1\/1/, JSON.stringify(change));
  }
  initial.disclosures!.push({ at: at(25), skill: "loss", family: "general", kind: "lesson" });
  assert.match(compare(initial)[0]!.summary, /0\/0/);
});

test("a resolved challenge counts the verified grade once even if the learner proposed a pass", () => {
  const s = enrolled();
  exam(s, "loss", 26);
  exam(s, "attention", 27, 1);
  const row = s.evidence.at(-1)!;
  act(s, { op: "challenge", id: row.id, reason: "Recheck rounding." }, at(29));
  assert.match(compare(s)[0]!.summary, /explanation-first 1\/1/);
  const reversed = structuredClone(s);
  act(
    s,
    { op: "resolve", id: s.evidence.at(-1)!.id, verdict: "fail", reason: "Outside tolerance on review." },
    at(30),
  );
  assert.match(compare(s)[0]!.summary, /explanation-first 1\/2/);
  act(
    reversed,
    {
      op: "resolve",
      id: reversed.evidence.at(-1)!.id,
      verdict: "pass",
      reason: "Request an alternate grade.",
    },
    at(30),
  );
  assert.equal(reversed.evidence.at(-1)?.verdict, "fail");
  assert.match(compare(reversed)[0]!.summary, /explanation-first 1\/2/);
});

test("project and prerequisite assignments follow actual committed revisions and prerequisite activity", () => {
  const s = fresh();
  register(s, "autodiff,decoder", "project-first vs prerequisite-first");
  const commit = (id: string, h: number) => {
    act(s, { op: "build", id }, at(h));
    act(s, { op: "commit", plan: "Test the smallest example.", code: "def solve(data): return data" }, at(h));
  };
  commit("autodiff", 1);
  prediction(s, "loss", 2);
  explanation(s, "attention", 2);
  commit("decoder", 3);
  prediction(s, "autodiff", 4);
  prediction(s, "decoder", 4);
  exam(s, "autodiff", 30, 0);
  exam(s, "decoder", 30);
  assert.match(compare(s)[0]!.summary, /project-first 1\/2/);
  assert.match(compare(s)[0]!.summary, /prerequisite-first 2\/2/);
  s.projects[0]!.history = [];
  assert.match(compare(s)[0]!.summary, /0\/0/);
});
test("unsupported legacy records do not fabricate comparison groups", () => {
  const s = fresh();
  assert.deepEqual(compare(s), []);
  for (const skills of ["loss", "loss,loss", "loss,undefined", "loss,attention,decoder", "loss,,attention"]) {
    s.comparisons = [{ design, skills, outcome: "retention", at: at(0) }];
    assert.match(compare(s)[0]!.summary, /unavailable/i);
  }
});

test("exact 24 hour boundary and a new registration prevent backdating or carrying scores forward", () => {
  const s = enrolled();
  exam(s, "loss", 25);
  exam(s, "attention", 26);
  assert.match(compare(s)[0]!.summary, /prediction-first 2\/2/);
  act(s, { op: "compare", skills: "loss,attention", design, outcome: "Replicate." }, at(30));
  const results = compare(s);
  assert.match(results[0]!.summary, /prediction-first 2\/2/);
  assert.match(results[1]!.summary, /prediction-first 0\/0/);
});

test("each pair is matched independently and no score can fill a different pair", () => {
  const s = fresh();
  register(s, "loss,attention,autodiff,bigram");
  prediction(s, "loss", 1);
  prediction(s, "autodiff", 1);
  explanation(s, "attention", 2);
  explanation(s, "bigram", 2);
  exam(s, "loss", 28);
  exam(s, "bigram", 29);
  assert.match(compare(s)[0]!.summary, /0\/0/);
  exam(s, "attention", 30, 0);
  exam(s, "autodiff", 30, 1);
  assert.match(compare(s)[0]!.summary, /prediction-first 3\/4/);
  assert.match(compare(s)[0]!.summary, /explanation-first 3\/4/);
});

test("grading an immediate submission days later cannot turn it into a delayed comparison", () => {
  const s = enrolled();
  act(s, { op: "exam", id: "loss" }, at(3));
  const items = s.task!.items;
  items.forEach((q, i) =>
    act(s, { op: i === items.length - 1 ? "submit" : "next", answer: q.answer }, at(3)),
  );
  act(s, { op: "grade" }, at(90));
  exam(s, "attention", 91);
  assert.match(compare(s)[0]!.summary, /0\/0/);
});
test("mixed finals are separate from the unit instruments", () => {
  const s = enrolled();
  act(s, { op: "final" }, at(40));
  const items = s.task!.items;
  items.forEach((q, i) =>
    act(s, { op: i === items.length - 1 ? "submit" : "next", answer: q.answer }, at(40)),
  );
  act(s, { op: "grade" }, at(40));
  assert.match(compare(s)[0]!.summary, /0\/0/);
});
