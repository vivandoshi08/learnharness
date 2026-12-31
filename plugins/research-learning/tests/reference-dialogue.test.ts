import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validDialogue } from "../src/dialogue.ts";
import { act, checkpoint, fresh, present, type Input } from "../src/engine.ts";
import { restore } from "../src/portable.ts";
import type { Reference } from "../src/reference.ts";
import { transact } from "../src/storage.ts";

const at = "2026-01-01T00:00:00.000Z";
const later = "2026-01-02T00:00:00.000Z";
const ask = {
  op: "ask",
  subject: "Music theory",
  concept: "Intervals",
  topic: "Comparing intervals",
  question: "How many semitones span an octave?",
};
const reference: Reference = {
  definition: "An interval measures the distance between two pitches.",
  intuition: "Count steps between the pitches, excluding the starting pitch.",
  sections: [
    { title: "A semitone", text: "Adjacent keys on a piano are one semitone apart.", diagram: "C → C♯" },
    {
      title: "An octave",
      text: "Twelve equal semitones double the frequency.",
      code: "ratio = 2 ** (12 / 12)",
    },
  ],
  recall: ["How many semitones make an octave?"],
};
const reply = { op: "reply", answer: "Twelve.", reference };

test("References follow the answered concept across subjects and never grade an answer", () => {
  const s = fresh();
  act(s, ask, at);
  const first = s.dialogue![0]!;
  act(
    s,
    {
      ...reply,
      op: "advance",
      id: first.id,
      topic: "Frequency",
      subject: "Physics",
      concept: "Frequency",
      question: "How would you measure frequency?",
    },
    at,
  );
  const second = s.dialogue![1]!;
  assert.deepEqual(first.reference, reference);
  assert.equal(second.reference, undefined);
  assert.equal(second.subject, "Physics");
  const revision = { ...reference, intuition: "Measure the distance from the lower pitch." };
  const before = structuredClone(s);
  act(s, { op: "formalize", id: first.id, reference: revision, revision: 2 }, later);
  before.dialogue![0]!.reference = revision;
  assert.deepEqual(s, before);
  assert.equal(s.evidence.length, 0);
  assert.ok(validDialogue(s.dialogue));
});

test("A revised reference survives restart, rejects stale writes and leaves with its subject", async (t) => {
  const modulePath = "../../../src/store/plugin-storage.ts";
  const { createPluginStorage } = await import(modulePath);
  const directory = mkdtempSync(join(tmpdir(), "lh-reference-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const reopen = () =>
    createPluginStorage({
      resolveRoot: () => directory,
      signal: new AbortController().signal,
      requireActive: () => {},
    });
  const write = (input: Input, revision: number) =>
    transact(reopen(), (s) => act(s, input, at), true, revision);
  const read = () => transact(reopen(), (s) => s.dialogue?.[0], false);
  await write(ask, 0);
  await write(reply, 1);
  const stored = (await read())!;
  assert.deepEqual(stored.reference, reference);
  const revised = { ...reference, definition: "An interval compares two pitches." };
  const command = { op: "formalize", id: stored.id, reference: revised };
  await write(command, 2);
  await assert.rejects(write({ ...command, reference }, 2), /changed/);
  assert.deepEqual(await read(), { ...stored, reference: revised });
  await write({ op: "erase-subject", subject: ask.subject, confirm: "ERASE" }, 3);
  assert.equal(await read(), undefined);
  const raw = readFileSync(join(directory, "journal.jsonl"), "utf8");
  assert.ok(!raw.includes(reference.definition) && !raw.includes(revised.definition));
});

test("Only completed local answers can receive reference material", () => {
  const s = fresh();
  assert.throws(() => act(s, { ...ask, reference }, at), /reference/);
  act(s, ask, at);
  const turn = s.dialogue![0]!;
  const formalize = { op: "formalize", id: turn.id, reference };
  assert.throws(() => act(s, formalize, at), /answered local/);
  assert.throws(() => act(s, { op: "close-question", reference }, at), /reference/);
  assert.equal(validDialogue([{ ...turn, reference }]), false);
  act(s, { op: "close-question" }, at);
  assert.throws(() => act(s, formalize, at), /answered local/);
  assert.equal(validDialogue([{ ...turn, reference }]), false);
  act(s, ask, at);
  act(s, reply, later);
  const stored = s.dialogue![1]!;
  assert.deepEqual(stored.reference, reference);
  assert.throws(() => act(s, { ...formalize, id: stored.id, answer: "Replacement" }, later), /reference/);
  assert.equal(stored.answer, reply.answer);
  const imported = fresh();
  restore(imported, JSON.stringify(checkpoint(s, later)), true, later);
  assert.deepEqual(imported.dialogue![1]!.reference, reference);
  assert.throws(() => act(imported, { ...formalize, id: stored.id }, later), /answered local/);
  assert.equal(imported.evidence.length, 0);
});

test("Invalid references fail before saving either half of a turn or restoring any data", () => {
  const s = fresh();
  act(s, ask, at);
  const turn = s.dialogue![0]!;
  for (const bad of [
    null,
    { ...reference, recall: [false] },
    { ...reference, sections: [{ title: "Empty" }] },
    { ...reference, verdict: "pass" },
    { ...reference, definition: "x".repeat(100_000) },
  ]) {
    assert.throws(
      () => act(s, { ...ask, ...reply, id: turn.id, op: "advance", reference: bad }, later),
      /reference/,
    );
    assert.equal(s.dialogue!.length, 1);
    assert.equal(turn.answer, undefined);
    const raw = JSON.stringify({
      ...checkpoint(s, later),
      dialogue: [{ ...turn, answer: reply.answer, reference: bad }],
    });
    const local = fresh(),
      before = structuredClone(local);
    assert.throws(() => restore(local, raw, true, later));
    assert.deepEqual(local, before);
  }
});

test("Independent checks withhold references and block edits until the check ends", () => {
  for (const op of ["learn", "practice", "exam"]) {
    const s = fresh();
    act(s, { op: "ask", unit: "loss", topic: "Intervals", question: ask.question }, at);
    act(s, reply, at);
    const saved = s.dialogue![0]!;
    act(s, { op }, later);
    const snap = present(s, later);
    assert.equal(snap.view, undefined);
    assert.ok(!JSON.stringify(snap).includes(reference.definition));
    assert.throws(() =>
      act(s, { op: "formalize", id: saved.id, reference: { ...reference, definition: "Other" } }, later),
    );
    assert.deepEqual(saved.reference, reference);
  }
});
