// Explicit opt-in. Never enable community plugins in the default or an existing foreign profile.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
const root = path.resolve(import.meta.dirname, "../../..");
const home = path.join(root, ".research-learning");
const data = path.join(home, "profile");
const code = path.join(data, "plugins", "research-learning", "dist");
const built = path.resolve(import.meta.dirname, "../dist");
const owner = path.join(home, "local-study-v1");
if (!fs.existsSync(path.join(built, "manifest.json"))) throw Error("Run npm run build in the plugin first.");
if (!fs.existsSync(home)) {
  fs.mkdirSync(home, { mode: 0o700 });
  fs.mkdirSync(path.dirname(code), { recursive: true });
  fs.writeFileSync(owner, "research-learning", { flag: "wx" });
  fs.writeFileSync(
    path.join(data, "plugins-state.json"),
    JSON.stringify({ version: 1, communityEnabled: true, enabled: { "research-learning": true } }),
    { flag: "wx" },
  );
}
if (!fs.lstatSync(home).isDirectory() || fs.readFileSync(owner, "utf8") !== "research-learning")
  throw Error("Expected a dedicated study profile.");
for (const name of ["profile", "profile/plugins", "profile/plugins/research-learning"]) {
  if (!fs.lstatSync(path.join(home, name)).isDirectory())
    throw Error("Expected an installed study directory.");
}
if (!fs.existsSync(code)) fs.cpSync(built, code, { recursive: true });
else {
  if (!fs.lstatSync(code).isDirectory()) throw Error("Unsafe installation directory.");
  const changed = fs
    .readdirSync(built)
    .some(
      (name) =>
        !fs.existsSync(path.join(code, name)) ||
        !fs.readFileSync(path.join(built, name)).equals(fs.readFileSync(path.join(code, name))),
    );
  if (changed) {
    if (!process.argv.includes("--upgrade"))
      throw Error(
        "Study plugin changed. Export your records, stop the previous server and run npm start -- --upgrade.",
      );
    const backup = path.join(home, "backup-" + Date.now());
    fs.cpSync(data, backup, { recursive: true });
    fs.renameSync(code, path.join(home, "dist-" + Date.now()));
    fs.cpSync(built, code, { recursive: true });
    console.log("Saved previous profile in", backup);
  }
}
const port = Number(process.env.PORT ?? 3000);
console.log("Open http://localhost:" + port + "/plugins/research-learning/today");
const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "localhost", "-p", String(port)],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      LH_DATA_DIR: data,
      LH_AUTH_FILE: path.join(home, "auth.json"),
      LH_IGNORE_ENV_KEYS: "1",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
);
for (const sig of ["SIGTERM", "SIGINT"]) process.once(sig, () => child.kill(sig));
child.on("exit", (code) => {
  process.exitCode = code ?? 0;
});
