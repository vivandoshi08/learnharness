import type { Turn } from "./dialogue.ts";
import type { Reference } from "./reference.ts";
import { mlNotes } from "./ml-notes.ts";

export type Concept = {
  id: string;
  subject: string;
  concept: string;
  turns: Turn[];
  links: string[];
  summary: string;
  takeaway?: string;
  reference?: Reference;
  importedReference?: boolean;
  openGaps: Turn[];
  resolvedGaps: { gap: Turn; resolution: Turn }[];
};

type Key = Pick<Concept, "subject" | "concept">;
const normalize = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export const conceptId = (k: Key) =>
  "concept:" + JSON.stringify([normalize(k.subject), normalize(k.concept)]);

// Only the original numbered lessons in the authored course need migration.
// A different subject, a custom title or an unknown chapter keeps its identity.
const series = [
  "Prediction errors",
  "Batch gradients",
  "Learning rate",
  "Implementing an epoch",
  "Training loop",
  "Learned parameters",
  "Loss and optimization",
  "Stacked linear layers",
  "Activation functions",
];
const chapterIndex: Record<string, number> = {
  "1": 0,
  "1a": 0,
  "1b": 1,
  "1c": 2,
  "2": 3,
  "3": 4,
  "4": 5,
  "5": 6,
  "6": 7,
  "7": 8,
};
const ml = "Machine Learning";
const numbered = (t: Turn) =>
  t.skill === "loss" && /^chapter 3\b/i.test(t.topic.trim())
    ? t.topic.match(/\b5\.(1[abc]?|[2-7])\b/i)?.[1]?.toLowerCase()
    : undefined;
export function noteIdentity(t: Turn) {
  const section = numbered(t);
  const index = section ? (chapterIndex[section] ?? -1) : -1;
  const subject = t.subject ?? ml;
  const split = subject === ml && t.concept === "Loss and optimization" && section === "6";
  const concept = (!t.concept || split ? series[index] : t.concept) ?? t.topic.trim();
  const links = [...(t.links ?? [])];
  if (subject === ml && index > 0 && concept === series[index])
    links.push({ subject, concept: series[index - 1]! });
  return { subject, concept, links, authored: subject === ml && index >= 0 && concept === series[index] };
}

// Titles that v0.4 used for individual exchanges. Never infer an obsolete
// name by scanning arbitrary files or treating a lower revision as an erase.
export function previousConcepts(t: Turn): Key[] {
  const prior: Key[] = [];
  const current = noteIdentity(t);
  if (!t.subject && ["3", "4", "5", "6", "7"].includes(numbered(t) ?? ""))
    prior.push({ subject: ml, concept: t.topic.trim() });
  if (t.subject && t.concept && t.concept !== current.concept)
    prior.push({ subject: t.subject, concept: t.concept });
  if (t.answer === "") prior.push(current);
  return prior;
}

export function concepts(turns: Turn[]): Concept[] {
  const byId = new Map<string, Concept>();
  const subjects = new Map<string, string>();
  const resolutions = new Map(
    turns.filter((t) => t.resolves && t.answer && !t.imported).map((t) => [t.resolves, t]),
  );
  for (const turn of turns) {
    if (turn.answer === "") continue;
    const { subject: label, concept, links, authored } = noteIdentity(turn);
    const subject = subjects.get(normalize(label)) ?? label;
    subjects.set(normalize(label), subject);
    const id = conceptId({ subject, concept });
    const group: Concept = byId.get(id) ?? {
      id,
      subject,
      concept,
      turns: [],
      links: [],
      summary: "",
      openGaps: [],
      resolvedGaps: [],
    };
    group.turns.push(turn);
    if (turn.summary && !turn.imported) group.takeaway = turn.summary;
    if (turn.imported && turn.reference && (!group.reference || group.importedReference)) {
      group.reference = turn.reference;
      group.importedReference = true;
    }
    if (turn.answer && !turn.imported) {
      if (turn.reference) {
        group.reference = turn.reference;
        delete group.importedReference;
      } else if (
        authored &&
        Object.hasOwn(mlNotes, concept) &&
        (!group.reference || group.importedReference)
      ) {
        group.reference = mlNotes[concept]!;
        delete group.importedReference;
      }
    }
    if (turn.gap && !turn.imported) {
      const resolution = resolutions.get(turn.id);
      if (resolution) group.resolvedGaps.push({ gap: turn, resolution });
      else group.openGaps.push(turn);
    }
    for (const link of links) {
      const target = conceptId(link);
      if (target !== id && !group.links.includes(target)) group.links.push(target);
    }
    byId.delete(id);
    byId.set(id, group);
  }
  return [...byId.values()].reverse().map((group) => {
    group.links = group.links.filter((id) => byId.has(id));
    const recent = group.turns.findLast((t) => t.note);
    const excerpt = recent?.note?.split(/\n/).at(-1) ?? group.turns.at(-1)!.question;
    group.summary = group.takeaway ?? (excerpt.length > 360 ? excerpt.slice(0, 357) + "…" : excerpt);
    return group;
  });
}
