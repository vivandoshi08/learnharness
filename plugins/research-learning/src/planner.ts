import type { State } from "./engine.ts";
import { units } from "./curricula.ts";
import { project, skillLevel, localDay, type DimensionState } from "./evidence.ts";

type Activity = {
  id: string;
  op: "learn" | "practice" | "review" | "build" | "teach-start";
  minutes: number;
  reason: string;
  review?: boolean;
  advanced?: boolean;
  dimension?: string;
};

function availableTeachBack(s: State, id: string, states: DimensionState[], now: string) {
  for (const dimension of ["derive", "transfer"] as const) {
    const d = states.find((d) => d.dimension === dimension);
    if (d?.level !== 4 || d.pending || d.repair) continue;
    const checks = s.teach?.filter((t) => t.skill === id && t.dimension === dimension) ?? [];
    if (checks.length >= 3 || checks.some((t) => t.status === "submitted" || t.status === "active")) continue;
    const prior = checks.filter((t) => t.submitted).at(-1)?.submitted;
    if (prior) {
      const latest = (s.disclosures ?? []).reduce(
        (at, d) => (d.skill === id ? Math.max(at, Date.parse(d.at)) : at),
        Date.parse(prior),
      );
      if (Date.parse(now) - latest < 86_400_000) continue;
    }
    return dimension;
  }
}

// Always rebuild from the journal. A completed plan node or a saved artifact carries no credit.
export function plan(s: State, now: string) {
  const dimensions = project(s.evidence, now, s.zone, s.offsets);
  const day = localDay(now, s.zone);
  const goals = s.goals ?? [];
  const map = units.map((u) => {
    const target = goals.find((g) => g.id === u.id)?.target ?? s.target;
    const level = skillLevel(dimensions, u.id, u.required);
    const states = dimensions.filter((d) => d.skillId === u.id);
    const build = states.find((d) => d.dimension === "implement");
    const buildReady = !!build && (build.level ?? 0) >= 4 && !build.pending && !build.repair;
    const ready =
      level !== null &&
      level >= target &&
      !states.some((d) => u.required.includes(d.dimension) && (d.pending || d.repair));
    return {
      id: u.id,
      title: u.title,
      objective: u.objective,
      required: u.required,
      prerequisites: u.prerequisites,
      states,
      level,
      target,
      ready,
      buildReady,
    };
  });
  type Skill = (typeof map)[number];
  const skills = new Map(map.map((u) => [u.id, u]));
  const allowed = (id: string) => skills.has(id) && !s.postponed.some((p) => p.id === id && p.day >= day);
  const unlocks = (id: string) =>
    map.filter((u) => !u.ready && u.prerequisites.includes(id) && allowed(u.id)).length;
  const compare = (a: Skill, b: Skill) => unlocks(b.id) - unlocks(a.id) || a.id.localeCompare(b.id);
  const required = (d: DimensionState) =>
    skills.get(d.skillId)?.required.includes(d.dimension) || d.dimension === "implement";
  const due = dimensions
    .filter((d) => !s.paused && d.due && d.due <= day && !d.disputed && allowed(d.skillId))
    .sort(
      (a, b) =>
        a.due!.localeCompare(b.due!) ||
        Number(b.repair) - Number(a.repair) ||
        Number(required(b)) - Number(required(a)) ||
        (a.level ?? 0) - (b.level ?? 0) ||
        Number(b.skillId === s.focus) - Number(a.skillId === s.focus) ||
        a.skillId.localeCompare(b.skillId) ||
        a.dimension.localeCompare(b.dimension),
    );

  const activities: Activity[] = [];
  const reserve = Math.floor(s.minutes * 0.15);
  let left = s.minutes - reserve,
    reviewLeft = Math.floor(s.minutes * 0.25);
  const oversized: Activity[] = [];
  let preferWhole = false;
  const add = (a: Activity) => {
    if (!left || !allowed(a.id) || activities.some((b) => a.id === b.id && a.op === b.op)) return;
    if (preferWhole && a.minutes > left) {
      oversized.push(a);
      return;
    }
    if (!a.review && left < 3 && activities.length) return;
    const minutes = Math.min(a.minutes, left, a.review ? reviewLeft : Infinity);
    if (!minutes) return;
    const checkpoint =
      a.op === "build"
        ? "isolate one failing case"
        : a.op === "learn"
          ? "answer one placement question"
          : "work through one question";
    const reason = minutes < a.minutes ? a.reason + " Short checkpoint · " + checkpoint + "." : a.reason;
    activities.push({ ...a, minutes, reason });
    left -= minutes;
    if (a.review) reviewLeft -= minutes;
  };
  function build(u: Skill, reason: string, review = false) {
    const d = u.states.find((x) => x.dimension === "implement");
    const advanced = d?.repair
      ? d.lastFamily === "transfer-" + u.id
      : !!d?.independentIds.length && d.lastFamily === "build-" + u.id;
    const instruction = d?.repair
      ? "Repair the failed implementation check."
      : advanced
        ? "Use a distinct revision for the transfer project."
        : d?.level === 3
          ? "Repeat independently on a fresh revision after a delay."
          : s.projects.some((p) => p.id === u.id)
            ? "Resume your saved artifact."
            : "Test the theory with an independent implementation.";
    add({
      id: u.id,
      op: "build",
      minutes: review ? 10 : 25,
      reason: reason + " " + instruction,
      review,
      advanced,
    });
  }
  function review(d: DimensionState, prefix = "") {
    const reason = prefix + (d.repair ? "Rebuild after a missed check." : "Recall due " + d.due + ".");
    if (d.dimension === "implement") build(skills.get(d.skillId)!, reason, true);
    else add({ id: d.skillId, op: "review", minutes: 5, reason, review: true, dimension: d.dimension });
  }
  function study(u: Skill, reason: string, minutes = 15) {
    if (!allowed(u.id)) return;
    if (u.ready && !u.buildReady && u.id !== "probability") return build(u, reason);
    if (u.target === 5 && u.level === 4) {
      const dimension = availableTeachBack(s, u.id, u.states, now);
      if (dimension)
        return add({
          id: u.id,
          op: "teach-start",
          dimension,
          minutes: 12,
          reason: reason + " Explain a boundary case for human review.",
        });
    }
    const experience = u.states.some((d) => u.required.includes(d.dimension));
    const why = u.states.some((d) => d.repair)
      ? "Revisit the reasoning behind the last missed check."
      : experience
        ? "Apply the idea to a different example."
        : "Start with three placement questions.";
    add({ id: u.id, op: experience ? "practice" : "learn", reason: reason + " " + why, minutes });
  }

  // A top-down project detour can deliberately bypass the normal prerequisite order.
  // A bottom-up goal instead resolves to the earliest actionable leaves of its DAG.
  function roots(u: Skill): Skill[] {
    if (!allowed(u.id)) return [];
    const gaps = u.prerequisites.map((id) => skills.get(id)!).filter((p) => !p.ready);
    if (!gaps.length || u.ready) return [u];
    return gaps.flatMap(roots).sort(compare);
  }
  if (s.recommend) {
    const pin = skills.get(s.pin);
    if (pin && allowed(pin.id)) {
      const next = due.find((d) => d.skillId === pin.id);
      if (next && reviewLeft) review(next, "Pinned by you. ");
      else study(pin, "Pinned by you.", 10);
    }
    for (const d of due) {
      if (!reviewLeft || !left) break;
      review(d);
    }

    const open = s.projects
      .filter((p) => allowed(p.id))
      .sort(
        (a, b) =>
          Number(b.id === s.focus) - Number(a.id === s.focus) ||
          (b.history.at(-1)?.at ?? "").localeCompare(a.history.at(-1)?.at ?? "") ||
          a.id.localeCompare(b.id),
      );
    for (const p of open) {
      if (!p.blocker || !allowed(p.blocker)) continue;
      const gap = skills.get(p.blocker)!;
      if (gap.ready) build(skills.get(p.id)!, "The blocker is resolved.");
      else study(gap, "Unblock " + skills.get(p.id)!.title + ".", 10);
    }

    const targets = map
      .filter((u) => allowed(u.id) && (u.id === s.focus || goals.some((g) => g.id === u.id)))
      .map((u) => {
        const g = goals.find((g) => g.id === u.id);
        return {
          u,
          deadline: g?.deadline ?? (u.id === s.focus ? s.deadline : ""),
          milestone: g?.milestone ?? (u.id === s.focus ? s.milestone : ""),
          minutes: g?.minutes ?? 15,
        };
      })
      .sort(
        (a, b) =>
          (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31") ||
          Number(b.u.id === s.focus) - Number(a.u.id === s.focus) ||
          compare(a.u, b.u),
      );
    for (const { u, deadline, milestone, minutes } of targets) {
      if (u.ready) continue;
      const first = roots(u)[0];
      if (!first) continue;
      const dueText = deadline ? " Due " + deadline + "." : "";
      const context = first.id === u.id ? milestone || u.objective : "Prerequisite for " + u.title + ".";
      study(first, context + dueText, Math.min(15, minutes));
    }
    // Keep the primary objective ahead of optional work. Fill the remaining slot with
    // a complete task when possible, falling back to one smaller project checkpoint.
    preferWhole = activities.length > 0;
    for (const p of open) {
      if (!p.blocker && !skills.get(p.id)!.buildReady) build(skills.get(p.id)!, "Project in progress.");
    }
    for (const { u } of targets) {
      if (u.ready && !u.buildReady && u.id !== "probability") build(u, "Theory target met.");
    }
    for (const id of s.interests ?? []) {
      const u = skills.get(id);
      if (!u || !allowed(id) || u.ready) continue;
      const next = roots(u)[0];
      if (next) study(next, "From your interests · " + u.title + ".", 10);
    }
    preferWhole = false;
    for (const item of oversized) add(item);
    if (s.focus !== "probability") {
      const next = map
        .filter(
          (u) =>
            allowed(u.id) &&
            u.id !== "probability" &&
            !u.ready &&
            !activities.some((a) => a.id === u.id) &&
            u.prerequisites.every((id) => skills.get(id)?.ready),
        )
        .sort(compare)[0];
      if (next) study(next, "Open the next dependency.", 10);
    }
  }
  return { map, dimensions, due, activities, reserve, left, day };
}
