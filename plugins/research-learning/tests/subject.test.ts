import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { act, checkpoint, fresh, present, type Input, type State } from "../src/engine.ts";
import { transact } from "../src/storage.ts";

const hour = (h = 0) => new Date(Date.UTC(2026, 0, 1, h)).toISOString();
const companion = (s: State, h = 0) => present(s, hour(h)).view!.companion;
const topic = { subject: "Economics", concept: "Price elasticity" };
const link = { subject: "Mathematics", concept: "Derivative" };
const ask = { op: "ask", topic: "Diagnostic 1 of 5", question: "What if the price doubles?" };
const reply = { op: "reply", answer: "It depends on demand." };
const advance = { ...ask, ...reply, op: "advance", question: "How could you test it?" };
const summary = "Compare proportional changes.";
const erase = { op: "erase-subject", subject: "ECONOMICS", confirm: "ERASE" };

test("A discussion stays ungraded from first question through feedback and delayed recall", () => {
  const s = fresh();
  const baseline = present(s, hour()).view!.map;
  act(s, { ...ask, ...topic, links: [link] }, hour());
  const t = s.dialogue![0]!;
  const c = companion(s);
  assert.match(t.skill, /^discussion:/);
  assert.deepEqual(t.links, [link]);
  assert.equal(c.active.id, t.skill);
  assert.equal(c.active.title, "Economics · Price elasticity");
  assert.equal(c.active.subject, topic.subject);
  assert.equal(c.active.concept, topic.concept);
  assert.equal(c.next?.op, "continue");
  act(s, { ...advance, id: t.id, summary }, hour());
  assert.equal(t.summary, summary);
  const followUp = s.dialogue![1]!;
  assert.equal(followUp.skill, t.skill);
  assert.equal(followUp.subject, topic.subject);
  assert.equal(followUp.concept, topic.concept);
  assert.equal(followUp.summary, undefined);
  act(s, { op: "assist", note: "Consider a close substitute." }, hour(2));
  act(s, reply, hour(3));
  act(s, { op: "assist", id: followUp.id, note: "Think about substitutes." }, hour(12));
  assert.equal(s.disclosures, undefined);
  assert.equal(companion(s, 35).active.recallAt, hour(36));
  assert.deepEqual(companion(s, 35).recallDue, []);
  const due = companion(s, 36);
  assert.deepEqual(due.recallDue, [t.skill]);
  assert.equal(due.next?.op, "probe");
  assert.equal(due.next?.turn, followUp.id);
  assert.match(due.next!.reason, /Recall/);
  assert.equal(due.active.checks, 0);
  assert.equal(due.active.prompted, 1);
  assert.equal(s.focus, "loss");
  assert.deepEqual(s.evidence, []);
  assert.deepEqual(present(s, hour(36)).view!.map, baseline);
  for (const op of ["focus", "exam", "review", "practice"])
    assert.throws(() => act(s, { op, id: t.skill }, hour(36)), /course unit/);
  s.paused = true;
  assert.deepEqual(companion(s, 37).recallDue, []);
  s.paused = false;
  act(s, { op: "postpone", id: t.skill }, hour(38));
  assert.equal(companion(s, 38).next, null);
  assert.deepEqual(companion(s, 38).recallDue, []);
  assert.equal(companion(s, 62).next?.op, "probe");
  act(s, { op: "focus", id: "attention" }, hour(63));
  assert.equal(companion(s, 63).active.id, "attention");
  assert.notEqual(companion(s, 63).next?.id, t.skill);
});

test("Unicode and casing normalize, while homonyms cannot clear another subject's gap", () => {
  const s = fresh();
  act(s, { ...ask, ...topic }, hour());
  const first = s.dialogue![0]!;
  act(s, { ...advance, id: first.id, gap: "Check units", ...topic, subject: "History" }, hour());
  const other = s.dialogue![1]!;
  assert.notEqual(first.skill, other.skill);
  assert.throws(() => act(s, { ...reply, resolves: first.id }, hour()), /open local gap/);
  act(s, { ...advance, id: other.id, subject: "ＥCONOMICS", concept: "  Price  ELASTICITY " }, hour());
  assert.equal(s.dialogue![2]!.skill, first.skill);
  act(s, { op: "close-question" }, hour());
  assert.equal(companion(s).next?.turn, first.id);
  act(s, { ...ask, ...topic }, hour(2));
  act(s, { ...reply, resolves: first.id }, hour(2));
  assert.deepEqual(companion(s, 2).gaps, []);
  assert.equal(companion(s, 2).active.replies, 2);
});

test("An explicit unit switches to the authored course without crossing concept boundaries", () => {
  const s = fresh();
  act(s, { ...ask, ...topic }, hour());
  const course = { unit: "attention", subject: "Machine Learning", concept: "Keys" };
  act(s, { ...advance, id: s.dialogue![0]!.id, ...course }, hour());
  const first = s.dialogue![1]!;
  assert.equal(s.focus, "attention");
  assert.equal(first.skill, "attention");
  assert.equal(companion(s).active.id, "attention");
  act(s, { ...advance, ...course, concept: "Values", id: first.id, gap: "Check dimensions" }, hour());
  assert.throws(() => act(s, { ...reply, resolves: first.id }, hour()), /open local gap/);
  act(s, { ...reply, feedback: "Use dimensions." }, hour());
  assert.equal(s.disclosures?.[0]?.skill, "attention");
  assert.deepEqual(s.evidence, []);
  assert.throws(() => act(s, { ...erase, subject: "Machine Learning" }, hour()));
  act(s, erase, hour());
  assert.equal(s.dialogue!.length, 2);
  assert.equal(s.disclosures?.[0]?.skill, "attention");
});

test("Copied exercises retain help even when disguised as another subject", () => {
  const s = fresh();
  act(s, { op: "practice" }, hour());
  const item = s.task!.items[0]!;
  act(s, { op: "pause" }, hour());
  act(s, { ...ask, ...topic, question: item.question }, hour());
  act(s, { ...reply, feedback: "Check signs." }, hour());
  assert.ok(s.disclosures?.some((d) => d.skill === "loss" && d.family === item.family));
  act(s, { op: "resume", id: s.saved[0]!.id }, hour(48));
  act(s, { op: "answer", answer: item.answer }, hour(48));
  assert.equal(s.evidence[0]?.uncued, false);
});

test("An active check hides and locks all discussion metadata, including erasure", () => {
  const s = fresh();
  act(s, { ...ask, ...topic }, hour());
  act(s, { op: "exam" }, hour());
  const snap = present(s, hour());
  assert.equal(snap.view, undefined);
  assert.ok(!JSON.stringify(snap).includes(topic.concept));
  for (const input of [erase, { ...reply, summary }, { ...ask, ...topic }]) {
    assert.throws(() => act(s, input, hour()), /Submit or leave/);
  }
  assert.equal(s.dialogue![0]?.answer, undefined);
});

test("Invalid tags and links fail before consuming an answer or recording help", () => {
  const s = fresh();
  act(s, { ...ask, ...topic }, hour());
  const id = s.dialogue![0]!.id;
  const before = structuredClone(s);
  for (const bad of [
    { subject: "Missing concept" },
    { concept: "Missing subject" },
    { ...topic, subject: "A\nB" },
    { ...topic, subject: "A".repeat(81) },
    { ...topic, concept: "A".repeat(121) },
    { ...topic, unit: "loss" },
    { unit: "other" },
    { links: [null] },
    { links: [{ ...link, data: "stray" }] },
    { links: [{ ...link, subject: " " }] },
    { links: Array(9).fill(link) },
    { summary: "x".repeat(601) },
  ]) {
    assert.throws(() => act(s, { ...advance, id, feedback: "Correction", ...bad }, hour()));
    assert.deepEqual(s, before);
  }
  assert.throws(() => act(s, { ...reply, ...topic }, hour()));
  assert.throws(() => act(s, { op: "assist", note: "Hint", summary }, hour()));
});

test("Portable notes remain ungraded and imported data cannot forge discussion identity", () => {
  const source = fresh();
  act(source, { ...ask, ...topic, links: [link] }, hour());
  act(source, { ...reply, gap: "Check units", summary, feedback: "Correction" }, hour());
  const data = checkpoint(source, hour());
  const local = fresh();
  act(local, { op: "import", data: JSON.stringify(data) }, hour());
  assert.equal(local.dialogue![0]!.imported, true);
  assert.equal(local.dialogue![0]!.summary, summary);
  assert.equal(local.discussionFocus, undefined);
  assert.deepEqual(companion(local, 48).gaps, []);
  assert.deepEqual(companion(local, 48).recallDue, []);
  assert.deepEqual(local.evidence, []);
  const t = source.dialogue![0]!;
  for (const patch of [
    { subject: "Other" },
    { concept: "Other" },
    { skill: "loss" },
    { links: [{ ...link, unknown: true }] },
    { summary: null },
  ]) {
    const raw = JSON.stringify({ ...data, dialogue: [{ ...t, ...patch }] });
    assert.throws(() => act(fresh(), { op: "import", data: raw }, hour()), /Invalid checkpoint/);
  }
});

test("Reopening the journal preserves discussion focus and erasure removes only custom content", async (t) => {
  const modulePath = "../../../src/store/plugin-storage.ts";
  const { createPluginStorage } = await import(modulePath);
  const directory = mkdtempSync(join(tmpdir(), "lh-subject-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const reopen = () =>
    createPluginStorage({
      resolveRoot: () => directory,
      signal: new AbortController().signal,
      requireActive: () => {},
    });
  const change = (input: Input, revision: number) =>
    transact(reopen(), (s) => act(s, input, hour()), true, revision);
  const read = () => transact(reopen(), (s) => present(s, hour()).view!, false);
  await change({ ...ask, ...link, links: [topic] }, 0);
  await change(reply, 1);
  await change({ ...ask, ...topic }, 2);
  const id = (await read()).dialogue!.at(-1)!.skill;
  await change({ ...reply, summary }, 3);
  assert.equal((await read()).companion.active.id, id);
  await change({ op: "postpone", id }, 4);
  await assert.rejects(change({ ...erase, confirm: "" }, 5), /Confirm/);
  await change(erase, 5);
  const v = await read();
  assert.equal(v.discussionFocus, undefined);
  assert.equal(v.postponed.length, 0);
  assert.equal(v.dialogue!.length, 1);
  assert.equal(v.dialogue![0]!.subject, link.subject);
  assert.deepEqual(v.dialogue![0]!.links, []);
  const raw = readFileSync(join(directory, "journal.jsonl"), "utf8");
  assert.ok(!raw.includes(topic.subject));
  assert.ok(!raw.includes(summary));
});

test("An overdue topic in another subject stays in the queue without redirecting the active session", () => {
  const s = fresh();
  act(s, { ...ask, ...topic }, hour());
  const old = s.dialogue![0]!;
  act(s, { ...advance, id: old.id, ...link }, hour());
  act(s, reply, hour(25));
  const c = companion(s, 25);
  assert.deepEqual(c.recallDue, [old.skill]);
  assert.equal(c.next?.id, s.dialogue![1]!.skill);
  assert.equal(c.active.subject, link.subject);
  act(s, { op: "purge", confirm: "ERASE" }, hour(26));
  assert.equal(s.discussionFocus, undefined);
  assert.equal(companion(s, 26).active.id, "loss");
});

test("A skipped hint still pushes back an ungraded discussion recall", () => {
  const s = fresh();
  act(s, { ...ask, ...topic }, hour());
  act(s, reply, hour());
  act(s, { ...ask, ...topic }, hour(23));
  act(s, { op: "assist", note: "Compare substitute products." }, hour(24));
  act(s, { op: "close-question" }, hour(24));
  assert.deepEqual(companion(s, 47).recallDue, []);
  assert.equal(companion(s, 47).active.recallAt, hour(48));
  assert.equal(companion(s, 48).next?.turn, s.dialogue![0]!.id);
});
