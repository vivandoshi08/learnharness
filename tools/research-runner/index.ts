// Only this module can construct a sandbox. Never interpret submitted text on the host.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { exercises, verify, advanced } from "./exercises.ts";
export { briefs, advancedBriefs } from "./exercises.ts";

const image = "python@sha256:e7eb637a371cde6969075753238611dfda78dc9eeea4b5790708ebf4f1addee7";
export const setup = "docker pull " + image;
export const revision = "python-cpu-v1.1.0";
const label = "org.learnharness.research-runner=v1";
const deadline = 10_000;
const outputLimit = 32768;
export type RunResult = {
  status: "pass" | "fail" | "unavailable" | "error";
  output: string;
  durationMs: number;
  revision: string;
};

// This bootstrap contains no checker or answer data. Verify effective constraints before
// reading the untrusted submission. An in-container deadline survives a host crash.
const bootstrap = String.raw`
import os, sys, subprocess, socket, resource
try:
    status = dict(line.split(":",1) for line in open("/proc/self/status"))
    assert not any(value and key.lower().endswith("_proxy") for key,value in os.environ.items())
    assert os.getuid() == os.getgid() == 65534
    assert int(status["CapEff"]) == 0 and int(status["NoNewPrivs"]) == 1
    assert int(status["Seccomp"]) == 2
    assert os.statvfs("/").f_flag & os.ST_RDONLY
    assert all(n=="lo" or not int(open("/sys/class/net/"+n+"/flags").read(),16)&1 for _,n in socket.if_nameindex())
    assert not os.path.exists("/var/run/docker.sock")
    assert int(open("/sys/fs/cgroup/pids.max").read()) <= 16
    assert int(open("/sys/fs/cgroup/memory.max").read()) <= 134217728
    quota, period = map(int,open("/sys/fs/cgroup/cpu.max").read().split())
    assert 0 < quota <= period
    resource.setrlimit(resource.RLIMIT_CPU,(4,4))
except Exception:
    sys.exit(78)
print("ready",file=sys.stderr,flush=True)
# PID 1 remains a supervisor even if a student resets signals and forks.
worker = r"""
import json,sys
request = json.load(sys.stdin)
scope = {"__name__":"submission"}
try:
    exec(compile(request["source"], "submission.py", "exec"),scope)
    print(json.dumps([scope["solve"](case) for case in request["cases"]],allow_nan=False))
except Exception as error:
    print(type(error).__name__,file=sys.stderr)
    sys.exit(1)
"""
try:
    completed = subprocess.run([sys.executable,"-I","-B","-c",worker],timeout=8)
    sys.exit(0 if completed.returncode==0 else 1)
except subprocess.TimeoutExpired:
    sys.exit(1)
`;

type CommandResult = { code: number | null; stdout: string; stderr: string; reason?: string };
function docker(args: string[], input = "", signal?: AbortSignal, timeout = 4000): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn("docker", args, { shell: false, windowsHide: true, stdio: "pipe" });
    let size = 0,
      stdout = "",
      stderr = "",
      reason: string | undefined;
    const stop = (message: string) => {
      reason ??= message;
      child.kill("SIGKILL");
    };
    const cancel = () => stop("Cancelled");
    const timer = setTimeout(() => stop("Wall time limit reached"), timeout);
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) cancel();
    child.on("error", () => {
      reason = "Docker CLI unavailable";
    });
    child.stdin.on("error", () => {}); // Docker may reject before accepting stdin.
    child.stdin.end(input);
    for (const stream of [child.stdout, child.stderr]) {
      stream.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > outputLimit) return stop("Output limit reached");
        if (stream === child.stdout) stdout += chunk.toString();
        else stderr += chunk.toString();
      });
    }
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      resolve({ code, stdout, stderr, reason });
    });
  });
}

async function localEngine(): Promise<string | undefined> {
  if (process.env.DOCKER_HOST)
    return process.env.DOCKER_HOST.startsWith("unix:///") && !process.env.DOCKER_CONTEXT
      ? process.env.DOCKER_HOST
      : undefined;
  const endpoint = await docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
  return endpoint.code === 0 && endpoint.stdout.trim().startsWith("unix:///")
    ? endpoint.stdout.trim()
    : undefined;
}

/** Delete only runner containers older than any supported run, even across app restarts. */
export async function recover(): Promise<void> {
  const endpoint = await localEngine();
  if (!endpoint) return;
  const list = await docker([
    "--host",
    endpoint,
    "ps",
    "--all",
    "--filter",
    "label=" + label,
    "--format",
    "{{.Names}}",
  ]);
  if (list.code !== 0 || list.reason) return;
  for (const name of list.stdout.split("\n")) {
    const match = /^lh-research-(\d{13})-[0-9a-f-]{36}$/.exec(name);
    if (match && Date.now() - Number(match[1]) > deadline + 5000)
      await docker(["--host", endpoint, "rm", "-f", name]);
  }
}

let running = false;
export async function run(
  unitId: string,
  source: string,
  signal?: AbortSignal,
  transfer = false,
): Promise<RunResult> {
  const start = Date.now();
  const result = (status: RunResult["status"], output: string): RunResult => ({
    status,
    output,
    revision,
    durationMs: Date.now() - start,
  });
  if (
    typeof transfer !== "boolean" ||
    typeof unitId !== "string" ||
    !Object.hasOwn(exercises, unitId) ||
    typeof source !== "string" ||
    Buffer.byteLength(source) > 65536 ||
    source.includes("\0") ||
    !source.trim()
  ) {
    return result("error", "Use a supported project and a single nonempty Python source up to 64 KiB.");
  }
  if (signal?.aborted) return result("error", "Cancelled");
  if (running) return result("error", "Another project is running. Retry when it finishes.");
  running = true;
  const name = "lh-research-" + Date.now() + "-" + randomUUID();
  const unavailable = () =>
    result("unavailable", "Local isolation unavailable. Start Docker with Linux cgroups v2 and run " + setup);
  try {
    const endpoint = await localEngine();
    if (!endpoint) return unavailable();
    if (signal?.aborted) return result("error", "Cancelled");
    const exercise = (transfer ? advanced : exercises)[unitId]!;
    const input = JSON.stringify({ source, cases: exercise.cases });
    const response = await docker(
      [
        "--host",
        endpoint,
        "run",
        "--pull=never",
        "--rm",
        "-i",
        "--name",
        name,
        "--label",
        label,
        "--user=65534:65534",
        "--network=none",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--security-opt=seccomp=builtin",
        "--read-only",
        "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=8m",
        "--workdir=/tmp",
        "--pids-limit=16",
        "--cpus=1",
        "--memory=128m",
        "--memory-swap=128m",
        "--ulimit=nofile=64:64",
        "--ulimit=core=0:0",
        "--ipc=none",
        "--log-driver=none",
        ...["http_proxy", "https_proxy", "no_proxy", "all_proxy", "ftp_proxy"].flatMap((key) => [
          "--env",
          key + "=",
          "--env",
          key.toUpperCase() + "=",
        ]),
        image,
        "python",
        "-I",
        "-B",
        "-c",
        bootstrap,
      ],
      input,
      signal,
      deadline,
    );
    const ready = response.stderr.split("\n").includes("ready");
    if (!ready || response.reason || response.code !== 0) {
      await docker(["--host", endpoint, "rm", "-f", name]);
      if (response.reason === "Cancelled") return result("error", "Cancelled");
      if (!ready) return unavailable();
      if (response.reason) return result("fail", response.reason);
      const exception = response.stderr.trim().split("\n").at(-1)!;
      const detail = [
        "SyntaxError",
        "IndentationError",
        "TypeError",
        "ValueError",
        "NameError",
        "IndexError",
        "KeyError",
        "ZeroDivisionError",
        "OverflowError",
        "MemoryError",
        "ImportError",
        "ModuleNotFoundError",
      ].includes(exception)
        ? exception
        : "Check runtime limits and Python syntax";
      return result("fail", "Program stopped. " + detail);
    }
    let actual: unknown;
    try {
      actual = JSON.parse(response.stdout);
    } catch {
      return result("fail", "Invalid result. Return JSON-compatible values and remove print calls.");
    }
    if (!verify(unitId, actual, transfer))
      return result("fail", "A private case disagreed. Check shapes, boundary cases and numeric precision.");
    return result(
      "pass",
      exercise.cases.length +
        " cases passed." +
        (!transfer && unitId === "loss"
          ? " Scaled inputs, 6 steps. Final MSE at rate 0.001 = " +
            (actual as number[][])[2]![4]!.toPrecision(5) +
            ", at rate 0.005 = " +
            (actual as number[][])[3]![4]!.toPrecision(5) +
            "."
          : ""),
    );
  } catch {
    return result("error", "Runner interrupted. Your artifact can be saved without verification.");
  } finally {
    running = false;
  }
}
