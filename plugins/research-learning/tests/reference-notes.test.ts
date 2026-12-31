import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import katex from "katex";
import { act, fresh, present } from "../src/engine.ts";
import { concepts } from "../src/concepts.ts";
import { validReference } from "../src/reference.ts";
import { mlNotes } from "../src/ml-notes.ts";
import { mathParts } from "../src/math.ts";
const { projectNotes } = await import("../scripts/" + "vault.mjs");
const { sync } = await import("../scripts/" + "sync.mjs");
const now = "2026-01-01T00:00:00.000Z";
const ask = { op: "ask", topic: "Exchange", question: "What changes?" };
const reply = { op: "reply", answer: "A prediction." };

test("The chapter forms a connected set of nine checked readings with valid math and no grades", () => {
  const s = fresh();
  for (const chapter of ["1a", "1b", "1c", "2", "3", "4", "5", "6", "7"]) {
    act(s, { ...ask, topic: "Chapter 3 · 5." + chapter + " — Example" }, now);
    assert.equal(concepts(s.dialogue!)[0]!.reference, undefined);
    act(s, reply, now);
  }
  const groups = concepts(s.dialogue!);
  assert.equal(groups.length, 9);
  assert.equal(s.evidence.length, 0);
  const { notes } = projectNotes(present(s, now));
  for (const [i, g] of groups.entries()) {
    assert.ok(validReference(g.reference));
    assert.equal(g.reference, mlNotes[g.concept]);
    assert.ok(notes[i].body.indexOf("## Test yourself") < notes[i].body.indexOf("Discussion history"));
    if (i + 1 < groups.length) assert.ok(g.links.includes(groups[i + 1]!.id));
    for (const str of [
      g.reference.definition,
      g.reference.intuition,
      ...g.reference.sections.map((p) => p.text),
      ...g.reference.recall,
    ]) {
      for (const part of mathParts(str)) {
        if (!part.tex) {
          assert.doesNotMatch(part.text, /\$/);
          continue;
        }
        katex.renderToString(part.tex, {
          displayMode: part.display,
          throwOnError: true,
          strict: "error",
          trust: false,
        });
        assert.ok(notes[i].body.includes(part.tex));
      }
    }
  }
});

test("Reference revisions preserve the personal thread, separate gap states and fence code literally", () => {
  const s = fresh();
  const prompt = { ...ask, subject: "Economics", concept: "Demand" };
  act(s, prompt, now);
  act(s, { ...reply, gap: "Units need checking." }, now);
  const first = s.dialogue![0]!;
  act(s, prompt, now);
  act(s, { ...reply, resolves: first.id, summary: "Matched the units." }, now);
  act(s, prompt, now);
  const reference = {
    definition: "A relationship at $p=1$.",
    intuition: "Change one price.",
    sections: [
      {
        title: "A price",
        text: "![[Unsafe]] <iframe> %%",
        code: "print('\\n')\n```\n  # stay literal",
        diagram: "p → q",
      },
    ],
    recall: ["Which units?"],
  };
  act(s, { ...reply, reference, gap: "Hold income fixed.", summary: "Found a condition." }, now);
  assert.throws(() => act(s, { op: "formalize", id: first.id, reference }, now), /latest/);
  act(s, prompt, now);
  const updated = { ...reference, definition: "A demand curve." };
  act(s, { op: "formalize", id: s.dialogue![2]!.id, reference: updated }, now);
  const { notes, index } = projectNotes(present(s, now));
  assert.equal(index.entries[0].gaps, 1);
  const body = notes[0].body;
  assert.match(
    body,
    /A demand curve\.[\s\S]+Found a condition\.[\s\S]+Still open[\s\S]+Hold income fixed\.[\s\S]+Resolved in discussion[\s\S]+Units need checking\.[\s\S]+Matched the units\.[\s\S]+Open question[\s\S]+Discussion history/,
  );
  assert.match(body, /````python[\s\S]*```\n  # stay literal\n````/);
  assert.doesNotMatch(body, /!\[\[|<iframe>|%%/);
  assert.equal(s.dialogue!.at(-1)!.answer, undefined);
});

test("A skip retires only its own generated prompt, with a later retry and erase still safe", (t) => {
  const home = mkdtempSync(join(tmpdir(), "lh-skip-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const s = fresh();
  const prompt = { ...ask, subject: "Geology", concept: "Quartz" };
  act(s, prompt, now);
  const snapshot = () => present(s, now);
  const { root } = sync(home, snapshot(), "on");
  const file = join(root, "Geology/Quartz.md");
  appendFileSync(file, "A personal note");
  const read = () => readFileSync(file, "utf8");
  assert.match(read(), /Awaiting/);
  act(s, { op: "close-question" }, now);
  sync(home, snapshot());
  assert.doesNotMatch(read(), /Awaiting/);
  assert.match(read(), /Skipped[\s\S]+A personal note/);
  assert.equal(sync(home, snapshot()).written, 0);
  act(s, prompt, now);
  sync(home, snapshot());
  assert.match(read(), /Awaiting/);
  const saved = read();
  writeFileSync(file, saved.replace("Awaiting", "Edited"));
  act(s, { op: "close-question" }, now);
  assert.deepEqual(sync(home, snapshot()).conflicts, ["Geology/Quartz.md"]);
  assert.match(read(), /Edited/);
  writeFileSync(file, saved);
  act(s, { op: "erase-subject", subject: "Geology", confirm: "ERASE" }, now);
  sync(home, snapshot());
  assert.doesNotMatch(read(), /Awaiting|Skipped/);
  assert.match(read(), /A personal note/);
});

test("Legacy chapter redirects win over repeated skips, including a split topic", (t) => {
  const home = mkdtempSync(join(tmpdir(), "lh-moved-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const s = fresh();
  const topic = "Chapter 3 - 5.3 - Repeated";
  const tagged = { subject: "Machine Learning", unit: "loss", concept: "Loss and optimization" };
  act(s, { ...ask, ...tagged }, now);
  act(s, reply, now);
  act(s, { ...ask, ...tagged, concept: topic }, now);
  act(s, reply, now);
  const { root } = sync(home, present(s, now), "on");
  s.dialogue![0]!.topic = "Chapter 3 - 5.6 - Stacking";
  s.dialogue![1]!.topic = topic;
  delete s.dialogue![1]!.subject;
  delete s.dialogue![1]!.concept;
  act(s, { ...ask, topic }, now);
  act(s, { op: "close-question" }, now);
  sync(home, present(s, now));
  const read = (name: string) => readFileSync(join(root, "Machine Learning", name + ".md"), "utf8");
  assert.match(read(topic), /\[\[Machine Learning\/Training loop\|/);
  assert.match(read(tagged.concept), /\[\[Machine Learning\/Stacked linear layers\|/);
  assert.match(read("Stacked linear layers"), /saddle point/);
});
