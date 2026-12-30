// Run against the actual host with a disposable profile. Never read a user's provider settings.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import puppeteer from "puppeteer-core";
import { stopOwnedSmokeServer } from "../../../scripts/lib/owned-smoke-lifetime.mjs";
import { units } from "../src/curricula.ts";

const root = process.env.LH_SMOKE_ROOT ?? path.resolve(import.meta.dirname, "../../..");
const plugin = path.resolve(import.meta.dirname, "../dist");
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
assert.ok(fs.existsSync(chrome), "Set CHROME_PATH to Chrome/Chromium");
assert.ok(fs.existsSync(path.join(root, ".next/BUILD_ID")), "Run npm run build in the host first");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-research-"));
const data = path.join(home, "data"),
  auth = path.join(home, "auth.json");
const id = "research-learning",
  installed = path.join(data, "plugins", id);
const snapshots = process.env.LH_SCREENSHOTS ?? "/tmp";
const env = {
  PATH: process.env.PATH,
  HOME: home,
  TMPDIR: home,
  LH_DATA_DIR: data,
  LH_AUTH_FILE: auth,
  LH_IGNORE_ENV_KEYS: "1",
  NODE_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1",
};
if (process.env.LH_RUNNER_LIVE === "1") {
  env.DOCKER_HOST = execFileSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], {
    encoding: "utf8",
  }).trim();
  assert.match(env.DOCKER_HOST, /^unix:\/\/\//);
}
let server,
  browser,
  page,
  logs = "",
  origin;
// Mirror scripts/smoke-desktop-ui-preferences.mjs. Use the actual Electron main and preload.
async function desktop(route) {
  const launcher = path.join(home, "launcher.cjs");
  const profile = path.join(home, "profile");
  for (const sub of ["profile", "profile-dev", "session", "crashes"]) fs.mkdirSync(path.join(home, sub));
  fs.writeFileSync(
    launcher,
    `const { app, session } = require('electron');
    app.setPath('home', ${JSON.stringify(home)});
    app.setPath('userData', ${JSON.stringify(profile)});
    app.setPath('sessionData', ${JSON.stringify(path.join(home, "session"))});
    app.setPath('crashDumps', ${JSON.stringify(path.join(home, "crashes"))});
    app.commandLine.appendSwitch("disable-background-networking");
    app.commandLine.appendSwitch("disable-sync");
    app.whenReady().then(()=>session.defaultSession.webRequest.onBeforeRequest((request,done)=>
      done({cancel:new URL(request.url).origin!==${JSON.stringify(origin)}})));
    app.once("browser-window-created",(_,win)=>{
      win.webContents.once("did-finish-load",async()=>{
        try{
          if(app.getPath("userData")!==${JSON.stringify(profile + "-dev")})throw Error("Unexpected desktop profile");
          const until=Date.now()+25000;
          while(!await win.webContents.executeJavaScript('document.querySelector(".rl")?.innerText.includes("Learn")')){
            if(Date.now()>until)throw Error("Today did not mount in Electron");
            await new Promise(resolve=>setTimeout(resolve,150));
          }
          await win.webContents.executeJavaScript("document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))");
          await new Promise(resolve=>setTimeout(resolve,600));
          const image=await win.webContents.capturePage();
          require("node:fs").writeFileSync(${JSON.stringify(path.resolve(snapshots, "lh-desktop.png"))},image.toPNG());
          console.log("MOUNTED_TODAY");
          app.quit();
        }catch(error){console.error(error);app.exit(1);}
      });
    });
    require(${JSON.stringify(path.join(root, "electron", "main.cjs"))});`,
  );
  const child = spawn(createRequire(import.meta.url)("electron"), [launcher], {
    cwd: root,
    env: { ...env, LH_DEV_URL: origin + route },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (chunk) => {
      output = (output + chunk).slice(-3000);
    });
  const timeout = setTimeout(() => child.kill("SIGKILL"), 45000);
  try {
    const [code] = await once(child, "close");
    assert.equal(code, 0, output);
    assert.match(output, /MOUNTED_TODAY/);
    console.log("Electron · Today mounted with native preload");
  } finally {
    clearTimeout(timeout);
  }
}
async function start() {
  const listener = net.createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  origin = "http://127.0.0.1:" + port;
  logs = "";
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { cwd: root, env, detached: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  server.stdout.on("data", (chunk) => {
    logs += chunk;
  });
  server.stderr.on("data", (chunk) => {
    logs += chunk;
  });
  const deadline = Date.now() + 60000;
  while (!logs.includes("Ready in")) {
    if (server.exitCode !== null || Date.now() > deadline) throw Error("Production host did not start");
    await delay(100);
  }
}
const goto = (url) => page.goto(origin + url, { waitUntil: "domcontentloaded", timeout: 90000 });
const api = (suffix = "", method = "GET", body) =>
  page.evaluate(
    async (suffix, method, body) => {
      const response = await fetch("/api/plugins" + suffix, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw Error(await response.text());
      return response.json();
    },
    suffix,
    method,
    body,
  );
async function expectStatus(status) {
  const deadline = Date.now() + 10000;
  for (;;) {
    const info = (await api()).plugins.find((p) => p.id === id);
    if (info?.status === status) return;
    if (info?.status === "error" || Date.now() > deadline)
      throw Error("Expected " + status + " got " + JSON.stringify(info));
    await delay(100);
  }
}
const forbidden = [],
  errors = [],
  calls = [];
const sentinels = units.flatMap((u) => u.exam.flatMap((item) => [item.explanation, item.hint]));
function privateKeys(payload) {
  for (const text of sentinels) assert.ok(!payload.includes(text), "Solution or hint leaked before submission");
}
async function click(label) {
  const button = await page.waitForFunction(
    (label) =>
      [...document.querySelectorAll(".rl button")].find(
        (b) => b.innerText.trim() === label && !b.disabled && b.getClientRects().length,
      ),
    {},
    label,
  );
  await button.asElement().focus();
  await page.keyboard.press("Space");
}
async function screenshot(name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(snapshots, "lh-" + name + ".png") });
}
const sessions = new Map();
const override = path.join(data, "prompts", "system-prompt.md");
const custom = "Ask me about a geometric interpretation before a symbolic one.";
async function native(state) {
  for (const [chat, bytes] of sessions) {
    await goto("/chat/" + chat);
    await page.waitForFunction(
      (chat) => document.body.innerText.includes("Saved answer for " + chat),
      {},
      chat,
    );
    await page.waitForSelector('[data-testid="composer"] [contenteditable="true"]', { visible: true });
    assert.equal(
      fs.readFileSync(path.join(data, "chats", chat + ".json"), "utf8"),
      bytes,
      state + " mutated " + chat,
    );
    assert.equal(await page.$(".rl"), null, "ordinary session should not open a custom view");
  }
  assert.equal(fs.readFileSync(override, "utf8"), custom);
  assert.deepEqual(forbidden, []);
  console.log(state + " · native Teach and Practice reopened, unchanged, no inference");
}
try {
  fs.mkdirSync(path.join(data, "chats"), { recursive: true });
  fs.mkdirSync(snapshots, { recursive: true });
  fs.writeFileSync(auth, "{}");
  fs.mkdirSync(path.dirname(override), { recursive: true });
  fs.writeFileSync(override, custom);
  const usage = {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
  const at = "2026-12-01T00:00:00.000Z";
  for (const kind of ["teach", "practice"]) {
    const chat = "chat_rl_" + kind;
    const bytes = JSON.stringify({
      version: 1,
      id: chat,
      kind,
      title: "Synthetic " + kind,
      createdAt: at,
      updatedAt: at,
      tree: { nodes: [], edges: [], version: 1 },
      messages: [
        { id: "u", role: "user", content: "Synthetic lesson", timestamp: 1 },
        {
          id: "a",
          role: "assistant",
          api: "openai-completions",
          provider: "custom",
          model: "synthetic",
          usage,
          stopReason: "stop",
          timestamp: 2,
          content: [{ type: "text", text: "Saved answer for " + chat }],
        },
      ],
    });
    fs.writeFileSync(path.join(data, "chats", chat + ".json"), bytes);
    sessions.set(chat, bytes);
  }
  await start();
  browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    userDataDir: path.join(home, "browser"),
    env,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run", "--disable-default-apps"],
  });
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 850 });
  page.setDefaultTimeout(16000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin) return request.abort();
    if (
      request.method() === "POST" &&
      /^\/api\/(?:chat|stt|chats\/[^/]+\/side-chats)(?:\/|$)/.test(url.pathname)
    ) {
      forbidden.push(url.pathname);
      return request.abort();
    }
    return request.continue();
  });
  page.on("response", (response) => {
    if (response.url().endsWith("/api/plugins/research-learning/call")) {
      calls.push(response.text().catch(() => ""));
    }
  });
  await native("Absent");
  await expectStatus(undefined);
  fs.mkdirSync(installed, { recursive: true });
  if (process.env.LH_PLUGIN_ZIP)
    execFileSync("unzip", ["-q", path.resolve(process.env.LH_PLUGIN_ZIP), "-d", path.join(installed, "dist")]);
  else fs.cpSync(plugin, path.join(installed, "dist"), { recursive: true });
  await api("", "PUT", { enabled: true });
  await api("", "POST", { action: "refresh" });
  await expectStatus("disabled");
  await native("Installed and disabled");
  await api("/session-notes", "PUT", { enabled: true });
  await api("/" + id, "PUT", { enabled: true });
  await expectStatus("active");
  await native("Enabled with Session Notes");
  const today = "/plugins/" + id + "/today";
  await goto(today);
  await page.waitForSelector(".rl", { visible: true });
  await page.waitForFunction(() => document.querySelector(".rl")?.innerText.includes("Learn"));
  await screenshot("today");
  if (process.env.LH_DESKTOP_SMOKE === "1") await desktop(today);
  await page.setViewport({ width: 430, height: 800 });
  await delay(500);
  if (await page.$('[aria-label="Close sidebar"]')) await page.click('[aria-label="Close sidebar"]');
  await page.waitForFunction(() => document.querySelector(".rl")?.clientWidth > 350);
  await screenshot("narrow");
  assert.ok(await page.$eval(".rl", (el) => el.scrollWidth <= el.clientWidth + 2), "narrow view overflows");
  await page.setViewport({ width: 1280, height: 850 });
  const answer = '.rl textarea[name="answer"]';
  await delay(500);
  for (const name of ["Build", "Discover", "Journal", "Progress", "Today"]) {
    await click(name);
    await page.waitForFunction(
      (name) => document.querySelector(".rl nav [aria-current]")?.innerText === name,
      {},
      name,
    );
    await screenshot(name.toLowerCase());
  }
  await click("Learn");
  await page.waitForSelector(answer, { visible: true });
  await screenshot("learn");
  assert.equal(await page.$$(".rl textarea[name=answer]").then((fields) => fields.length), 1);
  assert.doesNotMatch(await page.$eval(".rl", (e) => e.innerText), /Just tell me|Hint/);
  await click("Pause");
  await click("Practice");
  await page.waitForSelector(answer, { visible: true });
  await screenshot("practice");
  await click("Skip");
  await click("Assess");
  await click("Start assessment");
  await page.waitForSelector(answer, { visible: true });
  await screenshot("exam");
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/" + id + "/call") && r.request().postData()?.includes("314159") && r.ok(),
  );
  await page.type(answer, "314159");
  await saved;
  const inspect = async () => {
    privateKeys(
      await page.evaluate(
        () =>
          document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage),
      ),
    );
    for (const body of await Promise.all(calls)) privateKeys(body);
    assert.deepEqual(forbidden, []);
  };
  await inspect();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction((sel) => document.querySelector(sel)?.value === "314159", {}, answer);
  await page.goto("about:blank");
  await stopOwnedSmokeServer(server);
  server = undefined;
  await start();
  await goto(today);
  await page.waitForFunction((sel) => document.querySelector(sel)?.value === "314159", {}, answer);
  await expectStatus("active");
  assert.doesNotMatch(await page.$eval(".rl", (e) => e.innerText), /Just tell me|Hint|Read explanation/);
  await click("Next");
  await page.waitForFunction((sel) => document.querySelector(sel)?.value === "", {}, answer);
  await page.type(answer, "123");
  await inspect();
  await click("Submit");
  await click("Grade");
  await page.waitForFunction(() => document.querySelector(".rl")?.innerText.includes("fail"));
  await screenshot("results");
  console.log(
    "Assessment · keyboard, narrow viewport, autosave, reload, withheld hints and solutions, submission and grading",
  );
  await click("Progress");
  await screenshot("progress");
  if (process.env.LH_RUNNER_LIVE === "1") {
    await click("Settings");
    const checkbox = await page.waitForFunction(() =>
      [...document.querySelectorAll(".rl label")]
        .find((l) => l.innerText.includes("Docker"))
        ?.querySelector('input[type="checkbox"]'),
    );
    await checkbox.asElement().click();
    const saved = page.waitForResponse(
      (r) => r.url().endsWith("/" + id + "/call") && r.request().postData()?.includes('"settings"') && r.ok(),
    );
    await click("Save preferences");
    await saved;
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll(".rl label")]
          .find((l) => l.innerText.includes("Docker"))
          ?.querySelector('input[type="checkbox"]')?.checked === true,
    );
  }
  await click("Build");
  await page.waitForSelector(".rl [name=plan]");
  await page.type(
    ".rl [name=plan]",
    "Compare analytic and finite differences before each update. Test scaling separately.",
  );
  const { solutions } = await import("../../../tools/research-runner/references.ts");
  await page.focus(".rl [name=code]");
  await page.keyboard.sendCharacter(solutions.loss);
  await click("Commit revision");
  await page.waitForFunction(() => document.querySelector(".rl")?.innerText.includes("Revision 1"));
  if (process.env.LH_RUNNER_LIVE === "1") {
    await click("Run committed code");
    await page.waitForFunction(() => document.querySelector(".rl")?.innerText.includes("cases passed"), {
      timeout: 30000,
    });
  }
  await screenshot("build");
  await click("Discover");
  await page.waitForSelector(".rl [name=assumptions]");
  const fill = async (values) => {
    for (const [key, text] of Object.entries(values)) {
      await page.focus('.rl [name="' + key + '"]');
      await page.keyboard.sendCharacter(text);
    }
  };
  await fill({
    assumptions: "Quadratic loss",
    priorKnowledge: "One feature",
    mechanism: "Larger curvature",
    alternativeOrReason: "Larger observation noise",
    prediction: "The larger step diverges",
    confidence: "85",
    intervention: "Scale inputs tenfold",
    controls: "Same targets and initialization",
    falsification: "Loss decreases for both rates",
    baseline: "Unscaled inputs",
    dataset: "Scalar v1",
    seed: "37",
    codeRevision: "1",
  });
  await click("Freeze prediction");
  await page.waitForSelector(".rl [name=outcome]");
  assert.ok(!(await page.content()).includes(units[0].reference));
  await fill({
    outcome: "Negative",
    results: "Loss increased at the larger rate",
    alternativeExplanation: "Rounding near optimum",
    reflection: "Scale matters",
    nextQuestion: "Does normalization restore the original bound?",
  });
  await click("Record results");
  await page.waitForFunction(() => document.querySelector(".rl")?.innerText.includes("Compare mechanisms"));
  await screenshot("journal");
  await page.reload({ waitUntil: "domcontentloaded" });
  await click("Journal");
  await page.waitForFunction(() =>
    document.querySelector(".rl")?.innerText.includes("The larger step diverges"),
  );
  console.log("Projects · committed source, frozen prediction, result-dependent comparison, journal recovery");
  await api("/" + id, "PUT", { enabled: false });
  await expectStatus("disabled");
  await native("Disabled after use");
  fs.renameSync(installed, path.join(home, "removed"));
  await api("", "POST", { action: "refresh" });
  await page.goto("about:blank");
  await stopOwnedSmokeServer(server);
  server = undefined;
  await start();
  await native("Removed");
  await expectStatus(undefined);
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(logs.slice(-3000));
  if (page) console.error(await page.evaluate(() => document.body.innerText.slice(0, 1800)).catch(() => ""));
  throw error;
} finally {
  try {
    await browser?.close();
  } finally {
    if (server?.pid) await stopOwnedSmokeServer(server);
    fs.rmSync(home, { recursive: true, force: true });
  }
}
