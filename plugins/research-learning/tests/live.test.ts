import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import type {
  PluginBackendContext,
  PluginFrontendContext,
  PluginNotification,
  PluginWriteScope,
} from "learnharness-plugin-api";
import { activate, type Snapshot } from "../src/backend.ts";
import { follow } from "../src/live.ts";

function browser(t: TestContext, refresh: (revision?: number) => Promise<void>) {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  Object.assign(globalThis, { document: doc, window: win });
  const mount = new AbortController();
  t.after(() => {
    mount.abort();
    Reflect.deleteProperty(globalThis, "document");
    Reflect.deleteProperty(globalThis, "window");
  });
  let notify: ((event: PluginNotification) => void) | undefined;
  let reconnect: (() => void) | undefined;
  const ctx: Pick<PluginFrontendContext, "onNotification" | "onResync"> = {
    onNotification(listener) {
      notify = listener;
      return () => (notify = undefined);
    },
    onResync(listener) {
      reconnect = listener;
      return () => (reconnect = undefined);
    },
  };
  follow(ctx as PluginFrontendContext, mount.signal, refresh);
  return {
    doc,
    win,
    change: (revision: unknown, topic = "changed") =>
      notify?.({ pluginId: "research-learning", topic, data: { revision } }),
    reconnect: () => reconnect?.(),
    stop() {
      mount.abort();
      assert.equal(notify, undefined);
      assert.equal(reconnect, undefined);
    },
  };
}

test("coalesces same-turn notifications and queues the latest revision during a read", async (t) => {
  const calls: (number | undefined)[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const b = browser(t, async (revision) => {
    calls.push(revision);
    await gate;
  });
  b.change(100, "other");
  b.change(3);
  b.change(1);
  await setImmediate();
  b.change(5);
  b.change(4);
  b.change(5);
  await setImmediate();
  assert.deepEqual(calls, [3]);
  release();
  await setImmediate();
  assert.deepEqual(calls, [3, 5]);
});

test("resync, visibility, focus and page restoration force authoritative reads", async (t) => {
  const calls: (number | undefined)[] = [];
  const b = browser(t, async (revision) => {
    calls.push(revision);
  });
  b.change(7);
  b.reconnect();
  b.change(8);
  await setImmediate();
  b.doc.hidden = true;
  b.doc.dispatchEvent(new Event("visibilitychange"));
  await setImmediate();
  assert.deepEqual(calls, [undefined]);
  b.doc.hidden = false;
  b.doc.dispatchEvent(new Event("visibilitychange"));
  await setImmediate();
  b.win.dispatchEvent(new Event("focus"));
  await setImmediate();
  b.win.dispatchEvent(new Event("pageshow"));
  await setImmediate();
  assert.deepEqual(calls, [undefined, undefined, undefined, undefined]);
  b.change(9);
  b.stop();
  b.win.dispatchEvent(new Event("focus"));
  await setImmediate();
  assert.equal(calls.length, 4);
});

test("unmount during a read drops queued changes and removes both subscriptions", async (t) => {
  const calls: (number | undefined)[] = [];
  const b = browser(t, async (revision) => {
    calls.push(revision);
    b.change(2);
    b.stop();
  });
  b.change(1);
  await setImmediate();
  assert.deepEqual(calls, [1]);
});

test("only committed revisions are broadcast, including coaching and runner updates", async (t) => {
  // Force unavailable isolation, even if a local Docker daemon is running.
  const endpoint = process.env.DOCKER_HOST;
  process.env.DOCKER_HOST = "disabled";
  const lifetime = new AbortController();
  t.after(() => {
    lifetime.abort();
    if (endpoint === undefined) delete process.env.DOCKER_HOST;
    else process.env.DOCKER_HOST = endpoint;
  });
  const files = new Map<string, string>();
  const events: unknown[] = [];
  let call!: (input: unknown) => Promise<Snapshot>;
  activate({
    signal: lifetime.signal,
    registerSessionKind() {},
    handle: (_name: string, callback: typeof call) => (call = callback),
    storage: {
      async withWriteScope(fn: (scope: Partial<PluginWriteScope>) => unknown) {
        return fn({
          readText: (key) => files.get(key),
          replaceText: (key, value) => files.set(key, value),
        });
      },
    },
    events: {
      emit(topic: string, data: unknown) {
        events.push({ topic, data });
      },
    },
  } as unknown as PluginBackendContext);
  await call({ op: "support", revision: 0, help: "3" });
  await call({ op: "practice", revision: 1 });
  const entry = await call({ op: "draft", revision: 2, answer: "private draft" });
  await assert.rejects(call({ op: "skip", revision: 2 }), /profile changed/);
  await call({ op: "coach", preview: entry.task!.preview, budget: 0, revision: 3 });
  await call({ op: "skip", revision: 5 });
  await call({ op: "settings", revision: 6, runner: true, zone: "UTC", offsets: "1" });
  await call({ op: "commit", revision: 7, plan: "private plan", code: "# synthetic" });
  const result = await call({ op: "run", revision: 8 });
  assert.equal(result.view!.projects[0]!.history[0]!.result?.status, "unavailable");
  assert.deepEqual(
    events,
    [1, 2, 4, 5, 6, 7, 8, 9].map((revision) => ({ topic: "changed", data: { revision } })),
  );
});
