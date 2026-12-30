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
const files = fs.readdirSync(dir).sort();
for (const f of [manifest.main, manifest.backend, manifest.styles, "LICENSE", "README.md"])
  assert.ok(files.includes(f));
assert.ok(files.every((f) => fs.lstatSync(path.join(dir, f)).isFile()));
const outfile = path.resolve(dir, "..", manifest.id + "-" + manifest.version + ".zip");
const bytes = execFileSync("zip", ["-Xq", "-", ...files], { cwd: dir, maxBuffer: 5_000_000 });
fs.writeFileSync(outfile, bytes);
assert.deepEqual(execFileSync("unzip", ["-Z1", outfile], { encoding: "utf8" }).trim().split("\n"), files);
const sha256 = createHash("sha256").update(bytes).digest("hex");
const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const report = {
  file: path.basename(outfile),
  sha256,
  source: "https://github.com/vivandoshi08/learnharness/tree/" + commit,
  upstream: "1527464a41b02849b9eb230b3bb77ac984f15342",
  apiVersion: 1,
  node: process.version,
};
fs.writeFileSync(path.resolve(dir, "../release.json"), JSON.stringify(report, null, 2) + "\n");
console.log(report);
