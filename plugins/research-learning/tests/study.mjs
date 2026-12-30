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
  const click = async (label) =>
    page.evaluate((label) => {
      const b = [...document.querySelectorAll(".rl button")].find((el) => el.innerText === label);
      if (!b || b.disabled) throw Error("Missing " + label);
      b.click();
    }, label);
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
    question: 'What would falsify that hypothesis? Keep `$raw$` literal. <img id="math-injection" src="/invalid">',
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
  send("close-question");
  const learn = send("learn");
  assert.equal(learn.task.stage, "placement");
  send("pause");
  assert.equal(send("practice").task.mode, "practice");
  send("skip");
  assert.ok(send("build", { section: "build" }).codeBrief);
  assert.ok(send("save", { section: "build", plan: "Compare predictions", code: "# draft" }).project.plan);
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
  const check = send("exam", { section: "history" });
  assert.equal(check.task.mode, "assess");
  for (const section of ["progress", "history", "build", "all"]) {
    const view = client({ ...read, section });
    assert.equal(view.dialogue, undefined);
    assert.equal(view.task.id, check.task.id);
    assert.doesNotMatch(JSON.stringify(view), /hypothesis|My own|explanation|rubric|Synthetic|draft/);
  }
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
  const secondExam = send("exam");
  assert.deepEqual(errors, []);
  await browser.close();
  await stop();
  assert.equal(client(read).task.id, secondExam.task.id);
  send("leave");
  assert.equal(client({ ...read, section: "history" }).dialogue.length, 2);
  console.log("T3 · all five modes, sealed checks, history restored after app shutdown");
} finally {
  await browser?.close();
  await stop();
  fs.rmSync(home, { recursive: true, force: true });
}
