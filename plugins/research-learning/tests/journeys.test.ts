import assert from "node:assert/strict";
import test from "node:test";
import { fresh, act, checkpoint, present, type State, type Input } from "../src/engine.ts";
import { units, integrative } from "../src/curricula.ts";
import { plan } from "../src/planner.ts";

function fixture() {
  let state = fresh();
  state.zone = "America/Los_Angeles";
  let clock = Date.parse("2026-03-07T20:00:00.000Z");
  const now = () => new Date(clock).toISOString();
  const send = (op: string, data: Omit<Input, "op"> = {}) => act(state, { op, ...data }, now());
  // Model a fresh process reading only persisted JSON. Storage durability has its own suite.
  const reload = () => {
    state = JSON.parse(JSON.stringify(state)) as State;
  };
  function sit(id: string, wrong = -1) {
    send(id === "final" ? "final" : "exam", id === "final" ? {} : { id });
    const { items, skills } = state.task!;
    const initial = state.evidence.length;
    for (const [i, item] of items.entries()) {
      const publicView = present(state, now());
      assert.equal(publicView.task?.question, item.question);
      assert.equal(publicView.task?.help, 0);
      assert.ok(!JSON.stringify(publicView).includes(item.explanation));
      assert.ok(!JSON.stringify(checkpoint(state, now())).includes(item.explanation));
      assert.throws(() => send("hint"));
      const answer = i === wrong ? "987654" : item.answer;
      send("draft", { answer });
      reload();
      assert.equal(present(state, now()).task?.entry.answer, answer);
      send(i + 1 === items.length ? "submit" : "next", { answer, confidence: "95" });
      assert.equal(state.evidence.length, initial);
    }
    reload();
    assert.equal(state.task?.status, "submitted");
    assert.throws(() => send("submit", { answer: "123" }));
    send("grade");
    assert.equal(state.evidence.length, initial + items.length);
    assert.deepEqual(
      state.evidence.slice(initial).map((e) => e.skillId),
      skills,
    );
    assert.deepEqual(
      state.evidence.slice(initial).map((e) => e.verdict),
      items.map((_, i) => (i === wrong ? "fail" : "pass")),
    );
    assert.throws(() => act(structuredClone(state), { op: "grade" }, now()));
    assert.equal(state.evidence.length, initial + items.length);
  }
  return {
    send,
    now,
    reload,
    sit,
    state: () => state,
    advance: (hours: number) => {
      clock += hours * 3600000;
    },
    view: () => present(state, now()),
    projection: () => plan(state, now()),
    skill: (id: string) => plan(state, now()).map.find((s) => s.id === id)!,
  };
}

test("Correct gradient, mistaken vote rule, targeted repair, one disclosed step, delayed checks and contested regression", () => {
  const f = fixture();
  f.send("learn");
  for (const [i, answer] of ["-10", "10", "1"].entries()) {
    assert.equal(f.view().task?.index, i);
    assert.equal(f.view().task?.prompt, "");
    assert.doesNotMatch(JSON.stringify(f.view()), /"verdict"|"codeBrief"|"current"|"evidence"/);
    assert.throws(() => f.send("tell"));
    f.send("answer", { answer, confidence: "98", thinking: i ? "" : "A majority vote sets the sign." });
    f.reload();
  }
  assert.equal(f.state().evidence[0]?.verdict, "partial");
  assert.equal(f.skill("loss").level, null);
  for (const [fragment, answer] of [
    ["sum", "6"],
    ["subtract", "decrease"],
    ["cancel", "no"],
  ] as const) {
    assert.ok(f.view().task?.question.includes(fragment));
    f.send("answer", { answer });
  }
  assert.equal(f.skill("loss").level, null);
  f.send("practice");
  f.send("hint");
  f.send("answer", { answer: "2.5" });
  assert.equal(f.state().evidence.at(-1)?.helpUsed, 2);
  f.send("practice");
  f.send("tell");
  assert.ok(f.state().evidence.at(-1)?.revealed);
  assert.equal(f.skill("loss").level, null);
  f.advance(25);
  f.sit("loss");
  assert.ok(
    f
      .state()
      .evidence.slice(-2)
      .every((e) => e.delayed),
  );
  assert.ok(!f.skill("loss").ready);
  f.advance(24);
  f.sit("loss");
  assert.equal(f.skill("loss").level, 4);
  f.advance(24 * 50);
  assert.ok(f.projection().due.some((x) => x.skillId === "loss" && x.stale));
  f.send("review", { id: "loss" });
  f.send("answer", { answer: "999", confidence: "100" });
  const failure = f.state().evidence.at(-1)!;
  const dimension = () => f.skill("loss").states.find((d) => d.dimension === failure.dimension)!;
  for (let i = 0; i < 2; i++) {
    f.reload();
    assert.equal(dimension().level, 3);
    assert.equal(dimension().peak, 4);
    assert.ok(dimension().repair);
  }
  f.send("challenge", { id: failure.id, reason: "The instrument used different units." });
  assert.ok(dimension().pending);
  f.send("resolve", {
    id: f.state().evidence.at(-1)!.id,
    verdict: "fail",
    reason: "Rechecked units against the frozen prompt.",
  });
  assert.equal(dimension().level, 3);
  assert.ok(!dimension().pending);
  f.advance(24);
  // The other overdue dimension can precede a recent failure in the oldest-first queue.
  for (let i = 0; i < 2 && dimension().repair; i++) {
    f.send("review", { id: "loss" });
    f.send("answer", { answer: f.state().task!.items[0]!.answer });
  }
  assert.equal(dimension().repair, false);
  assert.equal(dimension().level, 3);
  f.advance(24);
  f.sit("loss");
  assert.equal(f.skill("loss").level, 4);
  const data = JSON.stringify(checkpoint(f.state(), f.now()));
  const other = fixture();
  other.advance(24 * 60);
  other.send("import", { data });
  other.send("import", { data });
  assert.equal(other.state().evidence.length, f.state().evidence.length);
  assert.ok(other.state().evidence.every((e) => e.provisional));
  assert.equal(other.skill("loss").level, null);
});

test("Seven units from scalar fitting to research, delayed checks, failed mixed final, fresh integrative retry", () => {
  const f = fixture();
  for (const u of units.slice(0, 7)) {
    f.send("learn", { id: u.id });
    for (const item of u.diagnostic) f.send("answer", { answer: item.answer });
    assert.equal(f.skill(u.id).level, null);
    f.sit(u.id);
    assert.ok(!f.skill(u.id).ready);
    f.advance(25);
    f.sit(u.id);
    assert.ok(f.skill(u.id).ready, u.id);
  }
  f.sit("final", 7);
  assert.ok(!f.state().feedback.includes("Course target demonstrated"));
  assert.equal(f.state().evidence.at(-1)?.itemId, integrative[0]?.id);
  assert.ok(
    f
      .projection()
      .map.slice(0, 7)
      .every((s) => s.ready),
  );
  assert.ok(!f.projection().activities.some((a) => a.id === "integration" && a.op === "review"));
  f.sit("final");
  assert.match(f.state().feedback, /Theory final passed. Independent project checks remain/);
  assert.equal(f.state().evidence.at(-1)?.itemId, integrative[1]?.id);
  const seen = f.state().seen;
  assert.equal(seen.length, new Set(seen).size);
  assert.throws(() => f.send("final"), /exhaust/i);
  assert.equal(f.state().task, null);
});

test("A probability learner can pass using a plain-language fraction without inheriting ML credit", () => {
  const f = fixture();
  f.send("learn", { id: "probability" });
  f.send("answer", { answer: "3/8" });
  f.send("answer", { answer: "40%" });
  f.send("answer", { answer: "0.06" });
  assert.ok(f.state().evidence.every((e) => e.verdict === "pass" && e.provisional));
  f.sit("probability");
  f.advance(25);
  f.sit("probability");
  assert.equal(f.skill("probability").level, 4);
  assert.equal(f.skill("loss").level, null);
});

test("A novice can pause, resume, request help and leave with no independent credit", () => {
  const f = fixture();
  f.send("learn");
  for (let i = 0; i < 3; i++) f.send("answer", { answer: "unsure", confidence: "0" });
  assert.ok(f.skill("loss").states.every((d) => d.placement === 0));
  f.send("learn");
  const id = f.view().task!.id;
  f.send("pause", { answer: "not sure", thinking: "I am mixing up the two means." });
  f.reload();
  f.send("resume", { id });
  assert.equal(f.view().task?.entry.answer, "not sure");
  f.send("tell");
  f.send("learn");
  assert.equal(f.view().task?.prompt, "");
  f.send("skip");
  f.send("exam");
  f.send("leave");
  assert.ok(!f.skill("loss").ready);
  assert.equal(f.view().view?.stats.abandoned, 1);
});

test("A blocked project resumes its exact artifact and never gains credit merely by saving code", () => {
  const f = fixture();
  const draft = { code: "def solve(data):\n    return 0", plan: "Compare against a scalar loop." };
  f.send("build", { id: "attention" });
  assert.throws(() => f.send("critique", draft));
  f.send("commit", draft);
  f.send("block", { ...draft, blocker: "bigram" });
  f.reload();
  assert.equal(f.state().focus, "bigram");
  assert.ok(f.projection().activities.some((a) => a.id === "bigram"));
  f.send("explain");
  f.send("return", { id: "attention" });
  assert.equal(f.state().projects[0]?.code, draft.code);
  f.send("critique", draft);
  assert.ok(f.state().projects[0]?.help);
  assert.equal(f.skill("attention").level, null);
});

test("A defensible alternative routing mechanism survives revisions without a novelty or mastery claim", () => {
  const f = fixture();
  f.send("focus", { id: "attention" });
  const reference = units[4]!.reference;
  const proposal = {
    assumptions: "Keys have few collisions.",
    priorKnowledge: "Known exact lookup.",
    mechanism: "Use a sparse dictionary over prior values.",
    alternativeOrReason: "Use a learned similarity function.",
    prediction: "Exact lookup wins on unique keys and loses on noisy ones.",
    confidence: "65",
    intervention: "Add one symbol error.",
    controls: "Same queries, values and order.",
    falsification: "No change on noisy keys.",
    baseline: "Most recent entry.",
    dataset: "synthetic-v1",
    seed: "34",
    codeRevision: "r1",
  };
  f.send("propose", proposal);
  f.reload();
  const exp = f.state().experiments[0]!;
  assert.ok(!JSON.stringify(f.view()).includes(reference));
  const result = {
    id: exp.id,
    outcome: "inconclusive",
    results: "Matched on clean keys.",
    alternativeExplanation: "No difficult distractors.",
    reflection: "Retest before updating.",
    nextQuestion: "What if two keys match?",
  };
  f.send("result", result);
  f.send("result", { ...result, results: "Matched within one example after recount." });
  f.reload();
  assert.equal(f.view().view?.experiments[0]?.reference, reference);
  assert.equal(f.state().experiments[0]?.results.length, 2);
  assert.equal(f.state().experiments[0]?.proposal.prediction, proposal.prediction);
  assert.deepEqual(
    f.state().evidence.map((e) => e.verdict),
    ["ungraded"],
  );
  assert.equal(f.skill("attention").level, null);
  f.sit("attention");
  f.advance(25);
  f.sit("attention");
  assert.ok(f.skill("attention").ready, "An ungraded journal entry must not block unrelated dimensions");
});

test("Strong transfer with weak mathematics leaves the derivation gap visible", () => {
  const f = fixture();
  f.sit("loss", 0);
  f.advance(25);
  f.sit("loss", 0);
  const skill = f.skill("loss");
  assert.equal(skill.states.find((d) => d.dimension === "transfer")?.level, 4);
  assert.equal(skill.states.find((d) => d.dimension === "derive")?.repair, true);
  assert.ok(!skill.ready);
  assert.ok(f.projection().activities.some((a) => a.id === "loss" && a.op === "review"));
});

test("Repeated requests for hints never produce independent mastery", () => {
  const f = fixture();
  f.send("support", { help: "2" });
  for (let i = 0; i < 5; i++) {
    f.send("practice");
    const answer = f.state().task!.items[0]!.answer;
    f.send("hint");
    assert.ok(f.view().task?.prompt);
    f.send("answer", { answer });
    f.advance(25);
  }
  assert.ok(f.state().evidence.every((e) => e.helpUsed === 2 && !e.uncued));
  assert.ok(!f.skill("loss").ready);
  assert.ok(f.skill("loss").states.every((d) => d.independentIds.length === 0));
});

test("A confident error remains visible in observed calibration and produces repair work", () => {
  const f = fixture();
  f.sit("loss", 1);
  const stats = f.view().view!.stats;
  assert.equal(stats.calibration.predicted, 0.95);
  assert.equal(stats.calibration.observed, 0.5);
  assert.equal(stats.calibration.total, 2);
  assert.ok(f.projection().due.some((d) => d.dimension === "transfer" && d.repair));
});

test("Knowing the derivation and transfer does not certify implementation", () => {
  const f = fixture();
  f.sit("autodiff");
  f.advance(25);
  f.sit("autodiff");
  assert.equal(f.skill("autodiff").level, 4);
  f.send("build", { id: "autodiff" });
  f.send("commit", {
    plan: "Compute every gradient independently.",
    code: "def solve(data):\n    return None",
  });
  assert.equal(f.view().view?.stats.projects.total, 0);
  assert.ok(!f.skill("autodiff").states.some((d) => d.dimension === "implement" && d.level === 4));
});

test("Original and independent policies preserve the learner’s instruction choice", () => {
  const f = fixture();
  const settings = { zone: "UTC", offsets: "1,3,7,14,30" };
  f.send("settings", { ...settings, policy: "Original" });
  f.send("learn");
  assert.equal(f.state().task, null);
  assert.match(f.state().feedback, /native/i);
  f.send("settings", { ...settings, policy: "Independent" });
  f.send("learn");
  assert.equal(f.view().task?.help, 0);
  assert.throws(() => f.send("hint"));
  assert.equal(f.state().evidence.length, 0);
});

test("After a long absence, a short session stays within budget and honors postponed work", () => {
  const f = fixture();
  f.sit("loss");
  f.sit("mlp");
  f.advance(24 * 180);
  f.send("plan", { minutes: "15", goal: "Audit a training failure." });
  f.send("postpone", { id: "mlp" });
  const p = f.projection();
  assert.ok(p.activities.length);
  assert.ok(p.activities.every((a) => a.id !== "mlp"));
  assert.ok(p.activities.reduce((n, a) => n + a.minutes, 0) + p.reserve <= 15);
  assert.ok(p.activities.filter((a) => a.op === "review").reduce((n, a) => n + a.minutes, 0) <= 15 * 0.25);
  assert.equal(new Set(p.activities.map((a) => a.id + ":" + a.op)).size, p.activities.length);
  f.reload();
  assert.deepEqual(f.projection(), p);
});

test("An early final with a missed synthesis question never schedules an unknown unit", () => {
  const f = fixture();
  f.sit("final", 7);
  assert.ok(!f.projection().activities.some((a) => a.op === "review" && !units.some((u) => u.id === a.id)));
  assert.ok(!f.state().feedback.includes("Course target demonstrated"));
});

test("Unit exam exhaustion cannot spend the two reserved mixed finals", () => {
  const f = fixture();
  for (let i = 0; i < 3; i++) {
    f.sit("loss");
    f.advance(25);
  }
  assert.throws(() => f.send("exam", { id: "loss" }), /exhaust/i);
  for (let i = 0; i < 2; i++) {
    f.sit("final");
    assert.ok(f.state().seen.includes(units[0]!.final![i]!.family));
  }
  assert.throws(() => f.send("final"), /exhaust/i);
});
