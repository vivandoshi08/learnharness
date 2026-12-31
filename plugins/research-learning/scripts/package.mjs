import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const dir = path.resolve(import.meta.dirname, "../dist");
// Never claim an unrelated source revision for a locally modified build.
if (fs.existsSync(path.resolve(dir, "../../..", ".git"))) {
  const changed = execFileSync("git", ["status", "--porcelain", "--", ".", "../../tools/research-runner"], {
    cwd: path.dirname(dir),
    encoding: "utf8",
  });
  assert.equal(changed.trim(), "", "Commit the plugin and runner before packaging.");
}
const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json")));
assert.equal(manifest.id, "research-learning");
assert.equal(manifest.apiVersion, 1);
function archive(folder, info, files) {
  assert.match(info.version, /^\d+\.\d+\.\d+$/);
  assert.ok(files.every((f) => fs.lstatSync(path.join(folder, f)).isFile()));
  const name = info.id + "-" + info.version + ".zip";
  const outfile = path.resolve(dir, "..", name);
  const bytes = execFileSync("zip", ["-Xq", "-", ...files], { cwd: folder, maxBuffer: 5_000_000 });
  fs.writeFileSync(outfile, bytes);
  assert.deepEqual(execFileSync("unzip", ["-Z1", outfile], { encoding: "utf8" }).trim().split("\n"), files);
  return { file: name, sha256: createHash("sha256").update(bytes).digest("hex") };
}
const folder = path.resolve(dir, "../obsidian/dist");
const companion = JSON.parse(fs.readFileSync(path.join(folder, "manifest.json")));
assert.equal(companion.id, "learner-companion");
assert.equal(companion.version, manifest.version);
const files = fs.readdirSync(dir).sort();
for (const f of [manifest.main, manifest.backend, manifest.styles, "LICENSE", "README.md"])
  assert.ok(files.includes(f));
const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const report = {
  ...archive(dir, manifest, files),
  obsidian: archive(folder, companion, ["manifest.json", "main.js", "styles.css", "LICENSE"]),
  source: "https://github.com/vivandoshi08/learnharness/tree/" + commit,
  upstream: "1527464a41b02849b9eb230b3bb77ac984f15342",
  apiVersion: 1,
  node: process.version,
};
fs.writeFileSync(path.resolve(dir, "../release.json"), JSON.stringify(report, null, 2) + "\n");
console.log(report);
