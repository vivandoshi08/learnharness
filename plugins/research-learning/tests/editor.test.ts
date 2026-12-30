import assert from "node:assert/strict";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";

const modulePath = "../scripts/editor.mjs";
const {
  prepare,
  readSource,
}: {
  prepare(home: string, name: string, starter: string): { path: string; created: boolean };
  readSource(home: string, name: string): string;
} = await import(modulePath);

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "lh-editor-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return { home, pads: join(home, "notebooks") };
}

test("private Python pad preserves exact starter and edited text across reopens", (t) => {
  const { home, pads } = fixture(t);
  const name = "epoch-1.py";
  const starter = "# Predict first\n\n    # Your code here\n";
  const path = join(pads, name);
  const first = prepare(home, name, starter);
  assert.equal(first.path, path);
  assert.equal(first.created, true);
  assert.equal(readSource(home, name), starter);
  if (process.platform !== "win32") {
    assert.equal(statSync(pads).mode & 0o777, 0o700);
    assert.equal(statSync(path).mode & 0o777, 0o600);
  }
  const answer = "    # λ\r\n\t# second line  \r\n\r\n";
  writeFileSync(path, answer);
  const reopened = prepare(home, name, "# replacement");
  assert.equal(reopened.path, path);
  assert.equal(reopened.created, false);
  assert.equal(readSource(home, name), answer);
  assert.equal(readFileSync(path, "utf8"), answer);
});

test("Markdown scratchpads stay separate from Python files with the same stem", (t) => {
  const { home } = fixture(t);
  const text = "# Plan\n\n$$x_1$$\n";
  prepare(home, "step-2.md", text);
  prepare(home, "step-2.py", "# draft");
  assert.equal(readSource(home, "step-2.md"), text);
  assert.equal(readSource(home, "step-2.py"), "# draft");
});

test("only simple lower-case pad names are accepted for both reads and creation", (t) => {
  const { home } = fixture(t);
  for (const name of [
    "",
    ".py",
    ".hidden.py",
    "draft.PY",
    "Draft.md",
    "draft.txt",
    "draft.py.md",
    "../escape.py",
    "folder/code.py",
    "folder\\code.py",
    join(home, "outside.md"),
  ]) {
    assert.throws(() => prepare(home, name, "# rejected"), name);
    assert.throws(() => readSource(home, name), name);
  }
  assert.equal(existsSync(join(home, "escape.py")), false);
  assert.equal(existsSync(join(home, "outside.md")), false);
});

test("missing files and oversized content are refused without changing saved work", (t) => {
  const { home, pads } = fixture(t);
  const name = "long.py";
  const limit = "x".repeat(60_000);
  assert.throws(() => readSource(home, name));
  assert.throws(() => prepare(home, name, limit + "x"));
  assert.equal(existsSync(join(pads, name)), false);
  const { path } = prepare(home, name, limit);
  assert.equal(readSource(home, name), limit);
  writeFileSync(path, limit + "x");
  assert.throws(() => readSource(home, name));
  assert.equal(readFileSync(path, "utf8"), limit + "x");
});

test("binary and invalid UTF-8 edits are rejected without replacing the file", (t) => {
  const { home } = fixture(t);
  const name = "notes.md";
  assert.throws(() => prepare(home, name, "a\0b"));
  const { path } = prepare(home, name, "");
  for (const bytes of [Buffer.from("a\0b"), Buffer.from([0xc3, 0x28])]) {
    writeFileSync(path, bytes);
    assert.throws(() => readSource(home, name));
    assert.throws(() => prepare(home, name, "New draft"));
    assert.deepEqual(readFileSync(path), bytes);
  }
});

test("a symlink cannot redirect the notebooks directory", (t) => {
  const { home, pads } = fixture(t);
  const external = join(home, "external");
  mkdirSync(external, { mode: 0o700 });
  writeFileSync(join(external, "old.py"), "# private", { mode: 0o600 });
  symlinkSync(external, pads, "dir");
  assert.throws(() => readSource(home, "old.py"));
  assert.throws(() => prepare(home, "new.py", "# new"));
  assert.equal(existsSync(join(external, "new.py")), false);
});

for (const kind of ["symlink", "hardlink"]) {
  test("opening and reading a pad reject a file " + kind, (t) => {
    const { home, pads } = fixture(t);
    mkdirSync(pads, { mode: 0o700 });
    const external = join(home, "external.py");
    writeFileSync(external, "# private", { mode: 0o600 });
    const link = kind === "symlink" ? symlinkSync : linkSync;
    link(external, join(pads, "draft.py"));
    assert.throws(() => readSource(home, "draft.py"));
    assert.throws(() => prepare(home, "draft.py", "# replacement"));
    assert.equal(readFileSync(external, "utf8"), "# private");
  });
}
