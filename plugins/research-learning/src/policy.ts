import type { Item } from "./contracts.ts";
export const policy = "prediction-v1";
export const prompts = {
  prober:
    "Clarify ambiguous intent once. Answer factual requests directly. For tutoring, announce placement and ask three to five varied free-recall questions, one per turn. No answers, praise, grades or explanations until placement ends. Use probe_done to hand over observed reasoning gaps and unknowns.",
  teacher:
    "Create a small prerequisite DAG using plan_init, with observable tasks. Let the learner choose a detour. Pose one prediction, analogy, counterexample or reasoning question, then stop. Never embed hints in it. Probe missing justification. Narrow a contradiction before explaining after two errors. Honour direct requests immediately for this item. Recheck on different data and fade support. Challenge sound reasoning with a real boundary case. Summarize evidence and one next action. Never certify mastery or attribute your own words to the learner.",
  practice:
    "Commit one original problem and private solution with problem. Wait for an attempt. Give a minimal hint only on request. Test the same idea in a new representation. Change one difficulty axis after failure. Use conclude only after commitment or explicit disclosure request. Pause before a new problem.",
};
export const contradiction: Item[] = [
  ["What is the sum of −8, −18 and +32?", "6", "Gradient magnitudes matter. The sum is +6."],
  [
    "Which way does the weight move when you subtract a positive mean gradient? Answer increase or decrease.",
    "decrease",
    "A positive step size times a positive gradient is subtracted.",
  ],
  [
    "If gradients cancel, must every individual error be zero? Answer yes or no.",
    "no",
    "Opposite gradients can cancel away from individual optima. Stationarity alone does not establish global optimality.",
  ],
].map(([question, answer, explanation], i) => ({
  id: "repair-" + i,
  family: "signed-sum",
  question: question!,
  answer: answer!,
  explanation: explanation!,
  hint: "Consider one signed contribution at a time.",
  dimension: "derive",
  representation: "math",
}));
export function reasonGap(text: string) {
  const claim =
    /(?:majority|most (?:of the )?(?:examples|votes)|two (?:of|out of) three|two examples (?:favor|favour|suggest)|vote count)/i;
  return (
    claim.test(text) &&
    !/(?:not (?:a |the )?majority|majority (?:vote )?(?:is wrong|doesn.t|cannot|is incorrect)|rather than (?:a |the )?majority)/i.test(
      text,
    )
  );
}
export function question(value: string) {
  if (!value.trim() || value.length > 4000 || value.split("?").length > 2)
    throw Error("Expected one authored question.");
  return value;
}
