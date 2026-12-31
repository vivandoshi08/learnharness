import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { follow } from "./sync.mjs";
import { root, acquire, instance, home } from "./profile.mjs";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid port.");
const lock = acquire(process.argv.includes("--upgrade"));
if (!lock) throw Error("A study session owns this profile. Close the other app or retry shortly.");
const nonce = randomUUID();
process.env.LH_STUDY_INSTANCE = nonce;
fs.writeFileSync(instance, JSON.stringify({ port, nonce }), { flag: "wx", mode: 0o600 });
process.on("exit", () => {
  fs.rmSync(instance, { force: true });
  lock.close();
});
// Keep the lease in the same process as Next, including during shutdown.
process.chdir(root);
console.log("Open http://localhost:" + port + "/plugins/research-learning/today");
process.argv = [
  process.execPath,
  path.join(root, "node_modules/next/dist/bin/next"),
  "start",
  "-H",
  "localhost",
  "-p",
  String(port),
];
const stopFollowing = follow(home, port, nonce);
process.once("exit", stopFollowing);
await import(process.argv[1]);
