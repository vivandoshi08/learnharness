// Trusted checks stay in the host. Send only "cases" into the sandbox.
type Exercise = { brief: string; cases: unknown[]; check: (input: never, output: unknown) => boolean };
const numeric = (a: unknown): a is number => typeof a === "number" && Number.isFinite(a);
function close(a: unknown, b: number, tolerance = 1e-6) {
  return numeric(a) && Math.abs(a - b) <= tolerance * (1 + Math.abs(b));
}
function vector(a: unknown, n: number): a is number[] {
  return Array.isArray(a) && a.length === n && a.every(numeric);
}
function matches(a: unknown, target: number[]) {
  return vector(a, target.length) && a.every((v, i) => close(v, target[i]!));
}
function dot(a: number[], b: number[]) {
  return a.reduce((sum, v, i) => sum + v * b[i]!, 0);
}
function attend({ q, k, v }: { q: number[][]; k: number[][]; v: number[][] }) {
  return q.map((row, i) => {
    const logits = k.slice(0, i + 1).map((key) => dot(row, key) / Math.sqrt(row.length));
    const weights = logits.map((x) => Math.exp(x - Math.max(...logits)));
    const total = weights.reduce((a, b) => a + b, 0);
    return v[0]!.map((_, j) => weights.reduce((z, w, t) => z + w * v[t]![j]!, 0) / total);
  });
}

export const exercises: Record<string, Exercise> = {
  loss: {
    brief:
      "Given x, y, w, rate and steps, return [initial MSE, initial analytic gradient, central-difference gradient (h=1e-5), final w, final MSE]. Use no intercept and update w on the full batch each step. Example x=[1,2], y=[2,4], w=0, rate=0.1, steps=1 yields [10,-10,-10,1,2.5].",
    cases: [
      { x: [1, 2], y: [2, 4], w: 0, rate: 0.1, steps: 1 },
      { x: [-2, 0, 3], y: [1, 1, 4], w: 0.7, rate: 0.05, steps: 8 },
      { x: [10, 20], y: [2, 4], w: 0, rate: 0.001, steps: 6 },
      { x: [10, 20], y: [2, 4], w: 0, rate: 0.005, steps: 6 },
    ],
    check({ x, y, w, rate, steps }: { x: number[]; y: number[]; w: number; rate: number; steps: number }, out) {
      const mse = (a: number) => x.reduce((s, t, i) => s + (a * t - y[i]!) ** 2, 0) / x.length;
      const gradient = (a: number) => (2 * (a * dot(x, x) - dot(x, y))) / x.length;
      let a = w;
      for (let i = 0; i < steps; i++) a -= rate * gradient(a);
      return matches(out, [mse(w), gradient(w), gradient(w), a, mse(a)]);
    },
  },
  autodiff: {
    brief:
      'Implement a reverse-mode tape. Start with inputs as nodes. Each ops entry [op,i,j] appends the sum (+) or product (*) of nodes i and j. Return [last value, ...its input gradients]. Example inputs=[3], ops=[["*",0,0]] gives [9,6].',
    cases: [
      {
        inputs: [-2, 3],
        ops: [
          ["*", 0, 0],
          ["+", 2, 0],
          ["*", 2, 1],
          ["+", 3, 4],
        ],
      },
      {
        inputs: [1.5, -0.5, 4],
        ops: [
          ["*", 0, 1],
          ["+", 2, 3],
          ["*", 4, 4],
          ["+", 5, 3],
        ],
      },
      {
        inputs: [0, 1, 3],
        ops: [
          ["*", 0, 1],
          ["+", 3, 3],
          ["*", 4, 2],
        ],
      },
    ],
    check({ inputs, ops }: { inputs: number[]; ops: [string, number, number][] }, out) {
      // Independent central differences along each basis direction.
      const value = (nodes: number[]) => {
        for (const [op, i, j] of ops) nodes.push(op === "+" ? nodes[i]! + nodes[j]! : nodes[i]! * nodes[j]!);
        return nodes.at(-1)!;
      };
      const deriv = inputs.map((_, k) => {
        const f = (h: number) => value(inputs.map((x, i) => (i === k ? x + h : x)));
        return (f(1e-5) - f(-1e-5)) / 2e-5;
      });
      return matches(out, [value([...inputs]), ...deriv]);
    },
  },
  mlp: {
    brief:
      "Train XOR from examples [x1,x2,label] with the supplied seed. Return one row [w1,w2,bias,outputWeight] per tanh hidden unit (2 to 8), then a scalar output bias as the final list element. E.g. [[1,0,0,1],[0,1,0,1],0] describes a network. The signed output logit must reach margin 1 on each example. Diagnose the effect of zero initial weights separately.",
    cases: [
      {
        seed: 37,
        examples: [
          [0, 0, 0],
          [1, 0, 1],
          [0, 1, 1],
          [1, 1, 0],
        ],
      },
      {
        seed: 42,
        examples: [
          [-1, -1, 1],
          [1, -1, 0],
          [-1, 1, 0],
          [1, 1, 1],
        ],
      },
    ],
    check({ examples }: { examples: [number, number, number][] }, out) {
      if (!Array.isArray(out) || out.length < 3 || out.length > 9 || !numeric(out.at(-1))) return false;
      const units = out.slice(0, -1);
      if (!units.every((row) => vector(row, 4))) return false;
      return examples.every(([x, y, label]) => {
        const logit = units.reduce((s, u) => s + u[3]! * Math.tanh(x * u[0]! + y * u[1]! + u[2]!), out.at(-1));
        return numeric(logit) && logit * (2 * label - 1) >= 1;
      });
    },
  },
  bigram: {
    brief:
      'Split train and test on whitespace. Fit add-one bigrams on train with a vocabulary of distinct training tokens. Return [vocabulary size, mean negative log probability per adjacent test pair in nats]. E.g. train="a b", test="a b" gives [2,0.405465108].',
    cases: [
      { train: "a b a b a c a b", test: "a c a c b" },
      { train: "we see it we see it we see them", test: "we see them we see it" },
      { train: "one  two\nthree", test: "three two one" },
    ],
    check({ train, test }: { train: string; test: string }, out) {
      const words = train.split(/\s+/),
        held = test.split(/\s+/),
        n = new Set(words).size;
      let loss = 0;
      held.slice(1).forEach((b, i) => {
        const next = words.slice(1).filter((_, j) => words[j] === held[i]);
        loss += Math.log((next.length + n) / (1 + next.filter((t) => t === b).length));
      });
      return matches(out, [n, loss / (held.length - 1)]);
    },
  },
  attention: {
    brief:
      "Given nested lists q, k, v with time on rows, return causal softmax(Q Kᵀ / sqrt(dk)) V including the diagonal. Use row operations and zip for the vectorized version, and test against an explicit loop. Example q=k=[[1],[1]], v=[[2],[4]] gives [[2],[3]].",
    cases: [
      {
        q: [
          [1, 0],
          [0, 1],
          [1, 1],
        ],
        k: [
          [0, 1],
          [1, 0],
          [0, 0],
        ],
        v: [[1], [2], [3]],
      },
      {
        q: [
          [1, 0],
          [0, 1],
          [1, 1],
        ],
        k: [
          [0, 1],
          [1, 0],
          [100, 30],
        ],
        v: [[1], [2], [-90]],
      },
      {
        q: [[100], [101]],
        k: [[12], [13]],
        v: [
          [2, 1],
          [0, -1],
        ],
      },
    ],
    check(input: Parameters<typeof attend>[0], out) {
      const expected = attend(input);
      return (
        Array.isArray(out) && out.length === expected.length && expected.every((row, i) => matches(out[i], row))
      );
    },
  },
  decoder: {
    brief:
      "Tiny decoder with identity projections. Given token embeddings x (one row per position), compute z = x + causalAttention(x,x,x) using sqrt(d) scaling, then h = z + ReLU(z). Fit a binary next-token readout to targets. Return [h, readout weights, bias]. Example x=[[1]] gives h=[[4]]. Beat the uniform baseline with mean binary cross entropy below 0.08 nats.",
    cases: [
      {
        x: [
          [1, 0],
          [0, 1],
          [1, 0],
          [0, 1],
        ],
        targets: [1, 0, 1, 0],
      },
      {
        x: [
          [0, 1, 0],
          [1, 0, 0],
          [0, 0, 1],
        ],
        targets: [0, 1, 1],
      },
    ],
    check({ x, targets }: { x: number[][]; targets: number[] }, out) {
      if (!Array.isArray(out) || out.length !== 3) return false;
      const [hidden, w, b] = out;
      if (!Array.isArray(hidden) || hidden.length !== x.length || !vector(w, x[0]!.length) || !numeric(b))
        return false;
      const h = attend({ q: x, k: x, v: x }).map((r, i) => r.map((n, j) => 2 * (n + x[i]![j]!)));
      if (!h.every((r, i) => matches(hidden[i], r))) return false;
      const loss =
        h.reduce((s, r, i) => s + Math.log1p(Math.exp((1 - 2 * targets[i]!) * (dot(r, w) + b))), 0) / h.length;
      return loss < 0.08;
    },
  },
  research: {
    brief:
      "Reproduce the positional-information ablation. Each pair of numbers and its reversal form two examples. Include ties as two negative examples. Label each by whether the first exceeds the second. Compare the best classifier keyed by sum alone vs ordered pair, using empirical majority accuracy. Return [example count, sum accuracy, ordered accuracy, accuracy gain]. Example pairs=[[1,2]] gives [2,0.5,1,0.5]. Record why this toy result might not generalize.",
    cases: [
      {
        seed: 12,
        pairs: [
          [5, 1],
          [2, 3],
          [7, 8],
        ],
      },
      {
        seed: 23,
        pairs: [
          [-2, 4],
          [3, -1],
          [3, 0],
          [4, -3],
          [0, 2],
          [1, 1],
        ],
      },
      {
        seed: 47,
        pairs: [
          [0, 0],
          [1, 1],
          [2, 1],
        ],
      },
    ],
    check({ pairs }: { pairs: number[][] }, out) {
      const sumOnly = 0.5 + (0.5 * pairs.filter(([x, y]) => x === y).length) / pairs.length;
      return matches(out, [pairs.length * 2, sumOnly, 1, 1 - sumOnly]);
    },
  },
};
export const briefs: Record<string, string> = Object.fromEntries(
  Object.entries(exercises).map(([id, e]) => [
    id,
    "Python 3.13, standard library only. Define solve(case) for a dictionary of inputs. Return JSON-compatible values without printing. " +
      e.brief,
  ]),
);
export function verify(id: string, output: unknown): boolean {
  const exercise = exercises[id]!;
  return (
    Array.isArray(output) &&
    exercise.cases.length === output.length &&
    exercise.cases.every((input, i) => exercise.check(input as never, output[i]))
  );
}
