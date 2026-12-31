// Verify the actual T3 protocol on a disposable profile without a server or desktop.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-reference-cli-"));
const env = {
  PATH: process.env.PATH,
  HOME: home,
  TMPDIR: home,
  LH_STUDY_HOME: home,
  NODE_OPTIONS: "--max-old-space-size=256",
};
function client(input, ...flags) {
  const output = execFileSync(process.execPath, ["--import", "tsx", "scripts/study.mjs", ...flags], {
    cwd: path.resolve(import.meta.dirname, ".."),
    env,
    encoding: "utf8",
    input: JSON.stringify(input),
    timeout: 25000,
    stdio: ["pipe", "pipe", "pipe"],
  });
  return JSON.parse(output);
}
try {
  const read = { op: "read", section: "notes" };
  const start = client({
    op: "ask",
    revision: 0,
    subject: "Geometry",
    concept: "Area",
    topic: "Rectangles",
    question: "What determines the area?",
  });
  const id = start.dialogue[0].id;
  const reference = {
    definition: "Area measures how much surface is covered.",
    intuition: "Count the unit squares.",
    sections: [{ title: "Work a rectangle", text: "For width $w$ and height $h$, the area is $wh$." }],
    recall: ["What happens if both sides double?"],
  };
  const saved = client({
    op: "advance",
    revision: start.revision,
    id,
    answer: "Both dimensions.",
    reference,
    topic: "Triangles",
    subject: "Geometry",
    concept: "Triangles",
    question: "How could you use a rectangle?",
  });
  const pending = saved.dialogue.at(-1).id;
  assert.equal(saved.dialogue[0].reference, undefined);
  const data = path.join(home, ".research-learning");
  if (process.env.LH_PREVIOUS_ZIP)
    execFileSync("unzip", [
      "-oq",
      path.resolve(process.env.LH_PREVIOUS_ZIP),
      "-d",
      path.join(data, "profile/plugins/research-learning/dist"),
    ]);
  const list = client(read, "--upgrade", "--vault");
  if (process.env.LH_PREVIOUS_ZIP) assert.ok(fs.readdirSync(data).some((f) => f.startsWith("backup-")));
  assert.equal(list.notes.find((n) => n.concept === "Area").id, id);
  assert.equal(list.notes.find((n) => n.concept === "Triangles").id, undefined);
  assert.deepEqual(client({ ...read, id }).reference, reference);
  const file = path.join(list.vault.root, "Geometry/Area.md");
  fs.appendFileSync(file, "Personal annotation.\n");
  const changed = client({
    op: "formalize",
    revision: list.revision,
    id,
    reference: { ...reference, intuition: "Imagine tiling a floor." },
  });
  assert.equal(changed.dialogue.at(-1).id, pending);
  assert.equal(client({ ...read, id }).reference.intuition, "Imagine tiling a floor.");
  assert.match(fs.readFileSync(file, "utf8"), /tiling a floor[\s\S]+Personal annotation/);
  assert.equal(client(read).vault.written, 0);
  assert.ok(client({ op: "read", section: "history" }).dialogue.every((t) => !t.reference));
  console.log(
    "PASS · T3 note list, answer, revision, private vault sync, annotations and pending turn survived restart",
  );
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
