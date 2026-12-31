// Contract test for our local build. No Electron, graphics driver or desktop session.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { install } from "../scripts/obsidian-local.mjs";
import { sync } from "../scripts/sync.mjs";
import { fresh, act, present } from "../src/engine.ts";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-plugin-"));
try {
  const s = fresh();
  const now = new Date().toISOString();
  act(
    s,
    {
      op: "ask",
      subject: "Physics",
      concept: "Force",
      topic: "Mechanics",
      question: "What changes momentum?",
    },
    now,
  );
  sync(home, present(s, now), "on");
  const { root, plugin } = install(home);
  assert.deepEqual(install(home), { root, plugin });
  assert.ok(!fs.existsSync(path.join(home, "obsidian-desktop")));
  assert.ok(!fs.existsSync(path.join(root, ".obsidian/community-plugins.json")));
  const calls = {},
    opened = [];
  const disk = {
    read: async (p) => fs.readFileSync(path.join(root, p), "utf8"),
    exists: async (p) => fs.existsSync(path.join(root, p)),
  };
  class TFile {
    extension = "md";
  }
  const app = {
    vault: {
      adapter: disk,
      getAbstractFileByPath: (p) => (fs.existsSync(path.join(root, p)) ? new TFile() : null),
    },
    workspace: {
      getLeavesOfType: () => [{}],
      revealLeaf: () => opened.push("map"),
      getLeaf: () => ({ view: { app }, openFile: () => opened.push("file") }),
    },
  };
  class Plugin {
    app = app;
    registerView() {}
    addRibbonIcon() {}
    addCommand({ id, callback }) {
      calls[id] = callback;
    }
  }
  const mod = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(plugin, "main.js"), "utf8"),
    {
      module: mod,
      require: (id) => {
        assert.equal(id, "obsidian");
        return { Plugin, TFile, ItemView: class {} };
      },
    },
    { timeout: 1000 },
  );
  const instance = new mod.exports.default();
  await instance.onload();
  assert.deepEqual(opened, []);
  await calls["open-next"]();
  assert.deepEqual(opened, ["file"]);
  act(s, { op: "exam" }, now);
  s.revision++;
  sync(home, present(s, now));
  await calls["open-next"]();
  assert.deepEqual(opened, ["file", "map"]);
  console.log(
    "PASS · Files only, no auto-launch, plugin command opens the recommended note, active check blocks navigation",
  );
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
