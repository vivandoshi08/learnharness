// Run after a host and community plugin build. Uses a disposable profile.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import puppeteer from "puppeteer-core";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-study-"));
const listener = net.createServer();
listener.listen(0, "localhost");
await once(listener, "listening");
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const env = { PATH: process.env.PATH, HOME: home, TMPDIR: home, LH_STUDY_HOME: home, PORT: String(port) };
const cwd = path.resolve(import.meta.dirname, "..");
function client(input, refusal, flags = []) {
  const r = spawnSync(process.execPath, ["--import", "tsx", "scripts/study.mjs", ...flags], {
    cwd,
    env,
    input: JSON.stringify(input),
    encoding: "utf8",
    timeout: 25000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (refusal) {
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, refusal);
  } else {
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
}
let server, browser;
async function stop() {
  if (server?.exitCode === null && !server.signalCode) {
    const closed = once(server, "close");
    server.kill("SIGTERM");
    await closed;
  }
}
try {
  const ask = {
    op: "ask",
    topic: "Diagnostic 1 of 5",
    question: String.raw`Given a feature vector $x$, how would you model this sale?
\[x = \begin{bmatrix}2000 \\ 3 \\ 15\end{bmatrix}\]`,
  };
  const first = client({ ...ask, revision: 0 });
  assert.equal(first.dialogue[0].question, ask.question);
  const read = { op: "read" };
  assert.equal(client(read).dialogue[0].id, first.dialogue[0].id);
  const profile = path.join(home, ".research-learning");
  const readme = path.join(profile, "profile/plugins/research-learning/dist/README.md");
  fs.appendFileSync(readme, "Synthetic prior version");
  client(read, /changed/);
  assert.equal(client(read, null, ["--upgrade"]).dialogue[0].id, first.dialogue[0].id);
  assert.ok(fs.readdirSync(profile).some((name) => name.startsWith("backup-")));
  console.log("T3 · offline checkpoint survived process exit and upgrade");
  server = spawn(process.execPath, ["scripts/start.mjs"], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  let logs = "";
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (c) => (logs += c));
  for (let i = 0; i < 150 && !logs.includes("Ready in") && server.exitCode === null; i++) await delay(100);
  assert.match(logs, /Ready in/);
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
    env,
    userDataDir: path.join(home, "browser"),
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run", "--disable-default-apps"],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const origin = "http://localhost:" + port;
  await page.setRequestInterception(true);
  const inference = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (
      r.method() === "POST" &&
      (/^\/api\/(?:chat|chats\/[^/]+\/side-chats)(?:\/|$)/.test(url.pathname) ||
        (url.pathname.endsWith("/research-learning/call") && r.postData()?.includes('"op":"coach"')))
    ) {
      inference.push(url.pathname);
      return r.abort();
    }
    return url.origin === origin ? r.continue() : r.abort();
  });
  await page.setViewport({ width: 1100, height: 830 });
  await page.goto(origin + "/plugins/research-learning/today", { waitUntil: "domcontentloaded" });
  const click = async (label) =>
    page.evaluate((label) => {
      const b = [...document.querySelectorAll(".rl button")].find((el) => el.innerText === label);
      if (!b || b.disabled) throw Error("Missing " + label);
      b.click();
    }, label);
  const overview = async (text) =>
    page.waitForFunction(
      (value) =>
        document.querySelector(".rl-companion")?.innerText.toLowerCase().includes(value.toLowerCase()),
      { timeout: 8000 },
      text,
    );
  await overview(ask.topic);
  assert.equal(await page.$('.rl textarea[name="reply"]'), null);
  await page.waitForSelector(".rl-note .katex-display .katex", { visible: true });
  await click("Exercises");
  await page.waitForSelector('.rl textarea[name="reply"]', { visible: true });
  await page.waitForSelector(".rl .katex-display .katex", { visible: true });
  assert.equal(await page.$$eval(".rl .katex", (nodes) => nodes.length), 2);
  assert.match(await page.$eval(".rl", (e) => e.innerText), /how would you model this sale/);
  assert.equal(client(read).dialogue[0].question, ask.question);
  if (process.env.LH_SCREENSHOTS)
    await page.screenshot({ path: path.join(process.env.LH_SCREENSHOTS, "lh-t3.png") });
  const answer = String.raw`My own hypothesis for \(x_1\).
$$\operatorname{area}(x) = x_1 \;\text{square feet} = \frac{x_1}{9}\;\text{square yards}$$`;
  await page.type('.rl textarea[name="reply"]', answer);
  const preview = ".rl .rl-math-preview";
  await page.waitForSelector(preview + " .katex-display .katex", { visible: true });
  assert.equal(await page.$$eval(preview + " .katex", (nodes) => nodes.length), 2);
  assert.equal(await page.$eval('.rl textarea[name="reply"]', (e) => e.value), answer);
  await page.setViewport({ width: 430, height: 800 });
  if (await page.$('[aria-label="Close sidebar"]')) await page.click('[aria-label="Close sidebar"]');
  await page.waitForFunction(() => document.querySelector(".rl")?.clientWidth > 350);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  assert.ok(await page.$eval(".rl", (e) => e.scrollWidth <= e.clientWidth + 2), "math overflowed the page");
  if (process.env.LH_SCREENSHOTS)
    await page.screenshot({ path: path.join(process.env.LH_SCREENSHOTS, "lh-math-narrow.png") });
  await page.setViewport({ width: 1100, height: 830 });
  await page.type('.rl input[name="confidence"]', "0");
  await click("Save response");
  await page.waitForFunction(() => document.querySelector(".rl")?.innerText.includes("Response saved"));
  client(read, /Stop the running study app/, ["--upgrade"]);
  const second = client(read);
  assert.equal(second.dialogue[0].answer, answer);
  assert.equal(second.dialogue[0].confidence, 0);
  await click("Journal");
  await page.evaluate(() => {
    const history = [...document.querySelectorAll(".rl summary")].find((s) =>
      s.innerText.startsWith("T3 discussion"),
    );
    history.click();
  });
  await page.waitForSelector(".rl details details summary", { visible: true });
  await page.click(".rl details details summary");
  await page.waitForSelector(".rl details details .katex-display", { visible: true });
  assert.equal(await page.$$eval(".rl details details .katex", (nodes) => nodes.length), 4);
  await click("Today");
  client({ op: "reply", revision: first.revision, answer: "stale" }, /profile changed/);
  const third = client({
    ...ask,
    revision: second.revision,
    topic: "Testing a hypothesis",
    question:
      'What would falsify that hypothesis? Keep `$raw$` literal. <img id="math-injection" src="/invalid">',
  });
  await click("Refresh from T3");
  await page.waitForSelector('.rl textarea[name="reply"]');
  const prose = await page.$eval(".rl", (e) => e.innerText);
  assert.ok(prose.includes("$raw$") && prose.includes('<img id="math-injection"'));
  assert.equal(await page.$(".rl #math-injection, .rl .katex"), null);
  assert.equal(client(read).dialogue.at(-1).answer, undefined);
  assert.deepEqual(inference, []);
  console.log("Math · T3 source, Today, live preview, narrow layout, Journal and literal markup");
  console.log("T3 ↔ Chrome · bidirectional handoff, zero confidence, stale reply refused");
  let revision = third.revision;
  const send = (op, fields = {}) => {
    const r = client({ op, revision, ...fields });
    revision = r.revision;
    return r;
  };
  await click("Overview");
  await overview(third.dialogue.at(-1).topic);
  const map = '.rl-companion details[data-key="map-loss"]';
  await page.$eval(map, (e) => {
    e.open = true;
  });
  const topic = "Checking prediction errors";
  const gap = "Distinguish cancellation of signed errors from accurate predictions.";
  const advance = {
    id: third.dialogue.at(-1).id,
    answer: "I would average all of the signed errors.",
    confidence: "0",
    gap,
    topic,
    question: String.raw`If $e_i = \hat{y}_i - y_i$, how would your rule score these two errors?
$$e_1=+3,\qquad e_2=-3$$`,
  };
  const advanced = send("advance", advance);
  assert.equal(advanced.revision, third.revision + 1);
  assert.equal(advanced.dialogue.at(-2).confidence, 0);
  assert.equal(advanced.dialogue.at(-2).gap, gap);
  assert.equal(advanced.dialogue.at(-1).topic, topic);
  client({ op: "advance", ...advance, revision: third.revision }, /profile changed/);
  assert.equal(client({ ...read, section: "progress" }).map.find((x) => x.id === "loss").level, null);
  // A real T3 write must reach the open tab without clicking refresh or changing focus.
  await overview(topic);
  await overview(gap);
  assert.ok(await page.$eval(map, (e) => e.open), "live update closed the skill details");
  await page.$eval(map, (e) => {
    e.open = false;
  });
  for (const [width, height, name] of [
    [1100, 830, "lh-companion"],
    [430, 800, "lh-companion-narrow"],
  ]) {
    await page.setViewport({ width, height });
    await page.waitForFunction(() => document.querySelector(".rl")?.clientWidth > 350);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    assert.ok(await page.$eval(".rl", (e) => e.scrollWidth <= e.clientWidth + 2), name + " overflowed");
    if (process.env.LH_SCREENSHOTS)
      await page.screenshot({ path: path.join(process.env.LH_SCREENSHOTS, name + ".png") });
  }
  await page.setViewport({ width: 1100, height: 830 });
  console.log("Companion · atomic T3 update, visible gap, skill details preserved, no mastery credit");
  await page.waitForSelector(".rl-note .katex-display", { visible: true });
  await page.click('.rl-tools [aria-label="Search notes"]');
  await page.type(".rl-tree input", "square yards");
  assert.equal((await page.$$(".rl-results button")).length, 1);
  await page.click(".rl-results button");
  await page.waitForSelector(".rl-note .katex-display", { visible: true });
  assert.equal((await page.$$(".rl-note details[open] .katex")).length, 4);
  assert.equal((await page.$$(".rl-tab")).length, 2);
  await page.click('.rl-tools [aria-label="Files"]');
  await page.click('.rl-tools [aria-label="Graph view"]');
  assert.equal((await page.$$(".rl-note .rl-graph [data-concept]")).length, 3);
  await page.click('.rl-graph-tabs [aria-label="Curriculum"]');
  assert.equal((await page.$$(".rl-note .rl-graph [data-unit]")).length, 8);
  await page.$eval('.rl-note [data-unit="attention"]', (e) => e.focus());
  await page.keyboard.press("Enter");
  assert.equal(await page.$eval(".rl-note h1", (el) => el.innerText), "Attention");
  await page.click('.rl-tab [aria-label="Close Attention"]');
  await page.click('.rl-tab [data-note="home"]');
  await page.click('.rl-jumps [aria-label="Skill map"]');
  assert.ok(await page.$eval(".rl-paper", (e) => e.scrollTop > 0));
  await page.setViewport({ width: 430, height: 800 });
  await page.waitForSelector(".rl-files", { hidden: true });
  await page.click('.rl-tabs [aria-label="Toggle files"]');
  await page.waitForSelector(".rl-files", { visible: true });
  await page.click('.rl-tree [aria-label="Curriculum"]');
  await page.click('.rl-files [data-note="attention"]');
  await page.waitForSelector(".rl-files", { hidden: true });
  await page.click('.rl-tab [data-note="home"]');
  await page.setViewport({ width: 1100, height: 830 });
  await overview(topic);
  assert.equal(client(read).revision, advanced.revision);
  console.log("Notebook · live math, search, tabs, graph keyboard navigation, outline and narrow drawer");
  send("close-question");
  const sourceFile = "small-model.py";
  const starter = "# Exercise\nvalues = [1, 2]\n";
  client(
    {
      op: "ask",
      revision,
      topic: "Test",
      question: "Two? Questions?",
      editor: { name: sourceFile, starter, open: false },
    },
    /one authored/,
  );
  assert.ok(!fs.existsSync(path.join(profile, "notebooks", sourceFile)));
  const coding = send("ask", {
    topic: "Implement",
    question: "How would you total these values?",
    editor: { name: sourceFile, starter, open: false },
  });
  const id = coding.dialogue.at(-1).id;
  assert.equal(coding.dialogue.at(-1).notebook, sourceFile);
  assert.equal(coding.editor.created, true);
  assert.equal(coding.editor.opened, false);
  await overview(sourceFile);
  const code = "# Learner draft\nfor value in values:\n    print(value)\n";
  const initial = send("read-file", { sourceFile });
  const relay = { op: "reply", sourceFile, id, revision, relay: "learner", fileVersion: initial.fileVersion };
  client(relay, /starter/);
  fs.writeFileSync(coding.editor.path, code);
  client(relay, /again/);
  assert.equal(send("editor", { id, sourceFile, starter, open: false }).created, false);
  const { code: saved, fileVersion } = send("read-file", { sourceFile });
  assert.equal(saved, code);
  client({ op: "reply", sourceFile, id, revision, fileVersion }, /relay/);
  const response = send("reply", { id, sourceFile, fileVersion, relay: "learner" });
  client(
    {
      op: "ask",
      revision,
      topic: "Test",
      question: "Another question?",
      editor: { name: sourceFile, starter, open: false },
    },
    /already exists/,
  );
  assert.ok(response.dialogue.at(-1).answer.includes(code));
  assert.equal(response.companion.active.checks, 0);
  await page.waitForFunction(
    (rev) => document.querySelector(".rl-status")?.innerText.includes("checkpoint " + rev),
    {},
    revision,
  );
  assert.equal(await page.$eval(".rl-companion pre.rl-source", (el) => el.textContent), code);
  await page.click('.rl-tree [aria-label="Implement"]');
  await page.click('.rl-note [data-key="exchange-' + id + '"] summary');
  assert.equal(await page.$eval(".rl-note pre", (el) => el.textContent), code);
  await page.click('.rl-tab [data-note="home"]');
  console.log("Editor · reusable starter, exact saved source, guarded relay, ungraded notebook");
  const subject = "Economics";
  const concept = "Elasticity";
  const probe = send("ask", {
    topic: "A price change",
    subject,
    concept,
    links: [{ subject: "Machine Learning", concept: "Implement" }],
    question: "How might this price change affect demand?",
  });
  await overview("Economics");
  const firstTurn = probe.dialogue.at(-1).id;
  const follow = send("advance", {
    id: firstTurn,
    answer: "I predict a proportional drop.",
    summary: "A price change can affect demand.",
    topic: "An alternative prediction",
    question: "What would make your prediction fail?",
  });
  await overview("An alternative prediction");
  assert.equal((await page.$$('.rl-tree [aria-label="Elasticity"]')).length, 1);
  await page.click('.rl-tree [aria-label="Elasticity"]');
  assert.equal((await page.$$(".rl-note details.rl-exchange")).length, 2);
  assert.equal((await page.$$(".rl-note details[open]")).length, 0);
  assert.equal(await page.$eval(".rl-note h1", (el) => el.innerText), concept);
  await page.click('.rl-tools [aria-label="Search notes"]');
  await page.type(".rl-tree input", "proportional drop");
  assert.equal((await page.$$(".rl-results button")).length, 1);
  await page.click(".rl-results button");
  assert.ok(await page.$('.rl-note details[open][data-key="exchange-' + firstTurn + '"]'));
  await page.click('.rl-tools [aria-label="Files"]');
  await page.click('.rl-tools [aria-label="Graph view"]');
  await page.click('.rl-graph-tabs [aria-label="Study notes"]');
  const graph = ".rl-stage .rl-graph";
  const selected = graph + ' [aria-label="Economics · Elasticity"]';
  const transform = () => page.$eval(graph + " .rl-camera", (e) => e.getAttribute("transform"));
  const before = await transform();
  const r = await page.$eval(graph, (e) => {
    const { x, y } = e.getBoundingClientRect();
    return { x, y };
  });
  await page.mouse.move(r.x + 16, r.y + 28);
  await page.mouse.down();
  await page.mouse.move(r.x + 72, r.y + 44, { steps: 4 });
  await page.mouse.up();
  const panned = await transform();
  assert.notEqual(panned, before);
  await page.mouse.wheel({ deltaY: -90 });
  await page.waitForFunction(
    (g, t) => document.querySelector(g + " .rl-camera").getAttribute("transform") !== t,
    {},
    graph,
    panned,
  );
  await page.$eval(selected, (e) => e.focus());
  const zoomed = await transform();
  assert.notEqual(zoomed, panned);
  assert.ok((await page.$$(graph + " line")).length > 0);
  send("reply", { id: follow.dialogue.at(-1).id, answer: "A substitute becomes available." });
  await page.waitForFunction(
    (rev) => document.querySelector(".rl-status")?.innerText.includes("checkpoint " + rev),
    {},
    revision,
  );
  assert.equal(await transform(), zoomed);
  assert.equal(await page.$eval(selected, (e) => e === document.activeElement), true);
  await page.click('.rl-stage [aria-label="Fit graph"]');
  assert.equal(await transform(), before);
  const coords = await page.$eval(selected, (e) => {
    const p = e.getScreenCTM();
    return { x: p.e, y: p.f, transform: e.getAttribute("transform") };
  });
  await page.mouse.move(coords.x, coords.y);
  await page.mouse.down();
  await page.mouse.move(coords.x + 35, coords.y + 25, { steps: 4 });
  await page.mouse.up();
  assert.notEqual(await page.$eval(selected, (e) => e.getAttribute("transform")), coords.transform);
  if (process.env.LH_SCREENSHOTS)
    await page.screenshot({ path: path.join(process.env.LH_SCREENSHOTS, "lh-notes-graph.png") });
  await page.$eval(selected, (e) => e.focus());
  await page.keyboard.press("Enter");
  assert.equal(await page.$eval(".rl-note h1", (el) => el.innerText), concept);
  if (process.env.LH_SCREENSHOTS)
    await page.screenshot({ path: path.join(process.env.LH_SCREENSHOTS, "lh-concept.png") });
  await page.click('.rl-tab [data-note="home"]');
  console.log(
    "Notebook · subject grouping, searchable attempts, graph pan, zoom, node drag, fit and T3 focus retention",
  );
  const learn = send("learn");
  assert.equal(learn.task.stage, "placement");
  send("pause");
  assert.equal(send("practice").task.mode, "practice");
  send("skip");
  assert.ok(send("build", { section: "build" }).codeBrief);
  assert.equal(
    send("save", {
      section: "build",
      id: "loss",
      sourceFile,
      fileVersion,
      relay: "learner",
      plan: "Compare predictions",
    }).project.code,
    code,
  );
  const proposal = Object.fromEntries(
    "assumptions priorKnowledge mechanism alternativeOrReason prediction intervention controls falsification baseline dataset seed codeRevision"
      .split(" ")
      .map((k) => [k, "Synthetic " + k]),
  );
  const exp = send("propose", { ...proposal, confidence: "50", section: "discover" }).experiments.at(-1);
  assert.ok(exp.id);
  assert.equal(
    send("scale", { id: exp.id, steps: "3", section: "discover" }).experiments.at(-1).runs.length,
    1,
  );
  await page.waitForSelector(".rl-companion", { visible: true });
  const check = send("exam", { section: "history" });
  assert.equal(check.task.mode, "assess");
  await page.waitForSelector(".rl-check", { visible: true, timeout: 8000 });
  assert.equal(await page.$(".rl-companion"), null);
  assert.doesNotMatch(
    await page.$eval(".rl", (e) => e.textContent),
    /hypothesis|My own|cancellation|Synthetic/,
  );
  for (const section of ["progress", "history", "build", "all"]) {
    const view = client({ ...read, section });
    assert.equal(view.dialogue, undefined);
    assert.equal(view.companion, undefined);
    assert.equal(view.task.id, check.task.id);
    assert.doesNotMatch(JSON.stringify(view), /hypothesis|My own|explanation|rubric|Synthetic|draft/);
  }
  client({ op: "read-file", sourceFile, revision }, /active check/);
  client({ op: "editor", sourceFile, revision, open: false }, /active check/);
  client({ op: "next", answer: "agent guess", revision }, /relay/);
  client({ op: "assist", revision, note: "test" }, /Submit or leave/);
  client({ op: "export", revision }, /Finish or pause/);
  client({ op: "teach-review", revision }, /human review/);
  send("next", { relay: "learner", answer: "synthetic wrong answer" });
  assert.equal(
    send("submit", { relay: "learner", answer: "synthetic wrong answer" }).task.status,
    "submitted",
  );
  send("grade");
  await overview(gap);
  await click("Exercises");
  await click("Build");
  const draftCode = "# unsaved synthetic code";
  await page.type('.rl textarea[name="code"]', draftCode);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(
    (s) => document.querySelector('.rl textarea[name="code"]')?.value.includes(s),
    {},
    draftCode,
  );
  send("final");
  await page.waitForSelector(".rl-check", { visible: true, timeout: 8000 });
  assert.doesNotMatch(await page.$eval(".rl", (e) => e.textContent), /unsaved synthetic|cancellation/);
  send("leave");
  await overview(gap);
  await page.waitForSelector(".rl-interrupted");
  assert.ok((await page.$eval(".rl-interrupted pre", (e) => e.textContent)).includes(draftCode));
  console.log("Interrupted editor · hidden during final and recoverable after leaving");
  const secondExam = send("exam", { id: "loss" });
  assert.deepEqual(inference, []);
  assert.deepEqual(errors, []);
  await browser.close();
  await stop();
  assert.equal(client(read).task.id, secondExam.task.id);
  send("leave");
  assert.equal(client({ ...read, section: "history" }).dialogue.length, 6);
  console.log("T3 · all five modes, sealed checks, history restored after app shutdown");
} finally {
  await browser?.close();
  await stop();
  fs.rmSync(home, { recursive: true, force: true });
}
