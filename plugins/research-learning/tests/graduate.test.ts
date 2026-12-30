import test from "node:test";
import assert from "node:assert/strict";
import type { PluginBackendContext, PluginStorage } from "learnharness-plugin-api";
import { activate, type Snapshot } from "../src/backend.ts";
import { transact } from "../src/storage.ts";
import { units } from "../src/curricula.ts";
import { solutions, advancedSolutions } from "../../../tools/research-runner/references.ts";

test(
  "two spaced project families, theory exams and an integrative final through the SDK",
  { skip: process.env.LH_RUNNER_LIVE !== "1" },
  async (t) => {
    const files = new Map<string, string>();
    const unexpected = () => {
      throw Error("Unexpected call");
    };
    const storage: PluginStorage = {
      async withWriteScope(write) {
        return write({
          readText: (k) => files.get(k),
          replaceText: (k, v) => files.set(k, v),
          readJsonl: unexpected,
          appendJsonl: unexpected,
          replaceJsonl: unexpected,
        });
      },
    };
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-01T00:00:00Z") });
    let handler: (input: unknown) => Promise<Snapshot>;
    const stop = activate({
      storage,
      signal: new AbortController().signal,
      registerSessionKind() {},
      handle(_: string, f: typeof handler) {
        handler = f;
      },
      events: { emit() {} },
    } as unknown as PluginBackendContext);
    t.after(stop);
    let view = await handler!({ op: "read" });
    const send = async (op: string, args = {}) => {
      view = await handler({ op, revision: view.revision, ...args });
    };
    async function exam(op: string) {
      await send(op);
      const items = await transact(storage, (s) => s.task!.items, false);
      for (const [i, item] of items.entries()) {
        assert.equal(view.task?.question, item.question);
        assert.ok(!view.view);
        await send(i + 1 === items.length ? "submit" : "next", { answer: item.answer, confidence: "90" });
      }
      await send("grade");
    }
    await send("settings", {
      runner: true,
      zone: "UTC",
      policy: "Socratic",
      recommend: true,
      offsets: "1,3,7,14,30",
    });
    for (const u of units.slice(0, 7)) {
      await send("focus", { id: u.id });
      await send("learn");
      for (const item of u.diagnostic) await send("answer", { answer: item.answer });
      for (const advanced of [false, true]) {
        if (advanced) t.mock.timers.tick(25 * 3600000);
        await send("commit", {
          plan: "Implement and check independent invariants.",
          code: (advanced ? advancedSolutions : solutions)[u.id],
        });
        await send("run", { advanced });
        const r = view.view!.projects.find((x) => x.id === u.id)!.history.at(-1)!.result!;
        assert.equal(r.status, "pass", u.id + " " + r.output);
        await exam("exam");
      }
      const skill = view.view!.map.find((x) => x.id === u.id)!;
      assert.equal(skill.ready, true, u.id);
      assert.equal(skill.buildReady, true, u.id);
    }
    await exam("final");
    assert.match(view.view!.feedback, /Course target demonstrated/);
  },
);
