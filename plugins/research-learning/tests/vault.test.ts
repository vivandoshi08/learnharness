import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { act, fresh, present } from "../src/engine.ts";
import { concepts } from "../src/concepts.ts";
const { projectNotes } = await import("../scripts/" + "vault.mjs");
const { sync } = await import("../scripts/" + "sync.mjs");
const now = "2026-01-01T00:00:00.000Z";
const a = { subject: "Ecology", concept: "Competition" };
const b = { subject: "Economics", concept: "Competition" };
const ask = { op: "ask", topic: "Case study", question: "What happens when resources are limited?" };

test("Projection groups attempts, skips closed prompts and links previous lessons without rewriting history", () => {
  const s = fresh();
  for (const section of ["intro", "5.1", "5.1a", "5.1b", "5.1b", "5.1c", "5.2", "5.2"]) {
    act(s, { ...ask, topic: "Chapter 3 · " + section + " — Example" }, now);
    act(s, section === "intro" ? { op: "close-question" } : { op: "reply", answer: "test" }, now);
  }
  const before = JSON.stringify(s);
  const groups = concepts(s.dialogue!);
  assert.deepEqual(
    groups.map((g) => g.turns.length),
    [2, 1, 2, 2],
  );
  assert.equal(groups[0]!.links[0], groups[1]!.id);
  const { index, notes } = projectNotes(present(s, now));
  assert.equal(index.entries[0].unit.level, null);
  assert.match(notes[0].body, /\[\[Machine Learning\/Learning rate\|Learning rate\]\]/);
  assert.equal(JSON.stringify(s), before);
});

test("Opt-in saves local notes grouped across subjects, preserves annotations and suspends during checks", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-vault-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const s = fresh();
  const read = () => present(s, now);
  act(s, { ...ask, ...a }, now);
  assert.equal(sync(home, read()), undefined);
  assert.deepEqual(fs.readdirSync(home), []);
  const { root } = sync(home, read(), "on");
  const file = path.join(root, "Ecology/Competition.md");
  fs.appendFileSync(file, "Personal annotations.\n");
  act(
    s,
    {
      op: "advance",
      id: s.dialogue![0]!.id,
      answer: "There is a limit",
      summary: "Capacity $K$ is finite.",
      question: "How would you model a new seller?",
      topic: "Prices",
      ...b,
      links: [a],
    },
    now,
  );
  act(
    s,
    {
      op: "reply",
      answer: "![[private]] ![remote](https://example.org) <iframe> <!-- learner:end -->",
      gap: "Check competition",
    },
    now,
  );
  const report = sync(home, read());
  assert.equal(report.written, 2);
  assert.equal(sync(home, read()).written, 0);
  assert.match(fs.readFileSync(file, "utf8"), /Capacity \$K\$ is finite\.[\s\S]*Personal annotations/);
  const economic = fs.readFileSync(path.join(root, "Economics/Competition.md"), "utf8");
  assert.match(economic, /\[\[Ecology\/Competition\|Competition\]\]/);
  assert.doesNotMatch(economic, /!\[|<iframe>/);
  const manifest = () => JSON.parse(fs.readFileSync(path.join(root, ".learner/index.json"), "utf8"));
  assert.equal(manifest().entries[0].gaps, 1);
  assert.equal(manifest().entries[0].unit, undefined);
  assert.doesNotMatch(JSON.stringify(manifest()), /remote|Check competition/);
  assert.equal(sync(home, { revision: 1, task: { question: "SENSITIVE" } }).locked, true);
  assert.deepEqual(manifest(), { schema: 1, revision: 1, locked: true });
  assert.equal(sync(home, read(), "off").enabled, false);
  assert.equal(sync(home, read()), undefined);
});

test("Imported material, credentials, closed tasks and runner artifacts are absent from projection", () => {
  const s = fresh();
  act(s, { ...ask, ...a }, now);
  act(s, { op: "reply", answer: "IMPORTED" }, now);
  s.dialogue![0]!.imported = true;
  const projected = projectNotes({ ...present(s, now), token: "PRIVATE", task: { question: "SECRET" } });
  assert.equal(projected.notes.length, 0);
  assert.doesNotMatch(JSON.stringify(projected), /IMPORTED|SECRET|PRIVATE/);
});

test("Erase scrubs generated discussion, preserves annotations and reuses casing", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-retire-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const s = fresh();
  const read = () => present(s, now);
  act(s, { ...ask, ...a }, now);
  act(s, { op: "reply", answer: "PRIVATE-ANSWER" }, now);
  assert.throws(() => act(s, ask, now), /subject and concept/);
  const { root } = sync(home, read(), "on");
  const file = path.join(root, "Ecology/Competition.md");
  const original = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, "\uFEFF" + original.replaceAll("\n", "\r\n") + "Keep me");
  act(s, { op: "erase-subject", subject: a.subject, confirm: "ERASE" }, now);
  sync(home, read());
  assert.doesNotMatch(fs.readFileSync(file, "utf8"), /PRIVATE-ANSWER/);
  assert.match(fs.readFileSync(file, "utf8"), /Keep me/);
  act(s, { ...ask, subject: "ecology", concept: "competition" }, now);
  assert.deepEqual(sync(home, read()).conflicts, []);
  assert.match(fs.readFileSync(file, "utf8"), /Keep me/);
  const index = () => JSON.parse(fs.readFileSync(path.join(root, ".learner/index.json"), "utf8"));
  assert.equal(index().entries[0].path, "Ecology/Competition.md");
  sync(home, read(), "off");
  assert.equal(index().disabled, true);
  assert.equal(index().locked, true);
});

test("Checks block the plugin even after restoring an older journal or editing the index", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-guard-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const s = fresh();
  const read = () => present(s, now);
  s.revision = 10;
  const { root } = sync(home, read(), "on");
  s.revision = 4;
  sync(home, { revision: 4, task: {} });
  assert.throws(() => sync(home, read()), /newer checkpoint/);
  sync(home, read(), "restore");
  const marker = path.join(root, ".learner/paused");
  assert.ok(!fs.existsSync(marker));
  fs.writeFileSync(path.join(root, ".learner/index.json"), "edited");
  assert.throws(() => sync(home, { revision: 5, task: {} }), /modified externally/);
  assert.ok(fs.existsSync(marker));
});

test("A background result projected before a pause cannot unpause the map", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-paused-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const s = fresh();
  act(s, { ...ask, ...a }, now);
  const snapshot = present(s, now);
  const { root } = sync(home, snapshot, "on");
  let paused = false;
  const delayed = {
    revision: snapshot.revision,
    get view() {
      if (!paused) {
        paused = true;
        sync(home, snapshot, "off");
      }
      return snapshot.view;
    },
  };
  assert.equal(sync(home, delayed), undefined);
  assert.ok(paused);
  assert.ok(fs.existsSync(path.join(root, ".learner/paused")));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, ".learner/index.json"), "utf8")).disabled, true);
  assert.equal(sync(home, snapshot), undefined);
});

test("An erase after interrupted initial publication still clears owned content", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-recovery-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const s = fresh();
  act(s, { ...ask, ...a }, now);
  act(s, { op: "reply", answer: "PRIVATE" }, now);
  const root = path.join(home, "Learner");
  const note = path.join(root, "Ecology/Competition.md");
  const original = fs.linkSync;
  const fault = t.mock.method(fs, "linkSync", (from: string, to: string) => {
    if (to === path.join(root, ".learner/index.json")) throw Error("interrupted");
    original(from, to);
  });
  assert.throws(() => sync(home, present(s, now), "on"), /interrupted/);
  fault.mock.restore();
  assert.match(fs.readFileSync(note, "utf8"), /PRIVATE/);
  fs.appendFileSync(note, "Personal work");
  act(s, { op: "erase-subject", subject: a.subject, confirm: "ERASE" }, now);
  s.revision++;
  sync(home, present(s, now));
  const text = fs.readFileSync(note, "utf8");
  assert.doesNotMatch(text, /PRIVATE/);
  assert.match(text, /Personal work/);
});

test("Unrelated notes cannot receive a recommendation, links or evidence", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-conflicts-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, "Learner");
  const foreign = path.join(root, "Economics/Competition.md");
  fs.mkdirSync(path.dirname(foreign), { recursive: true });
  fs.writeFileSync(foreign, "Not a study note");
  const s = fresh();
  act(s, { ...ask, ...a, links: [b] }, now);
  act(
    s,
    {
      op: "advance",
      ...b,
      question: "How do prices change?",
      topic: "Supply",
      id: s.dialogue![0]!.id,
      answer: "Less food.",
    },
    now,
  );
  const report = sync(home, present(s, now), "on");
  assert.deepEqual(report.conflicts, ["Economics/Competition.md"]);
  const data = JSON.parse(fs.readFileSync(path.join(root, ".learner/index.json"), "utf8"));
  assert.equal(data.recommendation.path, undefined);
  assert.equal(data.entries.length, 1);
  assert.deepEqual(data.entries[0].links, []);
  assert.equal(data.conflicts, 1);
  assert.equal(fs.readFileSync(foreign, "utf8"), "Not a study note");
  assert.doesNotMatch(fs.readFileSync(path.join(root, "Ecology/Competition.md"), "utf8"), /\[\[Economics/);
});
