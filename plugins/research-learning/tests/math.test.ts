import assert from "node:assert/strict";
import test from "node:test";
import { mathParts } from "../src/math.ts";

test("four delimiters, multi-line matrices and lossless source", () => {
  const value = String.raw`Use $x_i$, \(w_j\), $$\frac{1}{n}$$ and
\[\begin{bmatrix}
1 \\ 2
\end{bmatrix}\]`;
  const parts = mathParts(value);
  assert.deepEqual(
    parts.filter((p) => p.tex).map((p) => p.display),
    [false, false, true, true],
  );
  assert.equal(parts.map((p) => p.text).join(""), value);
});

test("money, escaped dollars, code and incomplete math stay literal", () => {
  for (const value of [
    "Prices $400,000 and $300,000.",
    "The price went from $5 to $10.",
    String.raw`A literal \$x\$.`,
    "Use `$x$` as a string.",
    "```python\nprint('$x$')\n```",
    "A half-typed \\[x_2",
    "A long expression $" + "x".repeat(4100) + "$",
  ])
    assert.deepEqual(mathParts(value), [{ text: value }]);
});

test("escaped characters and code do not consume the next expression", () => {
  const text = "The price is $40. A literal `$test$` and $x_i$ follow.";
  assert.deepEqual(
    mathParts(text)
      .filter((p) => p.tex)
      .map((p) => p.tex),
    ["x_i"],
  );
});
