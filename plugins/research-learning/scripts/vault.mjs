// This projection consumes only the public study snapshot. It never reads the
// journal, runner files, assessments, user annotations or provider configuration.
import { createHash } from "node:crypto";
import { concepts } from "../src/concepts.ts";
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
  const fence = "\x60".repeat(Math.max(3, ...(match[2].match(/\x60+/g) ?? []).map((s) => s.length + 1)));
  return fence + "python\n" + match[2].replace(/\r\n?/g, "\n") + "\n" + fence;
}

function markdown(group, paths, gaps) {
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
  const related = group.links
    .map((id) => paths.get(id))
    .filter(Boolean)
    .map((p) => "[[" + p.slice(0, -3) + "|" + p.split("/")[1].slice(0, -3) + "]]");
  const sections = ["# " + plain(group.concept), prose(group.summary)];
  if (gaps.length) sections.push("**Revisit** · " + prose(gaps.at(-1)));
  if (related.length) sections.push(related.join("  ·  "));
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

export function projectNotes({ revision, view: v }) {
  const base = { schema: 1, revision };
  if (!v) return { notes: [], index: { ...base, locked: true } };
  const groups = concepts((v.dialogue ?? []).filter((t) => !t.imported));
  const paths = new Map(groups.map((g) => [g.id, segment(g.subject) + "/" + segment(g.concept) + ".md"]));
  const closed = new Set(groups.flatMap((g) => g.turns.map((t) => t.resolves)));
  const notes = [];
  const entries = groups.map((g) => {
    const path = paths.get(g.id);
    const gaps = g.turns.filter((t) => t.gap && !closed.has(t.id)).map((t) => t.gap);
    notes.push({ path, body: markdown(g, paths, gaps) });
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
      gaps: gaps.length,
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
  return { notes, index: { ...base, locked: false, entries, recommendation } };
}
