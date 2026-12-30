import type { Item } from "./contracts.ts";
// Independent retrieval tasks. Names and answers stay on the server.
const cases: Record<string, [string, number, string][]> = {
  loss: [
    [
      "A calibration instrument fits a single gain g by minimizing (3g − 7)². What is the slope at g = 1?",
      -24,
      "Twice the residual times 3 gives −24.",
    ],
    [
      "A controller multiplies deviations by −0.5 each tick. Starting at 16, what is the signed deviation after three ticks?",
      -2,
      "Apply the signed multiplier three times.",
    ],
    [
      "For a penalty (2w − 1)² + w² what is its curvature?",
      10,
      "The coefficient of w² is five, so the second derivative is ten.",
    ],
    [
      "Two instruments contribute slopes −9 and 3 with weights 1 and 4. What is the normalized aggregate?",
      0.6,
      "Divide −9 + 12 by five.",
    ],
  ],
  autodiff: [
    ["For z = u³ + u and u = 2x, what is dz/dx at x = 1?", 26, "Multiply 3u² + 1 by two."],
    [
      "A signal splits with gains 3 and −2, then the sum passes through gain 7. What is the sensitivity to the input?",
      7,
      "Sum both path products.",
    ],
  ],
  mlp: [
    [
      "A rectified linear neuron outputs max(0, 3w − 1). What is its derivative at w = 0?",
      0,
      "The preactivation is strictly negative.",
    ],
    [
      "A layer maps 4 measurements to 7 features with individual offsets. How many free scalars are fitted?",
      35,
      "There are 28 weights and seven biases.",
    ],
  ],
  bigram: [
    [
      "A row contains counts 1, 3 and 5. After adding one to each, what probability goes to the last event?",
      0.5,
      "Six of twelve smoothed counts.",
    ],
    [
      "A stream has 17 events. Using two prior events and no padding, how many complete predictions are possible?",
      15,
      "The first two events only provide context.",
    ],
  ],
  attention: [
    [
      "Allowed scores are 0 and ln(3) with scalar values 2 and 10. What is the weighted read?",
      8,
      "The normalized weights are one quarter and three quarters.",
    ],
    [
      "Five time points each read only strictly preceding points. How many ordered reads are permitted in total?",
      10,
      "Sum zero through four.",
    ],
  ],
  decoder: [
    [
      "Each of two residual sublayers adds half its input. What does a scalar input of 8 become?",
      18,
      "Apply a factor of 1.5 twice.",
    ],
    [
      "A stack stores keys and values for 3 layers, 7 tokens and width 8. How many scalar cache entries are needed?",
      336,
      "Multiply two buffers by layer count, length and width.",
    ],
  ],
  research: [
    [
      "Paired loss differences are 0.6, −0.1 and −0.2. What is their mean?",
      0.1,
      "The sum is 0.3 across three pairs.",
    ],
    [
      "Three interventions and one control share five matched seeds. How many training runs does the design need?",
      20,
      "Run all four conditions on every seed.",
    ],
  ],
  probability: [
    [
      "Of 12 selected records, 5 are flagged. What fraction of selected records are unflagged?",
      7 / 12,
      "Seven of twelve are not flagged.",
    ],
    [
      "Among alarms, one in eight is genuine. In 240 alarms how many genuine alarms are expected?",
      30,
      "Multiply the conditional rate by the alarm count.",
    ],
  ],
};
export function reviews(id: string): Item[] {
  return (cases[id] ?? []).map(([question, value, explanation], i) => ({
    id: id + "-retention-" + i,
    family: id + "-retention-" + i,
    question,
    answer: String(value),
    tolerance: 1e-6,
    dimension: i % 2 ? "transfer" : "derive",
    representation: i % 2 ? "verbal" : "math",
    hint: "Identify the relevant input and output first.",
    explanation,
  }));
}
