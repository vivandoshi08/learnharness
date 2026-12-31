import type { Turn } from "./dialogue.ts";

export type Concept = {
  id: string;
  subject: string;
  concept: string;
  turns: Turn[];
  links: string[];
  summary: string;
};

type Key = Pick<Concept, "subject" | "concept">;
const normalize = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export const conceptId = (k: Key) =>
  "concept:" + JSON.stringify([normalize(k.subject), normalize(k.concept)]);

// Read-only migration of the numbered math-to-transformers lessons.
// Keep unfamiliar titles distinct. Never rewrite journal rows or infer grades.
const series = ["Prediction errors", "Batch gradients", "Learning rate", "Implementing an epoch"];
function legacy(t: Turn) {
  const topic = t.topic.trim();
  const math = t.skill === "loss" && /^chapter 3\b/i.test(topic);
  const section = math && topic.match(/\b5\.(1[abc]?|2)\b/i)?.[1]?.toLowerCase();
  const position = section ? (section === "2" ? 3 : section === "1c" ? 2 : section === "1b" ? 1 : 0) : -1;
  const subject = "Machine Learning";
  const concept = series[position] ?? topic;
  const links = position > 0 ? [{ subject, concept: series[position - 1]! }] : [];
  return { subject, concept, links };
}

export function concepts(turns: Turn[]): Concept[] {
  const byId = new Map<string, Concept>();
  const subjects = new Map<string, string>();
  for (const turn of turns) {
    if (turn.answer === "") continue;
    const {
      subject: label,
      concept,
      links,
    } = turn.subject && turn.concept
      ? { subject: turn.subject, concept: turn.concept, links: turn.links ?? [] }
      : legacy(turn);
    const subject = subjects.get(normalize(label)) ?? label;
    subjects.set(normalize(label), subject);
    const id = conceptId({ subject, concept });
    const group: Concept = byId.get(id) ?? { id, subject, concept, turns: [], links: [], summary: "" };
    group.turns.push(turn);
    if (turn.summary) group.summary = turn.summary;
    for (const link of links) {
      const target = conceptId(link);
      if (target !== id && !group.links.includes(target)) group.links.push(target);
    }
    byId.delete(id);
    byId.set(id, group);
  }
  return [...byId.values()].reverse().map((group) => {
    group.links = group.links.filter((id) => byId.has(id));
    if (!group.summary) {
      const recent = group.turns.findLast((t) => t.note);
      const excerpt = recent?.note?.split(/\n/).at(-1) ?? group.turns.at(-1)!.question;
      group.summary = excerpt.length > 360 ? excerpt.slice(0, 357) + "…" : excerpt;
    }
    return group;
  });
}
