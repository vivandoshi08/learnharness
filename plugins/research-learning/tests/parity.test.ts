import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import { build } from "esbuild";
import { register } from "tsx/esm/api";
import { prompts } from "../src/policy.ts";

const root = resolve(import.meta.dirname, "../../..");
const research = "research-learning",
  notes = "session-notes";

// Build the actual entry points under the temporary profile. This also runs on a
// clean checkout before dist exists, without replacing an installed development build.
async function bundle(name: string, output: string) {
  const source = join(root, "plugins", name);
  mkdirSync(output, { recursive: true });
  for (const file of ["manifest.json", "src/styles.css"])
    cpSync(join(source, file), join(output, file.split("/").at(-1)!));
  const common = { absWorkingDir: source, bundle: true, target: "es2022", minify: true };
  await build({
    ...common,
    entryPoints: ["src/backend.ts"],
    platform: "node",
    format: "cjs",
    outfile: join(output, "backend.cjs"),
  });
  await build({
    ...common,
    entryPoints: ["src/main.ts"],
    platform: "browser",
    format: "esm",
    outfile: join(output, "main.js"),
  });
}

test("community lifecycle leaves native teaching and practice unchanged and scopes opt-in prompts", async (t) => {
  const scratch = mkdtempSync(join(tmpdir(), "lh-parity-"));
  const data = join(scratch, "data"),
    directory = join(data, "plugins"),
    core = join(scratch, "core");
  const installed = join(directory, research);
  const env = { LH_DATA_DIR: process.env.LH_DATA_DIR, LH_AUTH_FILE: process.env.LH_AUTH_FILE };
  const originalFetch = globalThis.fetch;
  const cwd = process.cwd();
  process.chdir(root);
  let external = 0;
  globalThis.fetch = async () => {
    external++;
    throw Error("Unexpected network request");
  };
  process.env.LH_DATA_DIR = data;
  process.env.LH_AUTH_FILE = join(scratch, "auth.json");
  const loader = register({ namespace: "lh-parity", tsconfig: join(root, "tsconfig.json") });
  t.after(async () => {
    await loader.unregister();
    process.chdir(cwd);
    globalThis.fetch = originalFetch;
    for (const [key, v] of Object.entries(env))
      if (v === undefined) delete process.env[key];
      else process.env[key] = v;
    rmSync(scratch, { recursive: true, force: true });
  });
  mkdirSync(directory, { recursive: true });
  await bundle(notes, join(core, notes));
  // Resolve from the checkout after setting isolated paths. These imports belong to
  // the integration harness only. Neither shipped entry point imports host modules.
  const hostModule = (name: string) => loader.import("../../../src/" + name + ".ts", import.meta.url);
  const { createPluginHost } = await hostModule("server/plugin-host");
  const { chatStore } = await hostModule("store/chats");
  const { jobStore } = await hostModule("store/jobs");
  const { createProberAgent, createTeacherAgent, createPracticeAgent } =
    await hostModule("agent/teacher-agent");
  const { projectView } = await hostModule("core/view");
  const { activeProblemOf, danglingQuestionOf, modelSolutionForConclude } =
    await hostModule("core/native-messages");
  const override = "Learner override · ask for a prediction";
  const switches = { "system-prompt.md": true, "practice/10-doctrine.md": true };
  for (const file of Object.keys(switches)) {
    const destination = join(data, "prompts", file);
    mkdirSync(resolve(destination, ".."), { recursive: true });
    writeFileSync(destination, override);
  }
  let inference = 0;
  const denied = () => {
    inference++;
    throw Error("Unrequested inference or background work");
  };
  const service = new Proxy(
    { dispose: async () => {} },
    {
      get(target, key) {
        return key === "dispose" ? target.dispose : denied;
      },
    },
  );
  const host = createPluginHost({
    directory,
    appVersion: "0.9.3",
    core: { directory: core, dataDirectory: join(data, "core-plugin-data"), ids: [notes] },
    createServices: () => ({
      inference: service,
      agents: service,
      workers: service,
      createBackgroundTool: denied,
      learning: { getSession: (id: string) => chatStore.getChat(id) },
    }),
  });
  try {
    await host.initialize();
    await host.setCommunityEnabled(true);
    await host.setEnabled(notes, true);
    assert.equal(host.list()[0]?.status, "active", JSON.stringify(host.list()));
    const summary = () => host.list().find((x: { id: string }) => x.id === research);
    assert.equal(summary(), undefined);
    const saved = new Map<string, string>();
    const phases = ["prober", "teacher", "practice"] as const;
    type Phase = (typeof phases)[number];
    const native = (phase: Phase) => (phase === "practice" ? "practice" : undefined);
    const kindIds = {
      prober: research + ":socratic",
      teacher: research + ":socratic",
      practice: research + ":reconstruction",
    };
    // Keep all message content, tool schemas and prompts; normalize only volatile metadata.
    const stable = (value: unknown) =>
      JSON.parse(JSON.stringify(value, (key, v) => (key === "timestamp" ? 0 : v)));
    async function trace(phase: Phase, optIn = false) {
      const kind = optIn ? kindIds[phase] : native(phase);
      const session = optIn ? host.resolveSessionKind(kind) : undefined;
      if (optIn) assert.equal(session.status, "available");
      const definition = session?.definition;
      const chat = chatStore.createChat(
        "Synthetic transfer",
        kind,
        definition ? { shape: definition.shape, recordKindId: definition.record } : undefined,
      );
      const provider = createFauxCore({ api: "faux:research-parity" });
      let request = "",
        tools: string[] = [];
      provider.setResponses([
        (context) => {
          request = JSON.stringify(stable(context.messages));
          tools = context.messages.flatMap((m) =>
            m.role === "system" ? (m.toolsAdded ?? []).map((x) => x.name) : [],
          );
          if (phase === "prober")
            return fauxAssistantMessage(
              [
                fauxToolCall(
                  "probe",
                  {
                    question: "What does a secant approach as the horizontal gap shrinks at a smooth point?",
                    options: [
                      { label: "The tangent", value: "a" },
                      { label: "Always a horizontal line", value: "b" },
                    ],
                    correctAnswer: "a",
                    explanation: "The secant slope tends toward the derivative.",
                  },
                  { id: "probe-1" },
                ),
              ],
              { stopReason: "toolUse" },
            );
          return phase === "practice"
            ? fauxAssistantMessage(
                [
                  fauxToolCall(
                    "problem",
                    {
                      statement: "Find the derivative of x².",
                      mode: "recall",
                      modelSolution: "2x",
                    },
                    { id: "problem-1" },
                  ),
                ],
                { stopReason: "toolUse" },
              )
            : fauxAssistantMessage("What would change if every input doubled?");
        },
      ]);
      const ctx = { chatId: chat.id, chatStore, jobStore, spawn: denied, searchAvailable: () => false };
      const opts = {
        chatId: chat.id,
        pluginContributions: host.agentContributions,
        sessionKind: definition,
        promptSwitches: switches,
        toolToggles: { pdf: false },
        engine: { model: provider.getModel(), streamFn: provider.streamSimple },
      };
      const agent = { prober: createProberAgent, teacher: createTeacherAgent, practice: createPracticeAgent }[
        phase
      ](ctx, opts);
      const clock = t.mock.method(performance, "now", () => 100);
      const date = t.mock.method(Date, "now", () => Date.parse("2026-01-01T00:00:00Z"));
      try {
        await agent.prompt("I want to understand rates of change.");
        assert.equal(provider.state.callCount, 1);
        const expected = { prober: "probe_done", teacher: "plan_init", practice: "conclude" }[phase];
        assert.ok(tools.includes(expected), phase + " missing " + expected);
        assert.ok(!tools.includes("pdf"));
        for (const p of phases) assert.equal(request.includes(prompts[p]), optIn && phase === p);
        assert.equal(request.includes(override), !optIn || phase !== "practice");
        // As in chat-handler, never save an unsent probe acknowledgement as a learner answer.
        const messages = agent.state.messages
          .filter(
            (m: { role: string; toolName?: string; details?: unknown }) =>
              m.role !== "system" &&
              !(m.role === "toolResult" && m.toolName === "probe" && m.details === null),
          )
          .map((m: object, i: number) => ({ ...m, id: "turn-" + i }));
        chatStore.saveMessages(chat.id, messages);
        const read = chatStore.getChat(chat.id);
        if (phase === "prober") assert.ok(danglingQuestionOf(read.messages), JSON.stringify(read.messages));
        const turn = { request, messages: stable(read.messages), view: stable(projectView(read.messages)) };
        if (phase === "practice") {
          assert.ok(activeProblemOf(read.messages));
          provider.setResponses([
            (context) => {
              request = JSON.stringify(stable(context.messages));
              return fauxAssistantMessage(
                [
                  fauxToolCall(
                    "conclude",
                    {
                      outcome: "solved",
                      verdict: "Chain rule applied correctly.",
                      rung: null,
                      missClass: null,
                      retest: false,
                    },
                    { id: "conclusion-1" },
                  ),
                ],
                { stopReason: "toolUse" },
              );
            },
            fauxAssistantMessage("Try a new family next."),
          ]);
          const resumed = createPracticeAgent(ctx, { ...opts, messages: read.messages });
          await resumed.prompt("2x");
          assert.equal(provider.state.callCount, 3);
          chatStore.saveMessages(
            chat.id,
            resumed.state.messages
              .filter((m: { role: string }) => m.role !== "system")
              .map((m: object, i: number) => ({ ...m, id: "turn-" + i })),
          );
          const completed = chatStore.getChat(chat.id);
          assert.ok(!activeProblemOf(completed.messages));
          assert.equal(modelSolutionForConclude(completed.messages, "conclusion-1"), "2x");
        }
        const final = chatStore.getChat(chat.id);
        if (!optIn) saved.set(chat.id, JSON.stringify(final.messages));
        return { turn, request, messages: stable(final.messages), view: stable(projectView(final.messages)) };
      } finally {
        clock.mock.restore();
        date.mock.restore();
      }
    }
    async function ordinary() {
      return [await trace("prober"), await trace("teacher"), await trace("practice")];
    }
    const baseline = await ordinary();
    const sessionId = saved.keys().next().value!;
    await host.call(notes, "save-note", { sessionId, text: "A persistent note", expected: null });
    await bundle(research, join(installed, "dist"));
    await host.refresh();
    assert.equal(summary().enabled, false);
    assert.deepEqual(await ordinary(), baseline);
    await host.setEnabled(research, true);
    assert.equal(summary().status, "active", summary().error);
    assert.equal(inference, 0);
    assert.equal(external, 0);
    assert.deepEqual(await ordinary(), baseline);
    for (const phase of phases) await trace(phase, true);
    const initial = await host.call(research, "study", { op: "read" });
    const started = await host.call(research, "study", { op: "learn", revision: initial.revision });
    assert.equal(started.task.stage, "placement");
    await host.setEnabled(research, false);
    assert.notEqual(host.resolveSessionKind(kindIds.teacher).status, "available");
    assert.deepEqual(await ordinary(), baseline);
    await host.setEnabled(research, true);
    assert.deepEqual((await host.call(research, "study", { op: "read" })).task, started.task);
    await host.setEnabled(research, false);
    rmSync(installed, { recursive: true });
    await host.refresh();
    assert.notEqual(host.resolveSessionKind(kindIds.teacher).status, "available");
    assert.deepEqual(await ordinary(), baseline);
    for (const [id, original] of saved)
      assert.equal(JSON.stringify(chatStore.getChat(id).messages), original);
    assert.equal((await host.call(notes, "read-note", { sessionId })).text, "A persistent note");
    assert.equal(inference, 0);
    assert.equal(external, 0);
  } finally {
    await host.dispose();
  }
});
