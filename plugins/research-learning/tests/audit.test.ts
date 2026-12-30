import assert from "node:assert/strict";
import test from "node:test";
import {
  act,
  fresh,
  present,
  record,
  unit,
  projectFor,
  proposalFields,
  resultFields,
} from "../src/engine.ts";
import { effective, project } from "../src/evidence.ts";

const now = (days: number) => new Date(Date.UTC(2026, 0, days + 1)).toISOString();
test("a self-correction cannot cancel a delayed regression or its repair", () => {
  const s = fresh(),
    u = unit("loss");
  for (const day of [0, 1, 2])
    record(
      s,
      now(day),
      u.id,
      u.exam.filter((q) => q.dimension === "derive")[day]!,
      "assess",
      day === 2 ? "fail" : "pass",
    );
  const before = project(s.evidence, now(2), "UTC")[0]!;
  assert.deepEqual([before.level, before.peak, before.repair], [3, 4, true]);
  act(s, { op: "challenge", id: s.evidence.at(-1)!.id, reason: "Contested slope" }, now(2));
  assert.ok(project(s.evidence, now(2), "UTC")[0]!.pending);
  act(
    s,
    { op: "resolve", id: s.evidence.at(-1)!.id, verdict: "pass", reason: "Alternate convention" },
    now(2),
  );
  const after = project(s.evidence, now(2), "UTC")[0]!;
  assert.deepEqual([after.level, after.peak, after.repair], [3, 4, true]);
});
test("a critique follows its artifact while new code can recover independence after a day", () => {
  const s = fresh(),
    plan = "Use a numerical derivative for the check.",
    code = "def solve(case): return 0";
  act(s, { op: "commit", plan, code }, now(0));
  act(s, { op: "critique", plan, code }, now(0));
  const p = projectFor(s);
  assert.ok(p.history[0]!.help);
  act(s, { op: "commit", plan, code }, now(2));
  assert.ok(p.history.at(-1)!.help);
  for (const day of [2, 3]) {
    act(s, { op: "commit", plan, code: "implementation " + day }, now(day));
    const rev = p.history.at(-1)!;
    assert.equal(rev.help, false);
    record(
      s,
      now(day),
      "loss",
      {
        ...unit("loss").transfer,
        id: "implementation-" + day,
        dimension: "implement",
        family: "build-" + day,
      },
      "build",
      "pass",
      { source: { anchor: rev.hash, artifactId: rev.hash }, evaluator: "test", attemptId: rev.hash },
    );
  }
  assert.equal(project(s.evidence, now(3), "UTC")[0]!.level, 4);
});
test("a defensible nonhistorical design gets human rubric credit and self-review alone earns none", () => {
  const s = fresh();
  const form = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, "matched baseline and controls"]));
  act(s, { op: "focus", id: "attention" }, now(0));
  act(
    s,
    {
      op: "propose",
      ...form(proposalFields),
      confidence: "75",
      mechanism: "Sparse dictionary with duplicate-key handling",
    },
    now(0),
  );
  const id = s.experiments[0]!.id;
  assert.equal(present(s, now(0)).view!.experiments[0]!.reference, "");
  act(s, { op: "result", ...form(resultFields), id }, now(1));
  const ratings = {
    id,
    reason: "Duplicate keys had the predicted failure with no ordering confound.",
    assumptions: "supported",
    controls: "supported",
    falsifiability: "supported",
    tradeOffs: "supported",
    evidence: "supported",
    revisionRating: "supported",
  };
  act(s, { op: "reflect", ...ratings }, now(1));
  assert.equal(effective(s.evidence)[0]!.verdict, "ungraded");
  act(s, { op: "design-review", ...ratings, reviewer: "Peer" }, now(1));
  assert.equal(effective(s.evidence)[0]!.verdict, "pass");
  assert.equal(effective(s.evidence)[0]!.dimension, "design");
  assert.throws(() => act(s, { op: "design-review", ...ratings, reviewer: "Peer" }, now(1)));
});
test("full pause queue preserves the next failed answer and offers recovery", () => {
  const s = fresh();
  s.support.loss = 4;
  for (let i = 0; i < 4; i++) {
    act(s, { op: "practice" }, now(0));
    act(s, { op: "pause" }, now(0));
  }
  act(s, { op: "practice" }, now(0));
  for (let i = 0; i < 2; i++) act(s, { op: "answer", answer: "wrong" }, now(0));
  assert.equal(s.evidence.length, 2);
  assert.match(s.feedback, /Resume/);
});
test("unit erasure deletes private work but preserves unrelated evidence", () => {
  const s = fresh();
  act(s, { op: "build" }, now(0));
  act(s, { op: "commit", plan: "private plan", code: "private code" }, now(0));
  act(s, { op: "exam" }, now(0));
  act(s, { op: "leave" }, now(0));
  record(s, now(0), "mlp", unit("mlp").practice[0]!, "practice", "pass");
  act(s, { op: "erase-unit", id: "loss", confirm: "ERASE" }, now(0));
  assert.ok(!JSON.stringify(s).includes("private"));
  assert.equal(s.evidence.length, 1);
  assert.ok(s.seen.length);
});
