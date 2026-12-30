import assert from "node:assert/strict";
import test from "node:test";
import { experiment } from "../src/lab.ts";
test("Scaling preserves targets, changes the optimum and stability interval, reports divergence", () => {
  const [base, large, stable] = experiment(12);
  assert.equal(base!.initialLoss, 10);
  assert.equal(base!.gradient, -10);
  assert.deepEqual(base!.first, { weight: 1, loss: 2.5 });
  assert.equal(base!.curvature, 5);
  assert.equal(base!.limit, 0.4);
  assert.equal(large!.limit, 0.004);
  assert.equal(large!.optimum, 0.2);
  assert.equal(large!.trend, "diverging");
  assert.equal(stable!.trend, "converging");
  assert.equal(experiment(150)[1]!.trend, "overflow");
  assert.throws(() => experiment(Infinity));
});
