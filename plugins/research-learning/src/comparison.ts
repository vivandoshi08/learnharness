import type { Evidence, Unit } from "./contracts.ts";
import type { State } from "./engine.ts";
import { units } from "./curricula.ts";
import { effective } from "./evidence.ts";

const day = 86_400_000;
const prediction = "prediction-first vs explanation-first";
const project = "project-first vs prerequisite-first";
const bank = new Map(units.map((u) => [u.id, u]));
const method = "matched-v1";
const earliest = (times: number[]) => times.reduce((a, b) => Math.min(a, b), Infinity);
const before = (a: number, b: number) => Number.isFinite(a) && a < b;

/** A registration assigns adjacent units to opposite arms. Never infer enrollment
 * retrospectively from a high score, switch arms, or select the best retry. */
export function compare(s: State): { title: string; summary: string }[] {
  if (!s.comparisons.length) return [];
  const rows = effective(s.evidence).filter((e) => e.profileId === s.profile);
  const grades = new Set(
    s.assessment.filter((a) => a.status === "graded" || a.status === "reviewed").map((a) => a.id),
  );
  const disclosures = s.disclosures ?? [];
  const bySkill = new Map(units.map((u) => [u.id, rows.filter((e) => e.skillId === u.id)]));
  const declarations = s.comparisons.map((c) => ({
    ...c,
    design: c.design.toLowerCase().trim(),
    start: Date.parse(c.at),
    ids: c.skills.split(",").map((id) => id.trim()),
  }));

  return declarations.map(({ design, ids, at, start, outcome }) => {
    const title = design + " · " + at.slice(0, 10);
    if (
      (design !== prediction && design !== project) ||
      !Number.isFinite(start) ||
      !outcome.trim() ||
      ids.length < 2 ||
      ids.length % 2 !== 0 ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !bank.has(id))
    ) {
      return {
        title,
        summary:
          "Comparison unavailable. Declare a supported design, an outcome and ordered pairs of distinct unit IDs.",
      };
    }
    const [left, right] = design.split(" vs ");
    const active = (t: number, end: number) => t > start && t < end;
    const onset = (skill: string, end: number) => {
      const answer = earliest(
        (bySkill.get(skill) ?? [])
          .filter(
            (e) =>
              (e.mode === "learn" || e.mode === "practice") &&
              !e.provisional &&
              !e.revealed &&
              e.helpUsed === 0 &&
              e.verdict !== "ungraded" &&
              active(Date.parse(e.occurredAt), end),
          )
          .map((e) => Date.parse(e.occurredAt)),
      );
      // Guided feedback shares the timestamp of its preceding answer. A separately
      // requested lesson, unlike that feedback, is an independent intervention.
      const lesson = earliest(
        disclosures
          .filter((d) => d.skill === skill && d.kind === "lesson" && active(Date.parse(d.at), end))
          .map((d) => Date.parse(d.at)),
      );
      return { answer, lesson };
    };
    const exposure = (u: Unit, first: boolean, end: number) => {
      const { lesson, answer } = onset(u.id, end);
      if (design === prediction) {
        const initial = Math.min(answer, lesson);
        if (disclosures.some((d) => d.skill === u.id && active(Date.parse(d.at), initial))) return;
        if (first ? before(answer, lesson) : before(lesson, answer)) return initial;
        return;
      }
      const committed = earliest(
        (s.projects.find((p) => p.id === u.id)?.history ?? [])
          .filter((r) => r.code.trim() && r.plan.trim() && active(Date.parse(r.at), end))
          .map((r) => Date.parse(r.at)),
      );
      const prerequisite = earliest(
        u.prerequisites.map((id) => {
          const p = onset(id, end);
          return Math.min(p.answer, p.lesson);
        }),
      );
      if (!Number.isFinite(committed)) return;
      if (first ? before(committed, prerequisite) : before(prerequisite, committed)) return committed;
    };

    // Pair the first fresh exam result on each dimension, including partial
    // responses in the denominator. Ordinary practice, project tests, teach-backs
    // and mixed finals are separate instruments and cannot fill a missing cell.
    function checks(u: Unit, anchor: number, end: number) {
      const results = new Map<string, Evidence>();
      const seen = new Set<string>();
      for (const e of bySkill.get(u.id) ?? []) {
        if (seen.has(e.familyId)) continue;
        seen.add(e.familyId);
        const t = Date.parse(e.occurredAt);
        if (
          !active(t, end) ||
          t - anchor < day ||
          !e.delayed ||
          !e.instructionAt ||
          t - Date.parse(e.instructionAt) < day ||
          e.provisional ||
          e.revealed ||
          !e.uncued ||
          e.helpAllowed !== 0 ||
          e.helpUsed !== 0 ||
          e.mode !== "assess" ||
          e.evaluator === "model" ||
          e.rubricVersion !== "bank-v1" ||
          !grades.has(e.attemptId) ||
          !["pass", "partial", "fail"].includes(e.verdict) ||
          results.has(e.dimension)
        )
          continue;
        if (
          !u.exam.some(
            (item) => item.id === e.itemId && item.family === e.familyId && item.dimension === e.dimension,
          )
        )
          continue;
        if (
          disclosures.some(
            (d) =>
              d.skill === u.id &&
              Date.parse(d.at) < t &&
              (d.family === e.familyId || t - Date.parse(d.at) < day),
          )
        )
          continue;
        results.set(e.dimension, e);
      }
      return results;
    }

    let leftPass = 0,
      rightPass = 0,
      total = 0,
      possible = 0;
    const pairs: string[] = [];
    for (let i = 0; i < ids.length; i += 2) {
      const a = bank.get(ids[i]!)!,
        b = bank.get(ids[i + 1]!)!;
      const axes = a.required.filter((d) => b.required.includes(d));
      possible += axes.length;
      const pair = a.id + " / " + b.id;
      // Re-enrolling either unit ends its old matched observation window.
      const end = earliest(
        declarations
          .filter((d) => d.start > start && (d.ids.includes(a.id) || d.ids.includes(b.id)))
          .map((d) => d.start),
      );
      const aStart = exposure(a, true, end),
        bStart = exposure(b, false, end);
      if (aStart === undefined || bStart === undefined) {
        pairs.push(pair + " · waiting for the declared activity order");
        continue;
      }
      const A = checks(a, aStart, end),
        B = checks(b, bStart, end);
      const matched = axes.filter(
        (d) => A.has(d) && B.has(d) && A.get(d)!.policyVersion === B.get(d)!.policyVersion,
      );
      for (const d of matched) {
        if (A.get(d)!.verdict === "pass") leftPass++;
        if (B.get(d)!.verdict === "pass") rightPass++;
        total++;
      }
      pairs.push(pair + " · " + (matched.join(", ") || "waiting for matched checks"));
    }
    const observed = left + " " + leftPass + "/" + total + " · " + right + " " + rightPass + "/" + total;
    const methodNote =
      "First unaided unit exam item per matched dimension, ≥24 hours later. Partial answers count as misses.";
    return {
      title,
      summary: [
        "Prediction · " + outcome,
        observed + " passes · " + (possible - total) + " unmatched of " + possible,
        ...pairs,
        method + " · " + methodNote,
        "Small observational sample. Skill difficulty, prior knowledge and selection effects limit interpretation. No causal conclusion or automatic changes.",
      ].join("\n"),
    };
  });
}
