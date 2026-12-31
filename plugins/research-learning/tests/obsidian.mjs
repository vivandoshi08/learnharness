// Test the packaged commands and the actual view with a synthetic in-memory DOM.
// No desktop application, renderer process, graphics driver or remote debugger.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { parseHTML } from "linkedom";
import { install } from "../scripts/obsidian-local.mjs";
import { sync, follow } from "../scripts/sync.mjs";
import { fresh, act, present } from "../src/engine.ts";
import { graphNodes, graphState } from "../src/graph.ts";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-plugin-"));
const { document, HTMLElement } = parseHTML("<html><body></body></html>");
let shown = true;
Object.assign(HTMLElement.prototype, {
  isShown() {
    return shown;
  },
  empty() {
    this.replaceChildren();
  },
  setText(text) {
    this.textContent = text;
  },
  createEl(tag, opts = {}) {
    const el = document.createElement(tag);
    if (tag === "select") Object.defineProperty(el, "value", { value: "", writable: true });
    if (opts.cls) el.className = opts.cls;
    if (opts.text) el.textContent = opts.text;
    if (opts.value !== undefined) el.value = opts.value;
    for (const [k, v] of Object.entries(opts.attr ?? {})) el.setAttribute(k, v);
    this.append(el);
    return el;
  },
  createDiv(cls) {
    return this.createEl("div", { cls });
  },
  createSpan(opts) {
    return this.createEl("span", opts);
  },
});

try {
  const s = fresh();
  const now = "2026-01-10T12:00:00.000Z";
  let clock = Date.parse(now);
  const physics = { subject: "Physics", concept: "Force" };
  const biology = { subject: "Biology", concept: "Force" };
  const send = (input) => {
    act(s, input, now);
    s.revision++;
  };
  send({ op: "ask", ...physics, topic: "Mechanics", question: "What changes momentum?" });
  const save = () => sync(home, present(s, now));
  sync(home, present(s, now), "on");
  const { root, plugin } = install(home);
  assert.deepEqual(install(home), { root, plugin });
  assert.ok(!fs.existsSync(path.join(home, "obsidian-desktop")));
  assert.ok(!fs.existsSync(path.join(root, ".obsidian/community-plugins.json")));

  const calls = {},
    events = {},
    opened = [],
    leaf = {};
  let tabs = 0;
  const disk = {
    read: async (p) => fs.readFileSync(path.join(root, p), "utf8"),
    exists: async (p) => fs.existsSync(path.join(root, p)),
  };
  class TFile {
    extension = "md";
  }
  function on(event, fn) {
    events[event] = fn;
    return event;
  }
  const app = {
    metadataCache: { on, resolvedLinks: {} },
    vault: {
      adapter: disk,
      getAbstractFileByPath: (p) => (fs.existsSync(path.join(root, p)) ? new TFile() : null),
    },
    workspace: {
      on,
      getLeavesOfType: () => [leaf],
      revealLeaf: () => opened.push("map"),
      getLeaf: () => {
        tabs++;
        return { openFile: () => opened.push("file") };
      },
    },
  };
  class Plugin {
    app = app;
    registerView(type, factory) {
      assert.equal(type, "learner-companion");
      calls.view = factory;
    }
    addRibbonIcon() {}
    addCommand({ id, callback }) {
      calls[id] = callback;
    }
  }
  class ItemView {
    app = app;
    contentEl = document.body.createDiv("page");
    constructor(l) {
      this.leaf = l;
    }
    registerEvent() {}
    registerInterval() {}
  }
  const mod = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(plugin, "main.js"), "utf8"),
    {
      module: mod,
      Date: class extends Date {
        static now() {
          return clock;
        }
      },
      window: {
        setInterval: (fn) => {
          events.tick = fn;
          return 1;
        },
      },
      require: (id) => {
        assert.equal(id, "obsidian");
        return { Plugin, TFile, ItemView };
      },
    },
    { timeout: 1000 },
  );
  const instance = new mod.exports.default();
  await instance.onload();
  assert.deepEqual(opened, []);
  await calls["open-next"]();
  assert.deepEqual(opened, ["file"]);
  const view = (leaf.view = calls.view(leaf));
  await view.onOpen();
  const page = view.contentEl;
  assert.equal(page.querySelectorAll("[data-node]").length, 1, page.textContent);
  const graph = page.querySelector(".rl-graph");
  events.resolved();
  await events.tick();
  assert.equal(page.querySelector(".rl-graph") === graph, true);
  page.querySelector('[aria-label="Zoom in"]').onclick();
  const camera = () => page.querySelector(".rl-camera").getAttribute("transform");
  const zoomed = camera();
  assert.match(zoomed, /1\.25/);
  send({
    op: "advance",
    id: s.dialogue.at(-1).id,
    answer: "An impulse.",
    ...biology,
    links: [physics],
    topic: "Muscle",
    question: "What changes with fatigue?",
  });
  save();
  await events.tick();
  assert.equal(camera(), zoomed);
  assert.equal(page.querySelectorAll("[data-node]").length, 2);
  assert.equal(page.querySelectorAll("line").length, 1);
  assert.match(page.querySelector("svg").textContent, /Physics/);
  assert.match(page.querySelector("svg").textContent, /Biology/);
  const select = page.querySelector("select");
  select.value = "Physics";
  select.onchange();
  assert.equal(page.querySelectorAll("[data-node]").length, 1);
  const visible = page.querySelector(".rl-graph");
  s.revision++;
  save();
  await events.tick();
  assert.equal(page.querySelector(".rl-graph") === visible, true);
  clock += 86400001;
  await events.tick();
  assert.match(page.querySelector(".learner-row").textContent, /Due/);
  const filter = page.querySelector("select");
  filter.value = "";
  filter.onchange();
  const row = page.querySelector(".learner-row");
  const next = page.querySelector(".learner-next button");
  const node = page.querySelector("[data-node]");
  await row.onclick();
  assert.equal(tabs, 2);
  send({ op: "exam" });
  save();
  // No refresh tick yet. Every previously rendered action must recheck privacy.
  await row.onclick();
  await next.onclick();
  node.onclick({ detail: 0 });
  await new Promise((resolve) => setImmediate(resolve));
  await calls["open-next"]();
  assert.equal(tabs, 2);
  assert.deepEqual(opened, ["file", "file", "map"]);
  assert.ok(!page.querySelector("[data-node]"));
  assert.doesNotMatch(page.textContent, /Force|Physics/);
  send({ op: "leave" });
  save();
  await events.tick();
  assert.equal(page.querySelectorAll("[data-node]").length, 2);
  shown = false;
  await events["active-leaf-change"](null);
  assert.equal(page.textContent, "");
  sync(home, present(s, now), "off");
  shown = true;
  await events["active-leaf-change"](leaf);
  assert.doesNotMatch(page.textContent, /Force|Physics/);
  sync(home, present(s, now), "on");
  await events.tick();
  const indexPath = path.join(root, ".learner/index.json");
  const index = fs.readFileSync(indexPath, "utf8");
  fs.writeFileSync(indexPath, "corrupt");
  await events.tick();
  assert.match(page.textContent, /Waiting for Learner/);
  fs.writeFileSync(indexPath, index);
  await events.tick();
  assert.equal(page.querySelectorAll("[data-node]").length, 2);
  // Exercise the live app adapter without binding a port or starting Next.
  const fetchOriginal = globalThis.fetch;
  const watchOriginal = fs.watchFile;
  const unwatchOriginal = fs.unwatchFile;
  let watcher, stop;
  try {
    let count = 0;
    fs.watchFile = (_file, _options, fn) => {
      watcher = fn;
    };
    fs.unwatchFile = (_file, fn) => {
      assert.equal(fn, watcher);
      watcher = undefined;
    };
    const pending = [];
    globalThis.fetch = async (url, options) => {
      assert.ok(url.startsWith("http://localhost:12345/"));
      const op = JSON.parse(options.body).input.op;
      if (op === "instance") return { ok: true, json: async () => ({ result: "test" }) };
      assert.equal(op, "read");
      count++;
      return new Promise((resolve) =>
        pending.push((result) => resolve({ ok: true, json: async () => ({ result }) })),
      );
    };
    stop = follow(home, 12345, "test");
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    const delayed = watcher();
    await flush();
    await watcher();
    await watcher();
    pending.shift()(present(s, now));
    await delayed;
    await flush();
    send({ op: "exam" });
    pending.shift()(present(s, now));
    await flush();
    assert.equal(count, 2);
    await events.tick();
    assert.equal(page.querySelector(".rl-graph"), null);
    send({ op: "leave" });
    const last = watcher();
    await flush();
    stop();
    assert.equal(watcher, undefined);
    pending.shift()(present(s, now));
    await last;
    assert.equal(JSON.parse(fs.readFileSync(indexPath, "utf8")).locked, true);
    save();
    await events.tick();
    assert.ok(page.querySelector(".rl-graph"));
    console.log(
      "PASS · application watcher coalesces updates, locks on assessment and cancels an in-flight response at shutdown",
    );
  } finally {
    if (watcher && stop) stop();
    globalThis.fetch = fetchOriginal;
    fs.watchFile = watchOriginal;
    fs.unwatchFile = unwatchOriginal;
  }
  const originalRead = disk.read;
  let release;
  disk.read = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const slow = events.tick();
  await new Promise((resolve) => setImmediate(resolve));
  disk.read = originalRead;
  await view.onClose();
  release(index);
  await slow;
  assert.equal(page.textContent, "");
  console.log(
    "PASS · local install, map, links, zoom, live refresh, recall, filters, stale buttons, privacy, recovery and shutdown",
  );

  const container = document.createElement("div");
  const state = graphState();
  const nodes = Array.from({ length: 180 }, (_, i) => ({ id: "k" + i, title: "Idea " + i, links: [] }));
  graphNodes(container, nodes, () => {}, state);
  container.replaceChildren();
  graphNodes(container, [...nodes.slice(1), { id: "k180", title: "New idea", links: [] }], () => {}, state);
  assert.equal(new Set([...state.positions.values()].map((p) => p.x + "," + p.y)).size, 180);
  console.log("PASS · 180 concepts retain distinct positions after replacement");
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
