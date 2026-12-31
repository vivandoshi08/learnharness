import { randomUUID } from "node:crypto";
import { units } from "./curricula.ts";
import { disclose, field, hash, unit, type Input, type State } from "./engine.ts";
import { question as singleQuestion } from "./policy.ts";
import { noteIdentity, conceptId } from "./concepts.ts";
import { validReference, type Reference } from "./reference.ts";
import { reviews } from "./review.ts";

type Concept = { subject: string; concept: string };

// Conversation is a notebook, never a source of verified grades. An unanswered
// final prompt is resumable. An empty answer means it was explicitly skipped.
export type Turn = {
  id: string;
  at: string;
  skill: string;
  topic: string;
  subject?: string;
  concept?: string;
  links?: Concept[];
  summary?: string;
  reference?: Reference;
  question: string;
  assisted: boolean;
  answer?: string;
  answeredAt?: string;
  feedbackAt?: string;
  confidence?: number;
  note?: string;
  gap?: string;
  resolves?: string;
  notebook?: string;
  starterHash?: string;
  imported?: true;
};

const keys = new Set([
  "id",
  "at",
  "skill",
  "topic",
  "subject",
  "concept",
  "links",
  "summary",
  "reference",
  "question",
  "assisted",
  "answer",
  "answeredAt",
  "feedbackAt",
  "confidence",
  "note",
  "gap",
  "resolves",
  "notebook",
  "starterHash",
  "imported",
]);
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max && !!v.trim();

// Opaque skill IDs keep arbitrary subjects out of every graded course operation.
// Rebuild each ID when restoring data. Subject and concept are display text only.
export const normalizeLabel = (v: string) => v.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const key = (subject: string, concept: string) =>
  "discussion:" + hash([normalizeLabel(subject), normalizeLabel(concept)]);
export const isDiscussion = (id: string) => id.startsWith("discussion:");

function label(v: unknown, max: number): v is string {
  return (
    typeof v === "string" && text(v, max) && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(v) && !!normalizeLabel(v)
  );
}

function validLinks(links: unknown): links is Concept[] {
  return (
    Array.isArray(links) &&
    links.length <= 8 &&
    links.every(
      (v) =>
        v &&
        typeof v === "object" &&
        Object.getPrototypeOf(v) === Object.prototype &&
        Object.keys(v).every((k) => k === "subject" || k === "concept") &&
        label(v.subject, 80) &&
        label(v.concept, 120),
    )
  );
}

function validIdentity(t: Turn) {
  const builtIn = units.some((u) => u.id === t.skill);
  if (t.subject === undefined && t.concept === undefined) return builtIn && t.links === undefined;
  return (
    label(t.subject, 80) &&
    label(t.concept, 120) &&
    (t.links === undefined || validLinks(t.links)) &&
    (builtIn ? t.subject === "Machine Learning" : t.skill === key(t.subject, t.concept))
  );
}

function sameConcept(prior: Turn, next: Turn) {
  // Allow a legacy, untagged observation to be resolved after updating the tutor.
  return (
    prior.skill === next.skill &&
    (!prior.concept ||
      (!!next.concept &&
        (normalizeLabel(prior.concept) === normalizeLabel(next.concept) ||
          conceptId(noteIdentity(prior)) === conceptId(noteIdentity(next)))))
  );
}

function identity(s: State, c: Input) {
  const prev = c.op === "advance" ? s.dialogue?.at(-1) : undefined;
  const tagged = c.subject !== undefined || c.concept !== undefined;
  const builtIn = c.unit === undefined ? undefined : unit(field(c, "unit", 80, true)).id;
  const inherit = !builtIn && !tagged && !prev?.imported && !!prev?.subject;
  const subject = inherit ? prev.subject : c.subject;
  const concept = inherit ? prev.concept : c.concept;
  if (!tagged && !inherit) {
    if (!builtIn && s.discussionFocus)
      throw Error("Specify a subject and concept, or explicitly select a course unit.");
    if (c.links !== undefined) throw Error("Specify a subject and concept before linking notes.");
    return { skill: builtIn ?? s.focus };
  }
  if (!label(subject, 80) || !label(concept, 120))
    throw Error("Specify a single-line subject (up to 80 characters) and concept (up to 120).");
  if (builtIn && subject !== "Machine Learning") throw Error("Only Machine Learning can link a course unit.");
  if (c.links !== undefined && !validLinks(c.links))
    throw Error("Link at most eight subject and concept pairs.");
  return {
    skill: inherit ? prev.skill : (builtIn ?? key(subject, concept)),
    subject: subject.trim(),
    concept: concept.trim(),
    ...(c.links
      ? {
          links: c.links.map(({ subject, concept }) => ({
            subject: subject.trim(),
            concept: concept.trim(),
          })),
        }
      : {}),
  };
}

export function eraseSubject(s: State, c: Input) {
  if (c.confirm !== "ERASE") throw Error("Confirm removal.");
  const subject = normalizeLabel(field(c, "subject", 80, true));
  const remove = new Set(
    s.dialogue
      ?.filter((t) => isDiscussion(t.skill) && t.subject && normalizeLabel(t.subject) === subject)
      .map((t) => t.skill),
  );
  if (!remove.size) throw Error("Choose an existing discussion subject.");
  s.dialogue = s.dialogue!.filter((t) => !remove.has(t.skill));
  // Retain links to any identically named concept still bound to a course.
  const kept = new Set(
    s.dialogue.filter((t) => t.subject && t.concept).map((t) => key(t.subject!, t.concept!)),
  );
  for (const t of s.dialogue) {
    if (t.links)
      t.links = t.links.filter((l) => {
        const id = key(l.subject, l.concept);
        return !remove.has(id) || kept.has(id);
      });
  }
  if (s.discussionFocus && remove.has(s.discussionFocus)) delete s.discussionFocus;
  s.postponed = s.postponed.filter((p) => !remove.has(p.id));
  s.purgeEpoch = (s.purgeEpoch ?? 0) + 1;
}

const validName = (v: unknown): v is string =>
  typeof v === "string" && /^[a-z0-9][a-z0-9-]{0,79}\.(py|md)$/.test(v);

const digest = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);

function timestamp(v: string, earliest: string) {
  return text(v, 24) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v && v >= earliest;
}

export function validDialogue(value: unknown): value is Turn[] {
  const ids = new Set<string>();
  const open = new Map<string, Turn>();
  return (
    Array.isArray(value) &&
    value.every((t: Turn, i) => {
      if (
        !t ||
        typeof t !== "object" ||
        Object.getPrototypeOf(t) !== Object.prototype ||
        !Object.keys(t).every((key) => keys.has(key)) ||
        !text(t.id, 64) ||
        !/^[a-f0-9-]{36}$/.test(t.id) ||
        ids.has(t.id) ||
        !validIdentity(t)
      )
        return false;
      ids.add(t.id);
      if (t.gap !== undefined) {
        if (!t.answer || !text(t.gap, 400) || t.resolves !== undefined) return false;
        open.set(t.id, t);
      }
      if (t.resolves !== undefined) {
        const prior = open.get(t.resolves);
        if (!t.answer || t.assisted || !prior || !sameConcept(prior, t) || prior.imported !== t.imported)
          return false;
        open.delete(t.resolves);
      }
      return (
        text(t.at, 24) &&
        Number.isFinite(Date.parse(t.at)) &&
        new Date(t.at).toISOString() === t.at &&
        (t.summary === undefined || (!!t.answer && text(t.summary, 600))) &&
        (t.reference === undefined || (!!t.answer && validReference(t.reference))) &&
        (t.answeredAt === undefined || (t.answer !== undefined && timestamp(t.answeredAt, t.at))) &&
        (t.feedbackAt === undefined ||
          (t.answer !== undefined && !!t.note && timestamp(t.feedbackAt, t.answeredAt ?? t.at))) &&
        text(t.topic, 160) &&
        text(t.question, 4000) &&
        (t.notebook === undefined || validName(t.notebook)) &&
        (t.starterHash === undefined || (!!t.notebook && digest(t.starterHash))) &&
        typeof t.assisted === "boolean" &&
        (t.imported === undefined || t.imported === true) &&
        (t.note === undefined ? !t.assisted : text(t.note, 8000)) &&
        (t.answer === undefined ? i === value.length - 1 : t.answer === "" || text(t.answer, 12000)) &&
        (t.confidence === undefined ||
          (!!t.answer && typeof t.confidence === "number" && t.confidence >= 0 && t.confidence <= 100))
      );
    })
  );
}

function questionTurn(s: State, c: Input, now: string): Turn {
  const topic = field(c, "topic", 160, true);
  const question = singleQuestion(field(c, "question", 4000, true));
  const notebook = c.notebook;
  if (notebook !== undefined && (!validName(notebook) || !digest(c.starterHash)))
    throw Error("Invalid notebook name.");
  return {
    id: randomUUID(),
    at: now,
    ...identity(s, c),
    topic,
    question,
    assisted: false,
    ...(typeof notebook === "string" && digest(c.starterHash)
      ? { notebook, starterHash: c.starterHash }
      : {}),
  };
}

function assist(s: State, turn: Turn, now: string) {
  if (turn.answer === undefined) turn.assisted = true;
  else turn.feedbackAt = now;
  // Tie help to the question's original unit, even if the learner changed focus.
  if (!isDiscussion(turn.skill)) disclose(s, turn.skill, "general", now, "dialogue help");
  // A paused or skipped exercise can be copied into a discussion. It stays
  // assisted on resumption. Never compare arbitrary text with held-out exams.
  const normalize = (q: string) => q.trim().replace(/\s+/g, " ").toLowerCase();
  const prompt = normalize(turn.question);
  for (const u of units) {
    for (const item of [...u.practice, u.transfer, ...reviews(u.id)]) {
      if (normalize(item.question) === prompt) disclose(s, u.id, item.family, now, "dialogue help");
    }
  }
}

export function dialogue(s: State, c: Input, now: string) {
  const turn = s.dialogue?.at(-1);
  // Reference material describes a concept. Revising it must never amend
  // an answer, close a gap, or consume the learner's current question.
  if (c.op === "formalize") {
    const target = s.dialogue?.find((t) => t.id === c.id);
    if (!target?.answer || target.imported) throw Error("Choose an answered local question.");
    if (
      !validReference(c.reference) ||
      Object.keys(c).some((k) => !["op", "revision", "id", "reference"].includes(k))
    )
      throw Error("Provide only a valid concept reference and its turn ID.");
    const key = conceptId(noteIdentity(target));
    if (s.dialogue!.findLast((t) => !t.imported && t.answer && conceptId(noteIdentity(t)) === key) !== target)
      throw Error("Choose the latest answered turn for this concept.");
    target.reference = c.reference;
    return;
  }
  const reference = c.reference;
  if (
    reference !== undefined &&
    ((c.op !== "advance" && c.op !== "reply") || turn?.imported || !validReference(reference))
  )
    throw Error("Attach a valid concept reference to a local response.");
  if (
    c.op !== "advance" &&
    c.op !== "ask" &&
    [c.subject, c.concept, c.links, c.unit].some((v) => v !== undefined)
  )
    throw Error("Attach a subject and concept to a new question.");
  if (
    c.op !== "advance" &&
    c.op !== "reply" &&
    (c.gap !== undefined || c.resolves !== undefined || c.feedback !== undefined || c.summary !== undefined)
  )
    throw Error("Record observations and feedback with a response.");
  if (c.op === "ask") {
    if (turn && turn.answer === undefined) throw Error("Answer or close the pending question first.");
    const next = questionTurn(s, c, now);
    (s.dialogue ??= []).push(next);
    return;
  }
  // After an answer, require its exact ID for feedback. Never rewrite the response
  // or retroactively classify independent work as prompted.
  if (
    !turn ||
    (turn.answer !== undefined && (c.op !== "assist" || c.id !== turn.id)) ||
    ((c.op === "advance" || c.id !== undefined) && c.id !== turn.id)
  )
    throw Error("No matching pending question. Refresh and try again.");
  if (c.op === "attach-file") {
    if (
      turn.imported ||
      c.id !== turn.id ||
      turn.notebook ||
      !validName(c.notebook) ||
      !digest(c.starterHash)
    )
      throw Error("Choose an open local question without an attached file.");
    turn.notebook = c.notebook;
    turn.starterHash = c.starterHash;
    return;
  }
  if (c.op === "close-question") {
    turn.answeredAt = now;
    turn.answer = "";
    return;
  }
  // Validate the follow-up before recording any part of the exchange.
  const next = c.op === "advance" ? questionTurn(s, c, now) : undefined;
  const feedback = field(c, "feedback", 8000, c.feedback !== undefined);
  const note = [turn.note, field(c, "note", 8000, c.op === "assist"), feedback].filter(Boolean).join("\n");
  if (note.length > 8000) throw Error("Notes can contain up to 8,000 characters per question.");
  if (c.op === "assist") {
    turn.note = note;
    return assist(s, turn, now);
  }
  const answer = field(c, "answer", 12000, true);
  const summary = field(c, "summary", 600, c.summary !== undefined);
  const confidence = field(c, "confidence", 16);
  const gap = field(c, "gap", 400, c.gap !== undefined);
  if (turn.imported && (gap || c.resolves !== undefined))
    throw Error("Only local discussion can track gaps.");
  if (c.resolves !== undefined) {
    if (turn.assisted || feedback) throw Error("Recheck without help before resolving an observation.");
    const prior = s.dialogue!.find((t) => t.id === c.resolves);
    if (
      gap ||
      !prior?.gap ||
      prior.imported ||
      !sameConcept(prior, turn) ||
      s.dialogue!.some((t) => t.resolves === prior.id)
    )
      throw Error("Resolve one open local gap in this unit or record a new gap.");
  }
  if (confidence) {
    const n = Number(confidence);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw Error("Enter confidence from 0 to 100.");
    turn.confidence = n;
  }
  if (note) turn.note = note;
  if (gap) turn.gap = gap;
  if (summary) turn.summary = summary;
  if (reference !== undefined) turn.reference = reference;
  if (typeof c.resolves === "string") turn.resolves = c.resolves;
  turn.answeredAt = now;
  turn.answer = turn.notebook?.endsWith(".md") && typeof c.answer === "string" ? c.answer : answer;
  if (feedback) assist(s, turn, now);
  if (next) s.dialogue!.push(next);
  s.feedback = "Response saved for discussion. No grade assigned.";
}
