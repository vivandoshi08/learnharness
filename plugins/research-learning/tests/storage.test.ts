import assert from "node:assert/strict";
import test from "node:test";
import type { PluginStorage, PluginWriteScope } from "learnharness-plugin-api";
import { act, fresh, hash, present, record, type State } from "../src/engine.ts";
import { units } from "../src/curricula.ts";
import { transact } from "../src/storage.ts";

const now = "2026-01-01T00:00:00.000Z";
const journal = "journal.jsonl";
function disk(files = new Map<string, string>()) {
  const fault = { before: "", after: "" };
  const unused = () => {
    throw Error("SDK JSONL functions cannot inspect corrupt rows");
  };
  const ops: PluginWriteScope = {
    appendJsonl: unused,
    readJsonl: unused,
    replaceJsonl: unused,
    readText: (key) => files.get(key),
    replaceText(key, value) {
      if (fault.before === key) throw Error("No space");
      files.set(key, value);
      if (fault.after === key) throw Error("Interrupted after rename");
    },
  };
  const storage: PluginStorage = {
    async withWriteScope(f) {
      return f(ops);
    },
  };
  return { files, fault, storage, load: () => transact(storage, (s) => s, false) };
}

test("first read initializes one profile and pure reads do not save accidental edits", async () => {
  const d = disk();
  const initial = await d.load();
  assert.equal(initial.revision, 0);
  await transact(d.storage, (s) => (s.goal = "mutated"), false);
  assert.deepEqual(await disk(d.files).load(), initial);
  const written = await transact(
    d.storage,
    (s) => {
      assert.equal(s.revision, 1);
      record(s, now, "loss", units[0]!.practice[0]!, "practice", "pass");
      return s;
    },
    true,
    0,
  );
  assert.deepEqual(await disk(d.files).load(), written);
  assert.deepEqual(await disk(d.files).load(), written);
  await assert.rejects(
    transact(d.storage, (s) => (s.goal = "late"), true, 0),
    /refresh|changed/i,
  );
  assert.deepEqual(await d.load(), written);
});

test("callback and IO failures never overwrite the last good version, uncertain commit is re-read", async () => {
  const d = disk();
  const prior = await d.load();
  await assert.rejects(
    transact(
      d.storage,
      (s) => {
        s.goal = "bad";
        throw Error("Rejected");
      },
      true,
    ),
    /Rejected/,
  );
  await assert.rejects(
    transact(
      d.storage,
      async (s) => {
        s.goal = "late";
      },
      true,
    ),
    /synchronous/i,
  );
  assert.deepEqual(await d.load(), prior);
  d.fault.before = journal;
  await assert.rejects(
    transact(d.storage, (s) => (s.goal = "rejected"), true),
    /space/i,
  );
  assert.deepEqual(await d.load(), prior);
  d.fault.before = "";
  d.fault.after = journal;
  await assert.rejects(
    transact(d.storage, (s) => (s.goal = "saved"), true, 0),
    /Interrupted/,
  );
  d.fault.after = "";
  assert.equal((await d.load()).goal, "saved");
  await assert.rejects(
    transact(d.storage, (s) => (s.goal = "again"), true, 0),
    /refresh|changed/i,
  );
});

test("truncated final write and corrupt rows are quarantined without duplicating evidence", async () => {
  const d = disk();
  const written = await transact(
    d.storage,
    (s) => {
      record(s, now, "loss", units[0]!.practice[0]!, "practice", "pass");
      return s;
    },
    true,
  );
  const damage = d.files.get(journal)! + '{bad}\n{"version":1';
  d.files.set(journal, damage);
  const recovered = await d.load();
  assert.deepEqual(recovered.evidence, written.evidence);
  assert.match(recovered.recovery ?? "", /recover|quarantin/i);
  assert.equal(d.files.get("quarantine.txt"), damage);
  assert.deepEqual(await disk(d.files).load(), recovered);
});

test("bad checksum falls back, invalid evidence never projects, incompatible versions refuse to load", async () => {
  const d = disk();
  await transact(d.storage, (s) => (s.goal = "before"), true);
  await transact(d.storage, (s) => (s.goal = "after"), true);
  d.files.set(journal, d.files.get(journal)!.replace("after", "bogus"));
  assert.equal((await d.load()).goal, "before");
  const invalid = { ...fresh(), evidence: [{ verdict: "pass" }] };
  for (const raw of [
    "broken\n",
    JSON.stringify({ format: 1, state: invalid, checksum: hash(invalid) }) + "\n",
    JSON.stringify({ format: 2, state: fresh() }) + "\n",
  ]) {
    const broken = disk(new Map([[journal, raw]]));
    await assert.rejects(broken.load());
    assert.equal(broken.files.get(journal), raw);
  }
});

test("migrate a bare v0 state twice, restore original and migrate again", async () => {
  const legacy = JSON.stringify({
    version: 0,
    profile: "legacy",
    revision: 16,
    goal: "chain rule",
    evidence: [],
  });
  const d = disk(new Map([[journal, legacy]]));
  const s = await d.load();
  assert.equal(s.goal, "chain rule");
  assert.equal(s.profile, "legacy");
  assert.equal(s.version, 1);
  assert.equal(s.revision, 16);
  assert.equal(d.files.get("migration-v0.json"), legacy);
  const migrated = d.files.get(journal);
  assert.deepEqual(await d.load(), s);
  assert.equal(d.files.get(journal), migrated);
  d.files.set(journal, d.files.get("migration-v0.json")!);
  assert.deepEqual(await d.load(), s);
});

test("compaction retains all evidence, exclusion and full purge remove every managed copy", async () => {
  const d = disk();
  for (let i = 0; i < 12; i++)
    await transact(
      d.storage,
      (s) => {
        s.goal = "private-goal";
        record(s, now, "loss", units[0]!.practice[0]!, "practice", "pass");
      },
      true,
    );
  assert.equal((await d.load()).evidence.length, 12);
  assert.ok(d.files.get(journal)!.trim().split("\n").length <= 3);
  d.files.set("quarantine.txt", "private-goal");
  d.files.set("migration-v0.json", "private-goal");
  await transact(
    d.storage,
    (s) => {
      s.goal = "";
      s.excluded.push("s1");
    },
    true,
  );
  assert.ok(![...d.files.values()].join("").includes("private-goal"));
  const oldProfile = (await d.load()).profile;
  await transact(d.storage, (s: State) => Object.assign(s, fresh(), { revision: s.revision }), true);
  assert.ok(![...d.files.values()].join("").includes(oldProfile));
  assert.equal((await d.load()).evidence.length, 0);
});

test("assessment seal survives restart and tampered keys never become active", async () => {
  const d = disk();
  await transact(d.storage, (s) => act(s, { op: "exam" }, now), true);
  await transact(d.storage, (s) => act(s, { op: "draft", answer: "still working" }, now), true);
  const restored = await disk(d.files).load();
  assert.equal(restored.task?.entries[0]?.answer, "still working");
  assert.equal(present(restored, now).view, undefined);
  await assert.rejects(
    transact(d.storage, (s) => (s.task!.items[0]!.answer = "changed"), true),
    /Invalid/,
  );
  assert.deepEqual(await d.load(), restored);
});

test("interruption during migration or purge preserves recoverability", async () => {
  const legacy = JSON.stringify({ version: 0, profile: "v0", goal: "private", evidence: [] });
  const d = disk(new Map([[journal, legacy]]));
  d.fault.before = journal;
  await assert.rejects(d.load(), /space/);
  assert.equal(d.files.get("migration-v0.json"), legacy);
  assert.equal(d.files.get(journal), legacy);
  d.fault.before = "";
  const migrated = await d.load();
  d.fault.before = "quarantine.txt";
  const purge = () =>
    transact(d.storage, (s) => act(s, { op: "purge", confirm: "ERASE" }, now), true, migrated.revision);
  await assert.rejects(purge(), /space/);
  assert.deepEqual(await d.load(), migrated);
  d.fault.before = "";
  await purge();
  assert.ok(![...d.files.values()].join("").includes("private"));
  assert.equal((await d.load()).revision, migrated.revision + 1);
});
