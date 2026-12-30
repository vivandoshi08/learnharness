import assert from "node:assert/strict";
import test from "node:test";
import { units, tracks, integrative, matches, course } from "../src/curricula.ts";
import type { Item } from "../src/contracts.ts";

const sum = (...xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (...xs: number[]) => sum(...xs) / xs.length;
function slope(f: (x: number) => number, x: number) {
  const d = 1e-5;
  return (f(x + d) - f(x - d)) / (2 * d);
}
const loss = (w: number) => mean((w - 2) ** 2, (2 * w - 4) ** 2);
const grad = (w: number) => slope(loss, w);
const step = -0.1 * grad(0);
const curvature = grad(1) - grad(0);
const relu = (x: number) => Math.max(0, x);
const bits = (p: number) => -Math.log2(p);
function mix(scores: number[], values: number[]) {
  const weights = scores.map((x) => Math.exp(x - Math.max(...scores)));
  return sum(...weights.map((x, i) => x * values[i]!)) / sum(...weights);
}

// Independently recompute the authored keys in diagnostic, practice, exam,
// then transfer order. Finite differences check the symbolic derivatives.
const expected: Record<string, number[]> = {
  loss: [
    grad(0),
    loss(0),
    step,
    loss(step),
    curvature,
    2 / (100 * curvature),
    mean(-8, -18, 32),
    slope((w) => (3 * (2 * w - 3) ** 2 + (w - 4) ** 2) / 4, 1),
    slope((w) => (w + 2) ** 2 + 3 * w * w, 2),
    (loss(1.1) - loss(0.9)) / 0.2,
    1 - 0.25 * 6,
    3 * (1 - 0.5 * 4) ** 2,
    2 / 10,
    (1 - 0.1 * curvature) ** 3 * -2 + 2,
  ],
  autodiff: [
    slope((x) => x * x, 3),
    slope((x) => (2 * x + 1) ** 2, 1),
    slope((x) => x * x + x, 2),
    slope((x) => x * x * x, 2),
    slope((x) => x * x - x * x, 3),
    slope((x) => 3 * (x * x) + 2 * (x * x), 2),
    128 / 1,
    slope((x) => (x * x + 1) ** 2, -2),
    slope((x) => x * (1 - x), 0.75),
    slope((x) => x * x + x * x * x, -1),
    slope((x) => (2 * x) ** 2 + 3 * x, 1),
    slope((x) => (x - 2) * (x - 2), 2),
    slope((x) => (x * x + 1) * x, 3),
    slope((x) => (3 * x - 1) ** 2 + (x + 2) ** 2, 1),
  ],
  mlp: [
    relu(-3),
    2 * 3 + 3,
    slope((x) => relu(x), -2),
    relu(2 * 3 - 4) * -3 + 1,
    slope((w) => (relu(2 * w) - 1) ** 2, 2),
    (4 + 1) * 3 + 3 + 1,
    Math.abs(1 - 3),
    slope((b) => (3 * relu(2 + b) - 1) ** 2, 0),
    2 * 3 + 3 + 3 * 2 + 2,
    slope((x) => relu(2 * x - 3) - relu(1 - x), 0),
    mean(...[-4, -1, 0, 2].map((x) => Number(x > 0))),
    3 ** 2 * 4,
    slope((w) => relu(w * -2 + 1) ** 2, 1),
    (relu(-2) + relu(2)) / 2,
  ],
  bigram: [
    3 / 4,
    bits(0.25),
    "ababa".length - 1,
    (2 + 1) / (3 + 4),
    mean(bits(0.5), bits(0.125)),
    2 ** mean(bits(0.25), bits(0.25)),
    1 / 2,
    (4 + 2) / (6 + 2 * 3),
    bits(0.5 * 0.25 * 0.5),
    8 - 1 + (5 - 1),
    0.75 * 0.5,
    2 ** mean(bits(0.5), bits(0.125)),
    1 / 5,
    (6 * 0.5 + 4 * 0.25) / 10,
  ],
  attention: [
    mix([0, 0], [2, 6]),
    2 * 3 + 1 * -1,
    mix([0], [7]),
    mix([Math.log(3), 0], [4, 0]),
    8 / Math.sqrt(16),
    mix([1, 1, 1], [2, 4, 9]),
    1 + 2 + 3 + 4,
    mix([1000, 1000], [3, 11]),
    mix([0, Math.log(2), 0], [0, 2, 8]),
    (3 * -1 + 5 * 3) / Math.sqrt(4),
    mix([0, 0], [5, 9]),
    6 * 6 - (1 + 2 + 3 + 4 + 5 + 6),
    mix([0, Math.log(4)], [10, 0]),
    mix([Math.log(2), 0], [0.3, 0.9]),
  ],
  decoder: [
    3 - 5,
    16 / 4,
    7 - 1,
    4 * 8 ** 2,
    3 + 2 * 3 - 1,
    2 * 5 * 8,
    1 / 2,
    2 * 12 * 48,
    2 + 3 + 2 * (2 + 3),
    10 * 4 + 4 * 4,
    3 * 2 * 7 * 16,
    bits(0.125) - bits(0.5),
    3 * 2 * 1,
    2 * 64 * 128 * 2,
  ],
  research: [
    0.8 - 0.7,
    mean(2, -1, 5),
    3 * 4,
    mean(8 - 6, 7 - 8, 5 - 2),
    (10 - 8) / 10,
    9 * 3,
    0.6 * 0.9 + 0.4 * 0.5,
    mean(2, 4, 6, 8),
    9 - 6 - (7 - 5),
    1 / Math.sqrt(16),
    (90 + 5) / (100 + 10),
    4 * 2 * 3,
    0.8 - 0.6 - (0.7 - 0.6),
    mean(1, 1, 1, -7),
  ],
  probability: [
    3 / 8,
    0.2 / 0.5,
    0.2 * 0.3,
    12 / (12 + 4),
    1 - (2 / 3) * (1 / 2),
    (9 + 1) / (9 + 1 + 10),
    2 / 3,
    0.3 * 0.8 + 0.7 * 0.2,
    (0.6 * 0.5) / 0.4,
    (3 / 6) * (2 / 5),
    8 / (8 + 18),
    (1 - 0.9) * 0.8,
    (0.2 * 0.5) / (0.2 * 0.5 + 0.8 * 0.125),
    0.4 * 0.25 + 0.6 * 0.75,
  ],
};

function verify(items: Item[], values: number[]) {
  assert.equal(items.length, values.length);
  items.forEach((item, i) => {
    assert.ok(Math.abs(Number(item.answer) - values[i]!) < 1e-6, item.id + " expected " + values[i]);
    assert.ok(matches(item, String(values[i])), item.id);
    assert.ok(!matches(item, String(values[i]! + 1)), item.id);
    assert.match(item.question, /^[^?]+\?$/u);
    assert.ok(item.explanation.length > 16 && item.hint.length > 10, item.id);
  });
}
test("all keys have independent numerical references", () => {
  for (const u of units) verify([...u.diagnostic, ...u.practice, ...u.exam, u.transfer], expected[u.id]!);
  verify(integrative, [
    1 - 0.25 * slope((x) => (mix([0, 0], [x, 5]) - -3) ** 2, 1),
    bits(0.125) - bits(mix([0, Math.log(3)], [0.125, 0.625])),
  ]);
});
test("reserved finals have independent keys and reviewed boundary cases", () => {
  const finals: Record<string, number[]> = {
    loss: [mean((-2) ** 2, 4 ** 2), slope((w) => mean((w - 1) ** 2, (w - 5) ** 2) + 0.5 * w * w, 0)],
    autodiff: [slope((x) => 1 / (x * x + 1), 1), slope((x) => Math.exp(3 * x + 1), -1 / 3)],
    mlp: [slope((x) => 2 * Math.tanh(3 * x), 0), mean(...[-2, 2].map((x) => relu(x) + relu(-x)))],
    bigram: [bits(0.5 * 0.5 * 0.25 * 0.125) / 4, Math.log2(8) - Math.log2(2)],
    attention: [Math.exp(Math.log(5)) / Math.exp(0), mix([0, Math.log(3)], [8, -4])],
    decoder: [1 + 3 * (4 - 1), 2 * 3 * 12 + 2 * 12],
    research: [(1 + 2) / 16, 5 - 2 * (4 / Math.sqrt(16))],
    probability: [0.35 + 0.55 - 0.2, 0.1 / (0.1 + 0.3)],
  };
  for (const u of units) {
    verify(u.final!, finals[u.id]!);
    assert.equal(u.teachBack!.length, 2);
    for (const prompt of u.teachBack!) {
      assert.match(prompt.question, /^[^?]+\?$/u);
      assert.ok(prompt.rubric.length > 70);
    }
  }
  assert.doesNotMatch(units[0]!.reference, /0\.2\b|0\.004\b/);
});

test("prerequisites are ordered and held-out families do not overlap", () => {
  assert.equal(course.title, "From gradients to transformer research");
  assert.deepEqual(
    units.map((u) => u.id),
    Object.keys(expected),
  );
  const ids = new Set<string>(),
    families = new Set<string>(),
    prompts = new Set<string>();
  function unique(item: Item) {
    assert.ok(!ids.has(item.id) && !families.has(item.family) && !prompts.has(item.question), item.id);
    ids.add(item.id);
    families.add(item.family);
    prompts.add(item.question);
  }
  const seen = new Set<string>();
  for (const u of units) {
    assert.ok(u.prerequisites.every((id) => seen.has(id)));
    seen.add(u.id);
    assert.ok(u.required.length && u.diagnostic.length >= 3 && u.diagnostic.length <= 5);
    assert.ok(u.project && u.discovery && u.reference && u.rubric && u.objective && u.explanation);
    for (const dim of u.required) {
      assert.ok(u.practice.filter((x) => x.dimension === dim).length >= 2);
      assert.ok(u.exam.filter((x) => x.dimension === dim).length >= 2);
    }
    assert.ok(u.exam.some((x) => x.edge));
    [...u.diagnostic, ...u.practice, ...u.exam, ...u.final!, u.transfer].forEach(unique);
  }
  integrative.forEach(unique);
  assert.equal(tracks.length, 4);
  assert.ok(tracks.every((t) => t.project && t.assessment && t.prerequisites && t.title));
});
test("strict numeric answers reject contradictory or nonfinite submissions", () => {
  const item = units[0]!.diagnostic[0]!;
  for (const input of ["-10", " −10 ", "-100/10", "-1e1", "-1000%"]) assert.ok(matches(item, input));
  for (const input of [
    "",
    "-10 because most slopes are negative",
    "-10 or 5",
    "Infinity",
    "NaN",
    "-10/0",
    "-1e999",
    "-0xA",
    "-10.1",
  ])
    assert.ok(!matches(item, input));
  assert.ok(!matches(units[2]!.diagnostic[0]!, ""));
});
