import type { Snapshot } from "./backend.ts";
import { renderProse } from "./math.ts";

type View = NonNullable<Snapshot["view"]>;
const dimensions = {
  derive: "Derivation",
  transfer: "Transfer",
  implement: "Implementation",
  retain: "Recall",
  explain: "Explanation",
  design: "Design",
  judge: "Judgment",
};
const actions = {
  continue: "Continue in T3",
  diagnostic: "Start in T3",
  probe: "Test your reasoning",
  build: "Build",
  practice: "Practice",
  review: "Recall",
  learn: "Learn",
  "teach-start": "Teach it back",
};
const count = (n: number, name: string) => n + " " + name + (n === 1 ? "" : "s");

function item<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = "", cls = "") {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) renderProse(node, text);
  parent.append(node);
  return node;
}

function expand(parent: HTMLElement, key: string, label: string, status = "") {
  const box = item(parent, "details");
  box.dataset.key = key;
  const summary = item(box, "summary", label);
  if (status) item(summary, "span", status);
  return box;
}

export function renderAnswer(parent: HTMLElement, answer = "") {
  const source = answer.match(/^(`{3,})python\n([\s\S]*)\n\1$/);
  if (source) item(parent, "pre", "", "rl-source").textContent = source[2]!;
  else item(parent, "p", answer);
}

export function overview(parent: HTMLElement, v: View) {
  const panel = item(parent, "div", "", "rl-companion");
  const { active, next, topic, gaps, pending, units, recallDue } = v.companion;
  const course = v.map.some((u) => u.id === active.id);
  const title = (id: string) => units.find((m) => m.id === id)?.title ?? "Discussion";
  const date = (at: string) =>
    new Date(at).toLocaleDateString(undefined, {
      timeZone: v.zone,
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const turn = v.dialogue?.at(-1);
  const replies = (v.dialogue ?? []).filter((t) => t.answer && !t.imported);
  const eyebrow = item(panel, "div", "", "rl-eyebrow");
  item(eyebrow, "span", pending ? "Question open in T3" : topic ? "Last discussed" : "Learning plan");
  if (v.companion.at) item(eyebrow, "time", date(v.companion.at));
  item(panel, "h1", topic ?? (next?.op === "diagnostic" ? "From math to transformers" : title(active.id)));
  if (topic) item(panel, "small", title(active.id) + (pending && turn?.imported ? " · Imported" : ""));
  if (pending && turn) {
    const question = item(panel, "div", "", "rl-question");
    item(question, "p", turn.question);
    if (turn.notebook && !turn.imported)
      item(question, "small", "Editor · " + turn.notebook + " · Save, then say “check my work” in T3.");
  }
  if (course && (v.goal || v.milestone)) item(panel, "p", v.milestone || v.goal);
  const prompt = item(panel, "div", "", "rl-next");
  if (next) {
    item(
      prompt,
      "strong",
      actions[next.op] + (["continue", "diagnostic"].includes(next.op) ? "" : " · " + title(next.id)),
    );
    item(prompt, "p", next.reason);
    if (next.op === "diagnostic" && !v.dialogue?.length)
      item(prompt, "small", "Say “Start my math lesson” in this project’s T3 chat.");
  } else
    item(
      prompt,
      "p",
      v.recommend ? "No new work scheduled. Pick a topic in T3." : "Recommendations are off in Settings.",
    );
  const main = panel;
  const rail = panel;
  item(main, "h2", "Independent reasoning");
  if (active.replies) {
    const plain = active.replies - active.prompted;
    item(
      main,
      "p",
      plain +
        " of " +
        active.replies +
        " discussion " +
        (active.replies === 1 ? "answer" : "answers") +
        " without a recorded hint.",
    );

    item(
      main,
      "small",
      [
        active.prompted + " with hints",
        active.feedback + " with feedback afterward",
        active.confidence === undefined ? "" : "Last confidence " + active.confidence + "%",
      ]
        .filter(Boolean)
        .join(" · "),
    );
    const last = replies.filter((r) => r.skill === active.id).at(-1)!;
    const detail = expand(main, "turn-" + last.id, "Latest reasoning", date(last.answeredAt ?? last.at));
    item(detail, "p", last.question);
    item(detail, "strong", "Your answer");
    renderAnswer(detail, last.answer);
    if (last.note) {
      item(detail, "strong", "Tutor notes");
      item(detail, "p", last.note);
    }
  } else
    item(
      main,
      "small",
      "As you answer in T3, you’ll see where you needed a hint and where you reasoned on your own.",
    );
  item(
    main,
    "small",
    course
      ? (active.checks
          ? count(active.checks, "graded attempt") + " in this unit."
          : "No graded attempts in this unit yet.") +
          " Discussion guides practice. Only independent checks establish mastery."
      : "Discussion only. Tutor observations and recall prompts are ungraded.",
  );

  item(rail, "h2", "What to revisit");
  const issues = v.dimensions.filter((d) => d.repair || d.pending || d.disputed);
  for (const d of issues) {
    item(rail, "p", title(d.skillId) + " · " + dimensions[d.dimension]);
    item(rail, "small", d.disputed ? "Grade disputed" : d.repair ? "Missed check" : "Needs verification");
  }
  if (gaps.length) item(rail, "small", "Tutor observations · ungraded");
  const byId = new Map(replies.map((r) => [r.id, r]));
  const earlier = gaps.length > 3 ? expand(rail, "older", "Earlier observations") : undefined;
  for (const [i, gap] of gaps.entries()) {
    const target = i > 2 ? earlier! : rail;
    const source = byId.get(gap.id)!;
    const row = expand(target, "gap-" + gap.id, gap.gap);
    item(row, "small", gap.topic + " · " + date(source.answeredAt ?? source.at));
    item(row, "p", source.question);
    renderAnswer(row, source.answer);
  }
  if (earlier) rail.append(earlier);
  if (!issues.length && !gaps.length)
    item(rail, "small", "No open gaps recorded. A missed check or a tutor observation will appear here.");

  item(rail, "h2", "Review queue");
  const queue = v.dimensions
    .filter((d) => d.due && !d.disputed && !v.postponed.some((p) => p.id === d.skillId && p.day >= v.day))
    .map((d) => ({
      when: d.due!,
      label: title(d.skillId) + " · " + dimensions[d.dimension],
      due: d.due! <= v.day,
    }));
  for (const u of units) {
    if (!u.recallAt) continue;
    const when = new Date(u.recallAt).toLocaleTimeString(undefined, {
      timeZone: v.zone,
      hour: "numeric",
      minute: "2-digit",
    });
    queue.push({
      when: u.recallAt,
      label: (u.topic ?? title(u.id)) + " · Recall after discussion · " + when,
      due: recallDue.includes(u.id),
    });
  }
  if (v.paused || !queue.length)
    item(
      rail,
      "small",
      v.paused
        ? "Reviews paused in Settings."
        : "After a discussion or check, upcoming recall dates appear here.",
    );
  else {
    const list = queue.sort((a, b) => Number(b.due) - Number(a.due) || a.when.localeCompare(b.when));
    let target: HTMLElement = rail;
    for (const [i, q] of list.entries()) {
      if (i === 4) target = expand(rail, "queue", "More reviews");
      item(target, "small", q.due ? "Due now" : q.when.length === 10 ? q.when : date(q.when), "rl-when");
      item(target, "p", q.label);
    }
  }

  item(main, "h2", "Skill map");
  if (!course) {
    for (const u of units.filter((u) => u.subject === active.subject && u.concept)) {
      const box = expand(main, "discussion-" + u.id, u.concept!, u.replies ? "Discussed" : "Question open");
      item(box, "p", count(u.replies, "answer") + " · " + u.prompted + " with hints");
      if (u.topic) item(box, "small", u.topic);
    }
  }
  const curriculum = course ? main : expand(main, "course", "Machine learning curriculum");
  item(curriculum, "small", "Open a unit for prerequisites, help used and evidence.");
  const map = item(curriculum, "div", "", "rl-map");
  for (const u of v.map) {
    const activity = units.find((x) => x.id === u.id)!;
    const status = u.states.some((d) => d.repair)
      ? "Revisit"
      : u.level !== null
        ? "Level " + u.level + " / 5"
        : activity.checks
          ? "Checking"
          : activity.replies
            ? "Discussed"
            : u.id === active.id
              ? "In focus"
              : "Unassessed";
    const box = expand(map, "map-" + u.id, u.title, status);
    if (u.id === active.id) box.classList.add("rl-focus");
    item(box, "p", u.objective);
    if (u.prerequisites.length) item(box, "small", "Builds on " + u.prerequisites.map(title).join(" and "));
    if (activity.replies)
      item(
        box,
        "p",
        count(activity.replies, "answer") + " · " + activity.prompted + " with hints · " + activity.topic,
      );
    for (const d of u.states) {
      item(
        box,
        "p",
        dimensions[d.dimension] +
          " · " +
          (d.level === null ? "Unverified" : "Level " + d.level) +
          " · " +
          count(d.independentIds.length, "independent check"),
      );
    }
    if (!u.states.length) item(box, "small", "No recorded checks yet.");
    for (const e of v.current
      .filter((e) => e.skillId === u.id)
      .slice(-3)
      .reverse()) {
      const proof = expand(
        box,
        "proof-" + e.id,
        dimensions[e.dimension] + " · " + e.verdict,
        date(e.occurredAt),
      );
      item(
        proof,
        "small",
        [
          e.mode,
          e.provisional ? "provisional" : e.evaluator,
          e.helpUsed === "unknown"
            ? "help unknown"
            : e.helpUsed || e.revealed
              ? "with help"
              : "no help recorded",
          e.delayed ? "delayed" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      );
      const attempt = v.attempts.find((a) => a.id === e.id || a.id === e.supersedes);
      if (attempt) {
        item(proof, "p", attempt.prompt);
        item(proof, "p", attempt.entry.answer);
        if (attempt.entry.thinking) item(proof, "p", attempt.entry.thinking);
      }
      for (const observation of e.observations) item(proof, "p", observation);
    }
  }
  item(rail, "h2", "Projects & experiments");
  if (!v.projects.length && !v.experiments.length)
    item(rail, "small", "Say “Let’s build” or “Let’s test a hypothesis” in T3 to start a project.");
  for (const p of v.projects) {
    const rev = p.history.at(-1);
    const box = expand(
      rail,
      "build-" + p.id,
      title(p.id),
      p.blocker ? "Blocked" : !rev || p.code !== rev.code ? "Draft" : (rev.result?.status ?? "Committed"),
    );
    if (p.blocker) item(box, "p", "Waiting on " + title(p.blocker));
    item(box, "p", p.plan);
    if (rev)
      item(
        box,
        "small",
        "Revision " + p.history.length + " · " + date(rev.at) + (rev.help ? " · assisted" : ""),
      );
    if (rev?.result) item(box, "p", rev.result.output);
  }
  for (const e of v.experiments.slice().reverse()) {
    const last = e.results.at(-1);
    const box = expand(
      rail,
      "experiment-" + e.id,
      title(e.skill) + " · " + date(e.at),
      last ? "Recorded" : "Predicted",
    );
    item(box, "p", e.proposal.prediction);
    if (last) {
      item(box, "p", last.outcome);
      item(box, "small", last.nextQuestion);
    }
  }
}
