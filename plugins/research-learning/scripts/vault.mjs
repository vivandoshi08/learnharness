// This projection consumes only the public study snapshot. It never reads the
// journal, runner files, assessments, user annotations or provider configuration.
import { createHash } from "node:crypto";
import { concepts, previousConcepts } from "../src/concepts.ts";
import { mathParts } from "../src/math.ts";

function segment(title) {
  const clean = title
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N} ()'_,.+–—-]/gu, "-")
    .replace(/^[. ]+|[. ]+$/g, "")
    .replace(/ +/g, " ");
  const short = Array.from(clean).slice(0, 54).join("").trimEnd();
  if (short === title && short && !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short)) return short;
  return (short || "Topic") + " – " + createHash("sha256").update(title).digest("hex").slice(0, 10);
}

// Only this renderer may emit links, HTML boundaries, callouts or embeds.
// Keep math readable, and put code in literal, length-matched fences.
function plain(s) {
  return s
    .replaceAll("\0", "�")
    .replace(/\r\n?/g, "\n")
    .replace(/[%&<>![\]\x60#|]/g, (c) => "&#" + c.charCodeAt(0) + ";")
    .replace(/(^|\n)([-~=>])/g, "$1\\$2");
}
function prose(s) {
  return mathParts(s)
    .map(({ text, tex, display }) => {
      if (
        !tex ||
        /[<>!]|\[\[|\\(?:href|url|html|require|includegraphics|class|style|unicode|def|newcommand)/i.test(tex)
      )
        return plain(text).replace(/\$/g, "&#36;");
      return display ? "\n\n$$\n" + tex + "\n$$\n\n" : "$" + tex + "$";
    })
    .join("")
    .trim();
}
function reply(answer) {
  if (!answer) return "_Awaiting your response._";
  const match = answer.match(/^(\x60{3,})python\n([\s\S]*)\n\1$/);
  if (!match) return prose(answer);
  return literal(match[2], "python");
}

function literal(text, language) {
  let width = 3;
  for (const run of text.matchAll(/\x60+/g)) width = Math.max(width, run[0].length + 1);
  const fence = "`".repeat(width);
  return fence + language + "\n" + text.replace(/\r\n?/g, "\n") + "\n" + fence;
}

function reading(reference) {
  const blocks = [prose(reference.definition), prose(reference.intuition)];
  for (const section of reference.sections) {
    blocks.push("## " + plain(section.title), prose(section.text));
    if (section.diagram) blocks.push(literal(section.diagram, "text"));
    if (section.code) blocks.push(literal(section.code, "python"));
  }
  blocks.push("## Test yourself", reference.recall.map((q, i) => i + 1 + ". " + prose(q)).join("\n"));
  return blocks;
}

function markdown(group, paths, incoming) {
  const attempts = group.turns
    .map((t) =>
      [
        "**" + t.at.slice(0, 10) + "**" + (t.assisted ? " · With help" : ""),
        prose(t.question),
        reply(t.answer),
        ...(t.note ? ["**Tutor**\n" + prose(t.note)] : []),
      ].join("\n\n"),
    )
    .reverse();
  const related = [...new Set([...group.links, ...incoming])]
    .map((id) => paths.get(id))
    .filter(Boolean)
    .map(wiki);
  const sections = ["# " + plain(group.concept)];
  if (group.reference) sections.push(...reading(group.reference));
  else if (!group.takeaway) sections.push(prose(group.summary));
  if (related.length) sections.push("## Related concepts", related.join("  ·  "));
  if (group.takeaway) sections.push("## Your last takeaway", prose(group.takeaway));
  if (group.openGaps.length)
    sections.push("## Still open", ...group.openGaps.map((t) => "- " + prose(t.gap)));
  if (group.resolvedGaps.length)
    sections.push(
      "## Resolved in discussion",
      ...group.resolvedGaps.map(
        ({ gap, resolution }) =>
          "- " +
          prose(gap.gap) +
          "  \n  " +
          resolution.at.slice(0, 10) +
          " · " +
          (resolution.summary ? prose(resolution.summary) : "See the follow-up in discussion history."),
      ),
    );
  const last = group.turns.at(-1);
  if (last.answer === undefined && (group.reference || group.summary !== last.question))
    sections.push("## Open question", prose(last.question));
  sections.push(
    "> [!example]- Discussion history · " +
      attempts.length +
      "\n" +
      attempts
        .join("\n\n---\n\n")
        .split("\n")
        .map((line) => "> " + line)
        .join("\n"),
  );
  return sections.join("\n\n");
}

const wiki = (p) => "[[" + p.slice(0, -3) + "|" + p.split("/")[1].slice(0, -3) + "]]";
const notePath = (g) => segment(g.subject) + "/" + segment(g.concept) + ".md";

export function projectNotes({ revision, view: v }) {
  const base = { schema: 1, revision };
  if (!v) return { notes: [], index: { ...base, locked: true } };
  const turns = (v.dialogue ?? []).filter((t) => !t.imported);
  const groups = concepts(turns);
  const paths = new Map(groups.map((g) => [g.id, notePath(g)]));
  const retired = new Map();
  const destinations = new Map(groups.flatMap((g) => g.turns.map((t) => [t.id, notePath(g)])));
  for (const turn of turns) {
    for (const former of previousConcepts(turn)) {
      const old = notePath(former);
      const destination = destinations.get(turn.id);
      if (destination || !retired.has(old)) retired.set(old, destination ?? null);
    }
  }
  const incoming = new Map(groups.map((g) => [g.id, []]));
  for (const g of groups) for (const dest of g.links) incoming.get(dest).push(g.id);
  const notes = [];
  const entries = groups.map((g) => {
    const path = paths.get(g.id);
    notes.push({ path, body: markdown(g, paths, incoming.get(g.id)) });
    const latest = g.turns.at(-1);
    const bindings = new Set(g.turns.map((t) => t.skill));
    const unit = bindings.size === 1 ? v.map.find((u) => u.id === latest.skill) : undefined;
    const context = v.companion.units.find((u) => u.id === latest.skill);
    // Unit evidence is broader than an individual note. Only the last discussion
    // in a unit carries its conversation recall date.
    const current = context?.last && g.turns.some((t) => t.answer && (t.answeredAt ?? t.at) === context.last);
    return {
      path,
      subject: g.subject,
      concept: g.concept,
      links: g.links.map((id) => paths.get(id)),
      gaps: g.openGaps.length,
      pending: latest.answer === undefined,
      recallAt: current ? context.recallAt : undefined,
      unit: unit && {
        title: unit.title,
        level: unit.level,
        target: unit.target,
        ready: unit.ready,
        repair: unit.states.some((s) => s.repair),
        checks: context?.checks ?? 0,
        due: v.due.some((d) => d.skillId === unit.id),
      },
    };
  });
  const next = v.companion.next;
  const selected =
    next && groups.find((g) => g.turns.some((t) => (next.turn ? t.id === next.turn : t.skill === next.id)));
  const recommendation = next
    ? {
        op: next.op,
        reason: next.reason,
        path: selected && paths.get(selected.id),
        title: selected?.concept ?? v.map.find((u) => u.id === next.id)?.title ?? "Study",
      }
    : undefined;
  return { notes, retired, index: { ...base, locked: false, entries, recommendation } };
}
