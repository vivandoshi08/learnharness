// This local-only adapter belongs to the T3 client. Nothing over the plugin
// HTTP bridge can launch an editor or ask the operating system to read a path.
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { spawnSync } from "node:child_process";

const limit = 60000;
const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
function resolveNote(home, name) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}\.(py|md)$/.test(name))
    throw Error("Choose a short lowercase file name like training-epoch.py or notes.md.");
  const directory = path.join(home, "notebooks");
  if (!fs.lstatSync(home).isDirectory()) throw Error("Expected a private study profile.");
  try {
    fs.mkdirSync(directory, { mode: 0o700 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  if (!fs.lstatSync(directory).isDirectory()) throw Error("Unsafe notebook directory.");
  return path.join(directory, name);
}

function checked(text) {
  if (typeof text !== "string" || text.length > limit || text.includes("\0"))
    throw Error("Use a UTF-8 text file up to 60,000 characters.");
  return text;
}

export function readSource(home, name) {
  const file = resolveNote(home, name);
  const fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 4 * limit)
      throw Error("Expected a regular, unlinked notebook file up to 60,000 characters.");
    const bytes = Buffer.alloc(4 * limit + 1);
    const n = fs.readSync(fd, bytes, 0, bytes.length, 0);
    if (n !== stat.size) throw Error("File changed while reading. Save and retry.");
    return checked(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, n)));
  } finally {
    fs.closeSync(fd);
  }
}

export function fingerprint(text = "") {
  return createHash("sha256").update(checked(text)).digest("hex");
}

export function starterHash(text = "") {
  return fingerprint(checked(text).replaceAll("\r\n", "\n").trim());
}

// Check availability before the journal mutation, create exclusively only
// after it succeeds. A rejected question must not leave an orphan starter.
export function checkNew(home, name) {
  const file = resolveNote(home, name);
  if (fs.lstatSync(file, { throwIfNoEntry: false }))
    throw Error("Notebook already exists. Use a fresh name.");
}

export function prepare(home, name, starter = "") {
  const file = resolveNote(home, name);
  try {
    fs.writeFileSync(file, checked(starter), { flag: "wx", mode: 0o600 });
    return { path: file, created: true };
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    readSource(home, name);
    return { path: file, created: false };
  }
}

export function openEditor(file) {
  // 'code' in the user's PATH can be an unrelated tool. Never invoke a shell,
  // interpreter, user-supplied command or project tasks to edit a file.
  if (process.platform !== "darwin") return false;
  const result = spawnSync("/usr/bin/open", ["-a", "Visual Studio Code", file], {
    timeout: 8000,
    stdio: "ignore",
  });
  return result.status === 0;
}
