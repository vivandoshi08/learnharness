import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PluginStorage } from "learnharness-plugin-api";
import { act, checkpoint, fresh, present, record, type Input } from "../src/engine.ts";
import { units } from "../src/curricula.ts";
import { transact } from "../src/storage.ts";
import { restore } from "../src/portable.ts";

const now = "2026-01-01T00:00:00.000Z";
const later = "2026-01-03T00:00:00.000Z";
const ask = { op: "ask", topic: "Linear models", question: "How could you predict a house price?" };
const reply = { op: "reply", answer: "Model floor area separately.", confidence: "0" };
const hint = { op: "assist", note: "Compare two houses with the same number of rooms." };

test("A question survives a host restart, accepts one reply, and can be erased with its unit", async (t) => {
  // Load the host storage implementation only in the test process, never in the plugin.
  const modulePath = "../../../src/store/plugin-storage.ts";
  const { createPluginStorage } = await import(modulePath);
  const directory = mkdtempSync(join(tmpdir(), "lh-dialogue-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const reopen = (): PluginStorage =>
    createPluginStorage({
      resolveRoot: () => directory,
      signal: new AbortController().signal,
      requireActive: () => {},
    });
  const change = (input: Input, revision: number) =>
    transact(reopen(), (s) => act(s, input, now), true, revision);
  const read = () => transact(reopen(), (s) => present(s, now).view!, false);
  await change(ask, 0);
  const first = (await read()).dialogue![0]!;
  assert.equal(first.question, ask.question);
  assert.equal(first.answer, undefined);
  await assert.rejects(change(ask, 1), /pending/);
  await assert.rejects(change({ ...reply, id: "wrong" }, 1), /matching/);
  await change({ ...reply, id: first.id }, 1);
  await assert.rejects(change(reply, 1), /changed/);
  await assert.rejects(change(reply, 2), /pending/);
  const view = await read();
  assert.deepEqual(view.dialogue, [{ ...first, answeredAt: now, confidence: 0, answer: reply.answer }]);
  assert.equal(view.evidence.length, 0);
  assert.equal(view.map[0]!.level, null);
  await change({ op: "focus", id: "probability" }, 2);
  await change({ ...ask, question: "How likely?" }, 3);
  await change({ op: "erase-unit", id: "loss", confirm: "ERASE" }, 4);
  assert.deepEqual(
    (await read()).dialogue?.map((x) => x.skill),
    ["probability"],
  );
  const raw = () => readFileSync(join(directory, "journal.jsonl"), "utf8");
  assert.ok(!raw().includes(reply.answer));
  await change({ op: "purge", confirm: "ERASE" }, 5);
  assert.equal((await read()).dialogue, undefined);
  assert.ok(!raw().includes("How likely?"));
});

test("Help follows its original unit, resets delayed recall and marks nearby code as assisted", () => {
  const s = fresh();
  record(s, now, "loss", units[0]!.practice[0]!, "practice", "pass");
  act(s, ask, now);
  act(s, { op: "focus", id: "attention" }, later);
  act(s, hint, later);
  act(s, { ...reply, note: "Check for scale effects." }, later);
  assert.deepEqual(s.disclosures, [{ skill: "loss", family: "general", at: later, kind: "dialogue help" }]);
  assert.equal(s.dialogue![0]!.assisted, true);
  assert.equal(s.dialogue![0]!.note, hint.note + "\nCheck for scale effects.");
  assert.equal(s.evidence.length, 1);
  const e = record(s, later, "loss", units[0]!.practice[1]!, "practice", "pass");
  assert.equal(e.delayed, false);
  act(s, { op: "focus", id: "loss" }, later);
  act(s, { op: "commit", code: "first", plan: "Check one example" }, later);
  act(s, { op: "commit", code: "second", plan: "New revision" }, "2026-01-04T01:00:00.000Z");
  assert.deepEqual(
    s.projects[0]!.history.map((r) => r.help),
    [true, false],
  );
});

test("Moving a paused practice question into chat for help cannot produce independent credit", () => {
  const s = fresh();
  act(s, { op: "practice" }, now);
  const item = s.task!.items[0]!;
  act(s, { op: "pause" }, now);
  act(s, { ...ask, question: item.question }, now);
  act(s, hint, now);
  act(s, { op: "close-question" }, now);
  act(s, { op: "resume", id: s.saved[0]!.id }, later);
  act(s, { op: "answer", answer: item.answer }, later);
  assert.equal(s.evidence[0]!.uncued, false);
  assert.notEqual(s.evidence[0]!.helpUsed, 0);
});

test("Discussion stays private and locked during placement, practice, assessment and teach-back", () => {
  for (const op of ["learn", "practice", "exam", "teach-start"]) {
    const s = fresh();
    act(s, ask, now);
    if (op === "teach-start") {
      for (const at of [now, later]) {
        act(s, { op: "exam" }, at);
        for (const [i, item] of s.task!.items.entries())
          act(s, { op: i ? "submit" : "next", answer: item.answer }, at);
        act(s, { op: "grade" }, at);
      }
    }
    act(s, { op, dimension: "derive" }, later);
    const snap = present(s, later);
    assert.equal(snap.view, undefined);
    assert.ok(!JSON.stringify(snap).includes(ask.question));
    for (const c of [ask, reply, hint, { op: "close-question" }]) assert.throws(() => act(s, c, later));
    assert.equal(s.dialogue![0]!.answer, undefined);
    assert.equal(s.dialogue![0]!.assisted, false);
  }
});

test("Portable conversation remains ungraded, preserves local pending work and never duplicates IDs", () => {
  const s = fresh();
  for (const c of [ask, hint, reply, ask, { op: "close-question" }, ask]) act(s, c, now);
  const raw = JSON.stringify(checkpoint(s, now));
  const clean = fresh();
  assert.equal(restore(clean, raw, false, now).dialogue, 3);
  assert.equal(Object.hasOwn(clean, "dialogue"), false);
  act(clean, { op: "import", data: raw }, now);
  assert.equal(clean.dialogue?.length, 3);
  assert.deepEqual(clean.disclosures, s.disclosures);
  assert.ok(clean.dialogue?.every((t) => t.imported));
  assert.equal(clean.dialogue?.[1]?.answer, "");
  assert.equal(clean.dialogue?.[2]?.answer, undefined);
  act(clean, reply, now);
  assert.equal(restore(clean, raw, true, now).conflicts, 3);
  assert.equal(clean.dialogue?.length, 3);
  assert.equal(clean.evidence.length, 0);
  const local = fresh();
  act(local, { ...ask, question: "Keep this one" }, now);
  assert.equal(restore(local, raw, true, now).conflicts, 1);
  assert.equal(local.dialogue?.at(-1)?.question, "Keep this one");
  assert.equal(local.dialogue?.length, 3);
});

test("Malformed or oversized requests and imports cannot replace an answer", () => {
  const s = fresh();
  assert.throws(() => act(s, { ...ask, question: " " }, now));
  assert.throws(() => act(s, { ...ask, question: "Which one? Why?" }, now));
  act(s, ask, now);
  for (const input of [
    { ...hint, note: "" },
    { ...reply, confidence: "NaN" },
    { ...reply, confidence: "101" },
    { ...reply, confidence: "-1" },
    { ...reply, answer: " " },
    { ...reply, answer: "x".repeat(12001) },
  ])
    assert.throws(() => act(s, input, now));
  assert.equal(s.dialogue![0]!.answer, undefined);
  const original = s.dialogue![0]!;
  for (const dialogue of [
    null,
    [original, original],
    [{ ...original, skill: "unknown" }],
    [{ ...original, at: later }],
    [{ ...original, verdict: "pass" }],
    [{ ...original, confidence: 200 }],
    [{ ...original, answer: [] }],
  ]) {
    const local = fresh();
    const before = structuredClone(local);
    assert.throws(() => restore(local, JSON.stringify({ ...checkpoint(s, now), dialogue }), true, now));
    assert.deepEqual(local, before);
  }
});

test("Worked feedback after a reply resets recall without rewriting an unaided attempt", () => {
  const s = fresh();
  act(s, ask, now);
  act(s, reply, now);
  const turn = s.dialogue![0]!;
  assert.throws(() => act(s, hint, later), /matching/);
  act(s, { ...hint, id: turn.id }, later);
  assert.equal(turn.assisted, false);
  assert.equal(turn.answer, reply.answer);
  assert.equal(turn.answeredAt, now);
  assert.equal(turn.feedbackAt, later);
  assert.equal(s.disclosures?.at(-1)?.at, later);
  assert.throws(() => act(s, reply, later), /pending/);
  const next = record(s, later, "loss", units[0]!.practice[0]!, "practice", "pass");
  assert.equal(next.delayed, false);
  assert.throws(() => restore(fresh(), JSON.stringify(checkpoint(s, later)), false, now));
});
