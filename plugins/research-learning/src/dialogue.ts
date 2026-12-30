import { randomUUID } from "node:crypto";
import { units } from "./curricula.ts";
import { disclose, field, type Input, type State } from "./engine.ts";
import { question as singleQuestion } from "./policy.ts";
import { reviews } from "./review.ts";

// Conversation is a notebook, never a source of verified grades. An unanswered
// final prompt is resumable. An empty answer means it was explicitly skipped.
export type Turn = {
  id: string;
  at: string;
  skill: string;
  topic: string;
  question: string;
  assisted: boolean;
  answer?: string;
  answeredAt?: string;
  feedbackAt?: string;
  confidence?: number;
  note?: string;
  imported?: true;
};

const keys = new Set([
  "id",
  "at",
  "skill",
  "topic",
  "question",
  "assisted",
  "answer",
  "answeredAt",
  "feedbackAt",
  "confidence",
  "note",
  "imported",
]);
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max && !!v.trim();

function timestamp(v: string, earliest: string) {
  return text(v, 24) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v && v >= earliest;
}

export function validDialogue(value: unknown): value is Turn[] {
  const ids = new Set<string>();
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
        ids.has(t.id)
      )
        return false;
      ids.add(t.id);
      return (
        text(t.at, 24) &&
        Number.isFinite(Date.parse(t.at)) &&
        new Date(t.at).toISOString() === t.at &&
        units.some((u) => u.id === t.skill) &&
        (t.answeredAt === undefined || (t.answer !== undefined && timestamp(t.answeredAt, t.at))) &&
        (t.feedbackAt === undefined ||
          (t.answer !== undefined && !!t.note && timestamp(t.feedbackAt, t.answeredAt ?? t.at))) &&
        text(t.topic, 160) &&
        text(t.question, 4000) &&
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

export function dialogue(s: State, c: Input, now: string) {
  const turn = s.dialogue?.at(-1);
  if (c.op === "ask") {
    if (turn && turn.answer === undefined) throw Error("Answer or close the pending question first.");
    const topic = field(c, "topic", 160, true);
    const question = singleQuestion(field(c, "question", 4000, true));
    (s.dialogue ??= []).push({ id: randomUUID(), at: now, skill: s.focus, topic, question, assisted: false });
    return;
  }
  // After an answer, require its exact ID for feedback. Never rewrite the response
  // or retroactively classify independent work as prompted.
  if (
    !turn ||
    (turn.answer !== undefined && (c.op !== "assist" || c.id !== turn.id)) ||
    (c.id !== undefined && c.id !== turn.id)
  )
    throw Error("No matching pending question. Refresh and try again.");
  if (c.op === "close-question") {
    turn.answeredAt = now;
    turn.answer = "";
    return;
  }
  const note = [turn.note, field(c, "note", 8000, c.op === "assist")].filter(Boolean).join("\n");
  if (note.length > 8000) throw Error("Notes can contain up to 8,000 characters per question.");
  if (c.op === "assist") {
    if (turn.answer === undefined) turn.assisted = true;
    else turn.feedbackAt = now;
    turn.note = note;
    // Tie help to the question's original unit, even if the learner changed focus.
    disclose(s, turn.skill, "general", now, "dialogue help");
    // A paused or skipped exercise can be copied into a discussion. It stays
    // assisted on resumption. Never compare arbitrary text with held-out exams.
    const normalize = (q: string) => q.trim().replace(/\s+/g, " ").toLowerCase();
    const prompt = normalize(turn.question);
    for (const u of units) {
      for (const item of [...u.practice, u.transfer, ...reviews(u.id)]) {
        if (normalize(item.question) === prompt) disclose(s, u.id, item.family, now, "dialogue help");
      }
    }
    return;
  }
  const answer = field(c, "answer", 12000, true);
  const confidence = field(c, "confidence", 16);
  if (confidence) {
    const n = Number(confidence);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw Error("Enter confidence from 0 to 100.");
    turn.confidence = n;
  }
  if (note) turn.note = note;
  turn.answeredAt = now;
  turn.answer = answer;
  s.feedback = "Response saved for discussion. No grade assigned.";
}
