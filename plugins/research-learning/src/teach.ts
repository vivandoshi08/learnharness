import { randomUUID } from "node:crypto";
import { units } from "./curricula.ts";
import { field, hash, record, type Input, type State } from "./engine.ts";
import { project } from "./evidence.ts";

type Axis = "derive" | "transfer";
type Grade = "pass" | "partial" | "fail";
export type Teach = {
  id: string;
  skill: string;
  dimension: Axis;
  family: string;
  question: string;
  started: string;
  status: "active" | "abandoned" | "submitted" | "reviewed";
  seal: string;
  answer?: string;
  submitted?: string;
  rubric?: string;
  commitment?: string;
  reviewer?: string;
  reviewed?: string;
  reason?: string;
  verdict?: Grade;
};

// Server-side only. Keep v1 content immutable while v1 attempts can still be resumed.
// Each dimension has a first prompt in the course, a second family and a spare.
type Prompt = [question: string, rubric: string];
const more: Record<string, Record<Axis, [Prompt, Prompt]>> = {
  loss: {
    derive: [
      [
        "What breaks in the usual fitted-slope formula if every input is zero?",
        "Derive the normal equation, show the zero denominator and explain why all slopes predict identically despite potentially positive error.",
      ],
      [
        "How can a stationary point of a smooth scalar objective be a local maximum?",
        "Construct a differentiable counterexample and check the behavior on both sides. Distinguish vanishing slope from positive curvature.",
      ],
    ],
    transfer: [
      [
        "How would you diagnose a good full-batch fit that still jumps after every single-example update?",
        "Identify nonzero individual gradients at the optimum, exhibit opposing updates and propose a controlled comparison with smaller steps or larger batches.",
      ],
      [
        "How could clipping each gradient before averaging reverse the update direction?",
        "Construct signed values where a large term dominates before clipping, compute both means and explain why clipping the aggregate differs.",
      ],
    ],
  },
  autodiff: {
    derive: [
      [
        "Why can a correct chain rule give a zero derivative through a nonconstant inner function?",
        "Give an explicit composition, identify the zero local factor and verify the behavior around the point.",
      ],
      [
        "Why can differentiating a product by dividing its value by each input fail?",
        "Give a zero factor with a nonzero partial derivative and show the product rule works without division.",
      ],
    ],
    transfer: [
      [
        "How can a symmetric finite-difference test falsely reassure you at a corner?",
        "Use a kink, compute one-sided slopes and contrast their disagreement with the centered estimate. Give a check away from the kink.",
      ],
      [
        "How would you distinguish stale gradient accumulation from a graph traversal bug?",
        "Compare two passes on identical inputs with and without resetting adjoints, then predict what should change for a shared branch.",
      ],
    ],
  },
  mlp: {
    derive: [
      [
        "Why can an arbitrarily wide stack of affine layers fail to learn XOR?",
        "Compose the affine maps, identify the resulting linear decision boundary and exhibit the XOR separation obstruction.",
      ],
      [
        "How can increasing every hidden weight reduce the sensitivity of a tanh unit?",
        "Use a saturating preactivation and the tanh derivative. Show why a larger scale need not compensate for a collapsing local slope.",
      ],
    ],
    transfer: [
      [
        "How could an entire network fail to learn despite nonzero updates to its last bias?",
        "Construct a silent hidden layer, trace the bias gradient and propose a test comparing predictions across distinct inputs.",
      ],
      [
        "How would you detect a model that memorizes each example but learns no reusable rule?",
        "Compare training with held-out combinations and a label permutation control. Explain why low training error cannot separate the hypotheses.",
      ],
    ],
  },
  bigram: {
    derive: [
      [
        "Why is a transition row with no observations special for maximum likelihood?",
        "Derive the zero row count, explain the lack of a unique estimate and distinguish a chosen prior from observed frequencies.",
      ],
      [
        "How can a vocabulary change alter the probability assigned to a previously observed transition?",
        "Derive the smoothed denominator and compare positive smoothing with zero smoothing on a nonempty row.",
      ],
    ],
    transfer: [
      [
        "How could a character predictor appear more accurate after test documents were joined?",
        "Exhibit an artificial boundary transition, quantify the effect on a short case and propose a boundary-respecting comparison.",
      ],
      [
        "How could a model with better top-one accuracy have worse average log loss?",
        "Give probabilities for observed outcomes, distinguish ranking from assigned mass and show a confident error dominates the average.",
      ],
    ],
  },
  attention: {
    derive: [
      [
        "Why does increasing the score scale fail to select a unique key when several top scores tie?",
        "Use ratios of exponentials, distinguish tied and lower entries and compute the limiting mass of each tied key.",
      ],
      [
        "How can two different sets of normalized weights produce exactly the same read?",
        "Construct repeated or dependent values, calculate both outputs and distinguish response equality from routing equality.",
      ],
    ],
    transfer: [
      [
        "How could duplicating a memory entry change the output even when its copy contains no new information?",
        "Give a competing value, compare normalized masses before and after duplication and explain when duplication has no effect.",
      ],
      [
        "How can two unequal keys become indistinguishable to a nonzero query?",
        "Construct a query orthogonal to the key difference and predict the output under tied logits. Include an intervention that breaks the tie.",
      ],
    ],
  },
  decoder: {
    derive: [
      [
        "Why does an identity skip connection alone fail to guarantee a nonzero gradient?",
        "Derive the identity plus branch Jacobian and give a branch that exactly cancels the residual derivative in one direction.",
      ],
      [
        "How can normalizing a constant feature vector lead to an undefined operation?",
        "Derive the variance, trace the zero denominator without stabilization and explain what remains after scaling and bias with stabilization.",
      ],
    ],
    transfer: [
      [
        "How could a cached decoder silently produce wrong outputs after a prefix edit?",
        "Identify invalid downstream states, isolate an unchanged prefix and propose a comparison against full recomputation.",
      ],
      [
        "How could adding only padding change the output at a real token?",
        "Give a mask or position-index failure, predict which logits change and compare the same sequence under two padding layouts.",
      ],
    ],
  },
  research: {
    derive: [
      [
        "How can improvement within every subgroup coincide with worse aggregate performance?",
        "Construct a weighted example with different group mixtures and recompute under common weights. Explain the role of selection.",
      ],
      [
        "Why can the variance of paired differences vanish while individual runs vary widely?",
        "Derive the covariance term and construct an intervention with constant paired gain. Distinguish pairing from independent samples.",
      ],
    ],
    transfer: [
      [
        "How could a perfectly reproduced result still reflect test contamination?",
        "Identify a shared leakage channel, propose a genuinely independent split and specify what would weaken the contamination hypothesis.",
      ],
      [
        "How could selecting the best of many independent seeds produce an apparent benefit from a useless change?",
        "Specify the selection procedure, explain the bias under a null effect and propose a preregistered comparison on fresh seeds.",
      ],
    ],
  },
  probability: {
    derive: [
      [
        "When can two mutually exclusive events also be independent?",
        "Compare zero overlap with the product rule. Identify the zero-probability boundary and explain why it matters.",
      ],
      [
        "How can three events be pairwise independent without being jointly independent?",
        "Construct a parity example on two fair draws, check the three pairwise intersections and show the triple discrepancy.",
      ],
    ],
    transfer: [
      [
        "How could conditioning on admission create an association between independent skills?",
        "Construct a transparent admission rule, enumerate the selected cases and compare the conditional and unconditional relationships.",
      ],
      [
        "How could two positive retests carry almost no more information than one?",
        "Explain shared measurement errors, give a perfectly dependent example and identify the assumption required to multiply likelihoods.",
      ],
    ],
  },
};

const version = "teach-v1";
function bank(skill: string, axis: Axis) {
  const u = units.find((u) => u.id === skill);
  const first = u?.teachBack?.[axis === "derive" ? 0 : 1];
  const others = more[skill]?.[axis];
  if (!first || !others) return [];
  return [first, ...others.map(([question, rubric]) => ({ question, rubric }))].map((p, i) => ({
    ...p,
    family: [version, skill, axis, i].join("-"),
  }));
}

const sealed = (t: Teach, rubric: string) =>
  hash([version, t.id, t.skill, t.dimension, t.family, t.question, t.started, rubric]);
const committed = (t: Teach) => hash([t.seal, t.submitted, t.answer]);
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max && !!v.trim();
const utc = (v: unknown) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString() === (v.length === 20 ? v.slice(0, -1) + ".000Z" : v);
const base = ["id", "skill", "dimension", "family", "question", "started", "status", "seal"];
const submission = ["answer", "submitted", "rubric", "commitment"];
const judgment = ["reviewer", "reviewed", "reason", "verdict"];
const grade = (v: unknown): v is Grade => v === "pass" || v === "partial" || v === "fail";

export function validateTeach(value: unknown): value is Teach {
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const t = value as Teach;
  if (
    (t.dimension !== "derive" && t.dimension !== "transfer") ||
    !text(t.id, 64) ||
    !text(t.skill, 64) ||
    !utc(t.started)
  )
    return false;
  const p = bank(t.skill, t.dimension).find((p) => p.family === t.family);
  if (!p || p.question !== t.question || sealed(t, p.rubric) !== t.seal) return false;
  const only = (keys: string[]) => Object.keys(t).every((k) => keys.includes(k));
  if (t.status === "active" || t.status === "abandoned") return only(base);
  if (
    !utc(t.submitted) ||
    Date.parse(t.submitted!) < Date.parse(t.started) ||
    !text(t.answer, 8000) ||
    t.rubric !== p.rubric ||
    t.commitment !== committed(t)
  )
    return false;
  if (t.status === "submitted") return only([...base, ...submission]);
  return (
    t.status === "reviewed" &&
    only([...base, ...submission, ...judgment]) &&
    utc(t.reviewed) &&
    Date.parse(t.reviewed!) >= Date.parse(t.submitted!) &&
    text(t.reviewer, 100) &&
    text(t.reason, 1500) &&
    t.reason!.trim().length >= 20 &&
    grade(t.verdict)
  );
}

const day = 86_400_000;
export function teach(s: State, c: Input, now: string): void {
  if (s.task) throw Error("Finish or leave the current task first.");
  if (!utc(now)) throw Error("Invalid teach-back time.");
  const records = s.teach ?? [];
  const active = records.find((t) => t.status === "active");
  if (c.op === "teach-start") {
    if (active) throw Error("Finish the active teach-back first.");
    const skill = s.focus,
      axis = c.dimension;
    if (axis !== "derive" && axis !== "transfer") throw Error("Choose derive or transfer.");
    const state = project(s.evidence, now, s.zone, s.offsets).find(
      (d) => d.skillId === skill && d.dimension === axis,
    );
    if (!state || (state.level ?? 0) < 4 || state.pending || state.repair)
      throw Error("Confirm level 4 in this dimension and resolve open reviews first.");
    if (state.level === 5) throw Error("Already at level 5 in this dimension.");
    const prior = records.filter((t) => t.skill === skill && t.dimension === axis);
    if (prior.some((t) => t.status === "submitted")) throw Error("Review the previous response first.");
    const last = prior.filter((t) => t.submitted).at(-1)?.submitted;
    if (last) {
      const since = (s.disclosures ?? []).reduce(
        (max, d) => (d.skill === skill ? Math.max(max, Date.parse(d.at)) : max),
        Date.parse(last),
      );
      if (Date.parse(now) - since < day)
        throw Error(
          "Allow 24 hours after the previous submission or disclosure. Next check at " +
            new Date(since + day).toISOString(),
        );
    }
    const p = bank(skill, axis).find((p) => !prior.some((t) => t.family === p.family));
    if (!p) throw Error("Teach-back families exhausted. Request an author review.");
    const t: Teach = {
      id: randomUUID(),
      skill,
      dimension: axis,
      family: p.family,
      question: p.question,
      started: now,
      status: "active",
      seal: "",
    };
    t.seal = sealed(t, p.rubric);
    s.teach = [...records, t];
    s.feedback = "";
    return;
  }

  const t = records.find((t) => t.id === c.id);
  if (!t || !validateTeach(t) || (active && active !== t) || Date.parse(now) < Date.parse(t.started))
    throw Error("This teach-back is unavailable. Refresh and try again.");
  if (c.op === "teach-leave" && t.status === "active") {
    t.status = "abandoned";
    s.feedback = "Left without credit. This question is retired.";
    return;
  }
  if (c.op === "teach-submit" && t.status === "active") {
    const answer = field(c, "answer", 8000, true);
    const rubric = bank(t.skill, t.dimension).find((p) => p.family === t.family)!.rubric;
    Object.assign(t, { answer, submitted: now, rubric, status: "submitted" });
    t.commitment = committed(t);
    (s.disclosures ??= []).push({ skill: t.skill, family: t.family, at: now, kind: "teach-back rubric" });
    s.feedback = "Response locked. Ask a human reviewer to apply the rubric and cite the reasoning.";
    return;
  }
  if (
    c.op !== "teach-review" ||
    t.status !== "submitted" ||
    !t.submitted ||
    Date.parse(now) < Date.parse(t.submitted)
  )
    throw Error("Submit a response before review. A reviewed answer cannot be scored twice.");
  const reviewer = field(c, "reviewer", 100, true);
  const reason = field(c, "reason", 1500, true);
  if (!grade(c.verdict) || reason.length < 20)
    throw Error("Choose a verdict and cite specific reasoning against the rubric in at least 20 characters.");

  // Date the evidence at submission. A reviewer returning late cannot turn immediate recall into delayed recall.
  // The rubric was disclosed immediately AFTER this response. It counts against later
  // retrievals, never the already committed answer that caused the disclosure.
  const disclosures = s.disclosures?.filter((d) => d.family !== t.family || d.kind !== "teach-back rubric");
  const e = record(
    { ...s, disclosures },
    t.submitted,
    t.skill,
    {
      id: t.family + "-item",
      family: t.family,
      question: t.question,
      dimension: t.dimension,
      representation: "verbal",
      answer: "",
      hint: "",
      explanation: t.rubric!,
      edge: true,
    },
    "assess",
    c.verdict,
    {
      attemptId: t.id,
      source: { anchor: t.id },
      level: 5,
      teachBack: true,
      evaluator: "human",
      rubricVersion: version,
      observations: [reviewer + " · " + reason],
    },
  );
  Object.assign(t, { reviewer, reason, reviewed: now, verdict: c.verdict, status: "reviewed" });
  s.attempts.push({
    id: e.id,
    at: t.submitted,
    prompt: t.question,
    entry: { answer: t.answer!, thinking: "" },
    policy: version,
    help: [],
  });
  s.feedback = "Human review recorded. Open progress for the evidence behind each dimension.";
}
