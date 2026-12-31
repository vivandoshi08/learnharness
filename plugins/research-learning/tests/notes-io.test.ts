import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";

const modulePath = "../scripts/notes-io.mjs";
type Note = { path: string; body: string };
const {
  writeVault,
}: {
  writeVault(
    root: string,
    notes: Note[],
    index: Record<string, unknown>,
  ): {
    written: number;
    conflicts: string[];
    stale: string[];
  };
} = await import(modulePath);

const one = { path: "Statistics/Variance.md", body: "# Variance\n\n$$\\sigma^2$$" };
const two = { path: "Physics/Ενέργεια.md", body: "# Energy\n\n[[Statistics/Variance]]" };
const revised = { ...one, body: "# Variance\n\nA second attempt" };
const success = (written: number) => ({ written, conflicts: [], stale: [] });
function fixture(t: TestContext) {
  const home = fs.mkdtempSync(join(tmpdir(), "lh-vault-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = join(home, "Learner");
  const file = join(root, one.path);
  const index = join(root, ".learner", "index.json");
  const save = (notes: Note[], revision = 1, locked = false) => writeVault(root, notes, { revision, locked });
  return { home, root, file, index, save };
}

test("Markdown and index are private, linkable and unchanged on repeated sync", (t) => {
  const { root, file, index, save } = fixture(t);
  assert.deepEqual(save([one, two]), success(2));
  assert.equal(fs.readFileSync(index, "utf8"), '{"revision":1,"locked":false}\n');
  assert.ok(fs.readFileSync(file, "utf8").includes(one.body));
  const other = join(root, two.path);
  assert.ok(fs.readFileSync(other, "utf8").includes(two.body));
  const stats = (f: string) => fs.statSync(f, { bigint: true });
  const times = [file, other, index].map((f) => stats(f).mtimeNs);
  assert.deepEqual(save([one, two]), success(0));
  assert.deepEqual(
    [file, other, index].map((f) => stats(f).mtimeNs),
    times,
  );
  if (process.platform !== "win32") {
    for (const f of [root, join(root, "Statistics"), join(root, ".learner")])
      assert.equal(stats(f).mode & 0o777n, 0o700n);
    for (const f of [file, other, index]) assert.equal(stats(f).mode & 0o777n, 0o600n);
  }
});

test("manual text before and after the generated section survives replacement verbatim", (t) => {
  const { file, save } = fixture(t);
  save([one]);
  const content =
    "---\naliases: [spread]\n---\n" + fs.readFileSync(file, "utf8") + "\r\n  \t# own note\r\n\n";
  fs.writeFileSync(file, content);
  assert.deepEqual(save([revised], 2), success(1));
  assert.equal(fs.readFileSync(file, "utf8"), content.replace(one.body, revised.body));
});

test("edits inside a generated section and duplicate markers are retained as conflicts", (t) => {
  const { file, save } = fixture(t);
  save([one]);
  const original = fs.readFileSync(file, "utf8");
  for (const content of [original.replace(one.body, "my edit"), original + original, "# An unrelated file"]) {
    fs.writeFileSync(file, content);
    assert.deepEqual(save([revised], 2), { written: 0, conflicts: [one.path], stale: [] });
    assert.equal(fs.readFileSync(file, "utf8"), content);
  }
  fs.writeFileSync(file, original);
  assert.deepEqual(save([revised], 2), success(1));
});

test("unrelated files, retired notes and manual deletions are respected", (t) => {
  const { root, file, save } = fixture(t);
  save([one]);
  const other = join(root, two.path);
  fs.mkdirSync(join(root, "Physics"));
  fs.copyFileSync(file, other);
  const previous = fs.readFileSync(other, "utf8");
  assert.deepEqual(save([two], 2), { written: 0, conflicts: [two.path], stale: [one.path] });
  assert.equal(fs.readFileSync(other, "utf8"), previous);
  assert.equal(fs.readFileSync(file, "utf8"), previous);
  fs.unlinkSync(file);
  assert.deepEqual(save([one], 3), { written: 0, conflicts: [one.path], stale: [] });
  assert.equal(fs.existsSync(file), false);
});

test("locked sessions publish an empty index without rewriting notes, rollback is rejected", (t) => {
  const { file, index, save } = fixture(t);
  save([one]);
  const old = fs.readFileSync(file, "utf8");
  assert.deepEqual(save([], 3, true), success(0));
  assert.deepEqual(JSON.parse(fs.readFileSync(index, "utf8")), { revision: 3, locked: true });
  assert.throws(() => save([revised], 2), /newer checkpoint/);
  assert.throws(() => save([revised], 4, true), /Invalid vault index/);
  assert.equal(fs.readFileSync(file, "utf8"), old);
  assert.deepEqual(save([revised], 4), success(1));
});

test("invalid paths, body injection and collisions fail before publishing any note", (t) => {
  const { root, save } = fixture(t);
  for (const path of [
    "Top.md",
    "A/B/C.md",
    "/C.md",
    "../outside.md",
    "A/..md",
    "A/.hidden.md",
    "A\\B/B.md",
    "A:\\notes/B.md",
    "A/Y.md\n",
    "A/.x/B.md",
    "A/A\0A.md",
    "A/test.txt",
    "A/x*.md",
    one.path.toUpperCase().replace(".MD", ".md"),
  ]) {
    assert.throws(() => save([one, { path, body: "f" }]), /Subject/);
  }
  assert.throws(() => save([{ ...one, body: "<!-- learner:end -->" }]));
  assert.equal(fs.existsSync(root), false);
});

for (const link of [fs.linkSync, fs.symlinkSync]) {
  test("vault rejects " + link.name + " redirects for content and index", (t) => {
    const { home, root, save, file, index } = fixture(t);
    const target = join(home, "private.txt");
    fs.writeFileSync(target, "keep this");
    save([one]);
    for (const f of [file, index]) {
      fs.unlinkSync(f);
      link(target, f);
      assert.throws(() => save([revised], 2), /unlinked/);
      assert.equal(fs.readFileSync(target, "utf8"), "keep this");
      fs.unlinkSync(f);
    }
    assert.equal(fs.existsSync(join(root, "private.txt")), false);
  });
}

for (const dir of ["", ".learner", "Statistics"]) {
  test("symlink at " + (dir || "vault root") + " cannot redirect sync", (t) => {
    const { home, root, save } = fixture(t);
    const outside = join(home, "outside");
    fs.mkdirSync(outside);
    if (dir) fs.mkdirSync(root);
    fs.symlinkSync(outside, join(root, dir), "dir");
    assert.throws(() => save([one]), /Unsafe vault directory/);
    assert.deepEqual(fs.readdirSync(outside), []);
  });
}

test("a foreign index is never overwritten", (t) => {
  const { save, file, index } = fixture(t);
  save([one]);
  fs.writeFileSync(index, "foreign");
  assert.throws(() => save([revised], 2), /modified externally/);
  assert.equal(fs.readFileSync(index, "utf8"), "foreign");
  assert.ok(fs.readFileSync(file, "utf8").includes(one.body));
});

test("an interrupted sync can resume after notes changed but before index publication", (t) => {
  const { save, index, file } = fixture(t);
  save([one]);
  const rename = fs.renameSync;
  const failure = t.mock.method(fs, "renameSync", (from: string, to: string) => {
    if (to === index) throw Error("interrupt");
    rename(from, to);
  });
  assert.throws(() => save([revised], 2), /interrupt/);
  failure.mock.restore();
  assert.equal(JSON.parse(fs.readFileSync(index, "utf8")).revision, 1);
  assert.ok(fs.readFileSync(file, "utf8").includes(revised.body));
  assert.throws(() => save([one], 1), /newer checkpoint/);
  assert.deepEqual(save([revised], 2), success(0));
  assert.equal(JSON.parse(fs.readFileSync(index, "utf8")).revision, 2);
  assert.deepEqual(save([one], 3), success(1));
});

test("a learner can include marker examples inside a quoted code block", (t) => {
  const { save, file } = fixture(t);
  const code = { ...one, body: "> <!-- learner:begin -->\n> <!-- learner:end -->" };
  save([code]);
  assert.ok(fs.readFileSync(file, "utf8").includes(code.body));
  assert.deepEqual(save([one], 2), success(1));
});

test("an editor saving between staging and publication wins", (t) => {
  const { save, file } = fixture(t);
  save([one]);
  const original = fs.readFileSync(file, "utf8");
  const rename = fs.renameSync;
  const race = t.mock.method(fs, "renameSync", (from: string, to: string) => {
    if (to.endsWith(".json")) fs.appendFileSync(file, "additional note");
    rename(from, to);
  });
  assert.throws(() => save([revised], 2), /changed/);
  race.mock.restore();
  assert.equal(fs.readFileSync(file, "utf8"), original + "additional note");
  assert.deepEqual(save([revised], 2), success(1));
  assert.equal(fs.readFileSync(file, "utf8"), original.replace(one.body, revised.body) + "additional note");
});

test("concurrent client and app syncs cannot regress the saved revision", async (t) => {
  const { root, index, file, save } = fixture(t);
  save([one]);
  const url = new URL(modulePath, import.meta.url).href;
  const run = (revision: number) =>
    promisify(execFile)(process.execPath, [
      "--input-type=module",
      "-e",
      `
    import {writeVault} from ${JSON.stringify(url)};
    try {
      writeVault(${JSON.stringify(root)}, [{path:${JSON.stringify(one.path)},body:"Version ${revision}"}], {revision:${revision}});
    } catch(e) {
      if(!e.message.includes("newer checkpoint")) throw e;
    }
  `,
    ]);
  await Promise.all([run(2), run(3), run(4)]);
  assert.equal(JSON.parse(fs.readFileSync(index, "utf8")).revision, 4);
  assert.ok(fs.readFileSync(file, "utf8").includes("Version 4"));
});
