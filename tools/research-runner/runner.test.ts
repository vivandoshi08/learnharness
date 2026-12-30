import { test } from "node:test";
import assert from "node:assert/strict";
import { run, briefs, revision, recover } from "./index.ts";
import { verify, exercises } from "./exercises.ts";
import { solutions } from "./references.ts";
import { execFileSync } from "node:child_process";

test("reject unknown templates, files, paths, empty and oversized submissions before spawning", async () => {
  for (const id of ["__proto__", "constructor", "../loss", "/tmp/test.py", "loss; id", "unknown"]) {
    assert.equal((await run(id, "def solve(case): return 0")).status, "error");
  }
  for (const source of [
    " ",
    "\0",
    "x".repeat(65537),
    { path: "/tmp/test.py" },
    { link: "answer.py" },
    ["python"],
  ]) {
    assert.equal((await run("loss", source as string)).status, "error");
  }
  assert.equal((await run("loss", "test", AbortSignal.abort())).status, "error");
});
test("public specifications cover each family, comparison rejects forged or non-finite data", () => {
  assert.equal(Object.keys(exercises).length, 7);
  for (const [id, exercise] of Object.entries(exercises)) {
    assert.match(briefs[id]!, /solve\(case\)/);
    assert.ok(exercise.cases.length >= 2);
    assert.ok(solutions[id]);
    assert.equal(verify(id, [true]), false);
    assert.equal(
      verify(
        id,
        exercise.cases.map(() => [Infinity]),
      ),
      false,
    );
    assert.equal(
      verify(
        id,
        exercise.cases.map(() => "pass"),
      ),
      false,
    );
  }
});
test("no local Docker endpoint means no execution", async () => {
  const before = process.env.DOCKER_HOST;
  try {
    process.env.DOCKER_HOST = "tcp://127.0.0.1:12345";
    assert.equal((await run("loss", "raise SystemExit(0)")).status, "unavailable");
  } finally {
    if (before === undefined) delete process.env.DOCKER_HOST;
    else process.env.DOCKER_HOST = before;
  }
});

const live = { skip: process.env.LH_RUNNER_LIVE !== "1" };
test("all reference programs pass and mutations fail in disposable sandboxes", live, async () => {
  for (const [id, source] of Object.entries(solutions)) {
    const result = await run(id, source);
    assert.equal(result.revision, revision);
    assert.equal(result.status, "pass", id + " " + result.output);
    assert.equal((await run(id, source + "\ndef solve(case): return 0")).status, "fail");
  }
});
test("network, host files, writes, environment and runaway tasks are isolated", live, async () => {
  const source = `
import os, socket
assert os.getuid() == 65534
assert 'LH_RUNNER_LIVE' not in os.environ
assert not os.path.exists('/var/run/docker.sock')
assert not os.path.exists('/workspace/package.json')
assert not os.path.exists('/Users')
assert len(open('/proc/net/route').read().splitlines()) == 1
try:
    socket.create_connection(('192.0.2.1',80),0.2)
except OSError: pass
else: raise AssertionError
try:
    open('/usr/hack','w')
except OSError: pass
else: raise AssertionError
with open('/tmp/scratch','w') as f: f.write('temporary')
`;
  assert.equal((await run("loss", source + solutions.loss)).status, "pass");
  for (const code of ["print('x'*80000)", "x = bytearray(200_000_000)", "while True: pass", "print('pass')"]) {
    const result = await run("loss", code);
    assert.equal(result.status, "fail", result.output);
    assert.ok(result.output.length < 4096);
  }
  assert.equal((await run("loss", "import time; time.sleep(60)", AbortSignal.timeout(600))).status, "error");
  await recover();
  const leftovers = execFileSync(
    "docker",
    ["ps", "-aq", "--filter", "label=org.learnharness.research-runner=v1"],
    { encoding: "utf8" },
  );
  assert.equal(leftovers.trim(), "");
});

test("startup cleanup is scoped to stale named containers", live, async () => {
  const name = "lh-research-1000000000000-" + crypto.randomUUID();
  const { setup } = await import("./index.ts");
  const cid = execFileSync(
    "docker",
    [
      "create",
      "--network=none",
      "--name",
      name,
      "--label",
      "org.learnharness.research-runner=v1",
      setup.split(" ").at(-1)!,
      "python",
      "-V",
    ],
    { encoding: "utf8" },
  ).trim();
  try {
    await recover();
    assert.equal(
      execFileSync("docker", ["ps", "-aq", "--filter", "id=" + cid], { encoding: "utf8" }).trim(),
      "",
    );
  } finally {
    if (execFileSync("docker", ["ps", "-aq", "--filter", "id=" + cid], { encoding: "utf8" }).trim())
      execFileSync("docker", ["rm", cid]);
  }
});

test("second independent family checks a different task in every project", live, async () => {
  const { advancedSolutions } = await import("./references.ts");
  const { advancedBriefs } = await import("./index.ts");
  assert.deepEqual(Object.keys(advancedBriefs).sort(), Object.keys(briefs).sort());
  for (const [id, source] of Object.entries(advancedSolutions)) {
    assert.notEqual(advancedBriefs[id], briefs[id]);
    const result = await run(id, source, undefined, true);
    assert.equal(result.status, "pass", id + " " + result.output);
    assert.equal((await run(id, solutions[id]!, undefined, true)).status, "fail");
  }
});
test(
  "submission cannot impersonate infrastructure failure or expose a case through exception names",
  live,
  async () => {
    for (const source of ["import os; os._exit(78)", 'raise type("SecretError",(Exception,),{})()']) {
      const result = await run("loss", source);
      assert.equal(result.status, "fail");
      assert.ok(!result.output.includes("Secret"));
    }
  },
);

test("resetting the worker alarm does not disable the PID 1 supervisor", live, async () => {
  const result = await run("loss", "import signal,time; signal.alarm(0); time.sleep(60)");
  assert.equal(result.status, "fail", result.output);
  assert.notEqual(result.output, "Wall time limit reached", "host deadline fired before supervisor");
});

test("the public loss example is correct without revealing placement answers", () => {
  const example = /Example x=(\[.*?\]), y=(\[.*?\]), w=(.*?), rate=(.*?), steps=(\d+) yields (\[.*?\])\./.exec(
    briefs.loss!,
  )!;
  const input = {
    x: JSON.parse(example[1]!),
    y: JSON.parse(example[2]!),
    w: Number(example[3]),
    rate: Number(example[4]),
    steps: Number(example[5]),
  };
  assert.notDeepEqual(input.x, [1, 2]);
  assert.deepEqual(input, exercises.loss!.cases.at(-1));
  assert.equal(exercises.loss!.check(input as never, JSON.parse(example[6]!)), true);
});
