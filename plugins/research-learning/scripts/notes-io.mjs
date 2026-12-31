// Local study client only. The vault is editable, so ownership lives in the
// private profile beside it. Nothing in the vault supplies a destination path.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const begin = "<!-- learner:begin -->";
const end = "<!-- learner:end -->";
const markers = /^<!-- learner:(begin|end) -->$/gm;
const manifest = ".learner/index.json";
const hash = (text) => createHash("sha256").update(text).digest("hex");
const stat = (file) => fs.lstatSync(file, { throwIfNoEntry: false, bigint: true });

function validate(notes) {
  const seen = new Set();
  for (const { path: name, body } of notes) {
    const parts = name.split("/");
    const key = name.normalize("NFC").toLowerCase();
    if (
      parts.length !== 2 ||
      !name.endsWith(".md") ||
      parts.some(
        (p) => !p || /^[. ]|[. ]$|[<>:"\\|?*]/.test(p) || /\p{Cc}/u.test(p) || Buffer.byteLength(p) > 255,
      ) ||
      seen.has(key)
    )
      throw Error("Expected distinct Subject/Concept.md paths.");
    if (typeof body !== "string" || body.includes("\0") || body.match(markers))
      throw Error("Invalid generated note.");
    seen.add(key);
  }
}

function directory(dir) {
  try {
    fs.mkdirSync(dir, { mode: 0o700 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  if (!stat(dir)?.isDirectory()) throw Error("Unsafe vault directory.");
}

function read(file) {
  const initial = stat(file);
  if (!initial) return {};
  if (!initial.isFile() || initial.nlink !== 1n || initial.size > 32_000_000n)
    throw Error("Expected an unlinked regular vault file of at most 32 MB.");
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const current = fs.fstatSync(fd, { bigint: true });
    if (current.ino !== initial.ino || current.dev !== initial.dev || current.ctimeNs !== initial.ctimeNs)
      throw Error("Vault file changed. Save and sync again.");
    const raw = fs.readFileSync(fd);
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
    if (text.includes("\0")) throw Error("Expected a text note.");
    return { text, initial };
  } finally {
    fs.closeSync(fd);
  }
}

// Publish a complete UTF-8 file. For creation, a hard link provides an atomic
// no-clobber operation. For updates, recheck the editor's version before rename.
function publish(file, text, initial) {
  const parent = path.dirname(file);
  if (!stat(parent)?.isDirectory()) throw Error("Unsafe vault directory.");
  const temp = path.join(parent, ".learner-" + randomUUID() + ".tmp");
  const fd = fs.openSync(temp, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (!initial) fs.linkSync(temp, file);
    else {
      const current = stat(file);
      if (
        !current ||
        current.dev !== initial.dev ||
        current.ino !== initial.ino ||
        current.ctimeNs !== initial.ctimeNs ||
        current.nlink !== 1n
      )
        throw Error("Vault file changed. Save and sync again.");
      fs.renameSync(temp, file);
      return;
    }
  } finally {
    if (stat(temp)) fs.unlinkSync(temp);
  }
}

function update(text, body, owned) {
  const generated = begin + "\n" + body + "\n" + end;
  if (text === undefined) {
    // Respect a user's decision to delete or move a previously synced file.
    if (owned?.current) return;
    return { generated, full: generated + "\n\n## My notes\n\n" };
  }
  const bom = text.startsWith("\uFEFF") ? 1 : 0;
  const [first, last, extra] = text.slice(bom).matchAll(markers);
  if (extra || first?.[0] !== begin || last?.[0] !== end) return;
  const start = first.index + bom;
  const after = last.index + end.length + bom;
  const previous = hash(text.slice(start, after).replaceAll("\r\n", "\n"));
  if (previous !== owned?.current && previous !== owned?.pending) return;
  owned.current = previous;
  return { generated, full: text.slice(0, start) + generated + text.slice(after) };
}

function sync(root, notes, index, ledger, options) {
  const before = read(ledger);
  const state = before.text === undefined ? { format: 1, files: {} } : JSON.parse(before.text);
  if (state.format !== 1 || !state.files) throw Error("Unexpected vault ownership file.");
  if (
    !index.locked &&
    !options.restore &&
    state.revision !== undefined &&
    !(index.revision >= state.revision)
  )
    throw Error("A newer checkpoint already owns this vault. Refresh before syncing.");
  state.revision = index.locked ? Math.max(state.revision ?? 0, index.revision ?? 0) : index.revision;
  // Record ownership before the first partial publication, so erasure
  // immediately after an interrupted sync can still scrub its generated text.
  if (!index.locked && options.generation !== undefined) state.generation ??= options.generation;
  const files = state.files;
  const indexDir = path.join(root, ".learner");
  directory(indexDir);
  const old = read(path.join(root, manifest));
  if (old.text !== undefined) {
    const known = files[manifest];
    const digest = hash(old.text);
    if (digest !== known?.current && digest !== known?.pending)
      throw Error("The vault index was modified externally. Keep a copy and move it before syncing.");
    known.current = digest;
  }

  const previousPaths = Object.keys(files).filter((name) => name !== manifest);
  // The ledger is private, but still validate its paths before considering an update.
  validate(previousPaths.map((path) => ({ path, body: "" })));
  const knownPaths = new Map(previousPaths.map((name) => [name.toLowerCase(), name]));
  const folders = new Map(
    previousPaths.map((name) => [name.split("/")[0].toLowerCase(), name.split("/")[0]]),
  );
  function canonical(name) {
    const [folder, base] = name.split("/");
    return knownPaths.get(name.toLowerCase()) ?? (folders.get(folder.toLowerCase()) ?? folder) + "/" + base;
  }
  // Only change generated related-notes lines, never quoted learner code.
  function mapLinks(body, target) {
    let fence = "";
    return body
      .split("\n")
      .map((line) => {
        if (fence) {
          if (line === fence) fence = "";
          return line;
        }
        fence = line.match(/^(`{3,})(?:text|python)$/)?.[1] ?? "";
        return line.startsWith("[[")
          ? line.replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, (_, name, label) => {
              const dest = target(name + ".md");
              return dest ? "[[" + dest.slice(0, -3) + "|" + label + "]]" : label;
            })
          : line;
      })
      .join("\n");
  }
  const renames = new Map(notes.map((n) => [n.path, canonical(n.path)]).filter(([a, b]) => a !== b));
  if (renames.size) {
    const rename = (p) => renames.get(p) ?? p;
    notes = notes.map((n) => ({
      path: rename(n.path),
      body: mapLinks(n.body, rename),
    }));
    index = structuredClone(index);
    for (const e of index.entries ?? []) {
      e.path = rename(e.path);
      e.links = e.links.map(rename);
    }
    if (index.recommendation?.path) index.recommendation.path = rename(index.recommendation.path);
  }
  const active = new Set(notes.map((note) => note.path));
  const conflicts = [];
  const stale = index.locked
    ? []
    : Object.keys(files).filter((name) => name !== manifest && !active.has(name));
  const changes = [];
  const staged = [];
  const retired = new Set();
  function stage(name, prior, full, generated) {
    if (Buffer.byteLength(full) > 32_000_000) throw Error("Vault file exceeds 32 MB.");
    const entry = (files[name] ??= {});
    entry.pending = hash(generated);
    staged.push(entry);
    if (prior.text !== full) changes.push({ name, initial: prior.initial, full });
  }
  const owned = [];
  for (const { path: name, body } of notes) {
    const file = path.join(root, name);
    directory(path.dirname(file));
    const prior = read(file);
    const next = update(prior.text, body, files[name]);
    if (!next) conflicts.push(name);
    else owned.push({ name, prior, next, body });
  }
  const unavailable = new Set(conflicts);
  if (unavailable.size && index.entries) {
    index = structuredClone(index);
    index.entries = index.entries.filter((e) => !unavailable.has(e.path));
    for (const entry of index.entries) entry.links = entry.links.filter((p) => !unavailable.has(p));
    if (unavailable.has(index.recommendation?.path)) delete index.recommendation.path;
    index.conflicts = unavailable.size;
  }
  for (const { name, prior, next, body } of owned) {
    const rendered = unavailable.size
      ? update(
          prior.text,
          mapLinks(body, (p) => (unavailable.has(p) ? null : p)),
          files[name],
        )
      : next;
    stage(name, prior, rendered.full, rendered.generated);
  }
  // A closed last question or a merged chapter can retire a path without
  // erasing a subject. Leave a pointer in the old file for bookmarks and
  // annotations. Only touch ledger-owned, pristine generated regions.
  if (options.retired && !state.erasing && options.generation === state.generation) {
    const redirects = new Map();
    for (const [former, target] of options.retired) {
      const destination = target && canonical(target);
      if (destination && (!active.has(destination) || unavailable.has(destination))) continue;
      redirects.set(canonical(former), destination);
    }
    for (const name of stale) {
      if (!redirects.has(name)) continue;
      const file = path.join(root, name);
      const parent = stat(path.dirname(file));
      if (!parent) continue;
      if (!parent.isDirectory()) throw Error("Unsafe vault directory.");
      const prior = read(file);
      if (prior.text === undefined) continue;
      const target = redirects.get(name);
      const body = target
        ? "This discussion is now part of the following concept.\n\n[[" +
          target.slice(0, -3) +
          "|" +
          target.split("/")[1].slice(0, -3) +
          "]]"
        : "_Skipped. No response needed._";
      const next = update(prior.text, body, files[name]);
      if (!next) conflicts.push(name);
      else {
        stage(name, prior, next.full, next.generated);
        retired.add(name);
      }
    }
  }
  // Only remove generated content on a confirmed journal erasure. Never
  // delete a note or touch text the learner owns, even when the note is empty.
  if (!index.locked && options.generation !== undefined) {
    const erase = state.generation !== undefined && state.generation !== options.generation;
    if (erase || state.erasing) {
      state.erasing = true;
      for (const name of stale) {
        const file = path.join(root, name);
        const parent = stat(path.dirname(file));
        if (!parent) continue;
        if (!parent.isDirectory()) throw Error("Unsafe vault directory.");
        const prior = read(file);
        if (prior.text === undefined) continue;
        const next = update(prior.text, "", files[name]);
        if (!next) conflicts.push(name);
        else stage(name, prior, next.full, next.generated);
      }
    }
  }
  const serialized = JSON.stringify(index) + "\n";
  stage(manifest, old, serialized, serialized);
  // Record both allowed hashes before publishing. A crash between the Markdown
  // and the index is recoverable without accepting edits inside a generated block.
  if (changes.length) publish(ledger, JSON.stringify(state), before.initial);
  for (const change of changes) publish(path.join(root, change.name), change.full, change.initial);
  for (const entry of staged) {
    entry.current = entry.pending;
    delete entry.pending;
  }
  if (!index.locked && options.generation !== undefined) {
    state.generation = options.generation;
    if (!conflicts.length) delete state.erasing;
  }
  const final = JSON.stringify(state);
  if (changes.length || final !== before.text) publish(ledger, final, stat(ledger));
  return {
    written: changes.filter((c) => c.name !== manifest).length,
    conflicts,
    stale: stale.filter((name) => !retired.has(name)),
  };
}

function validateRequest(notes, index) {
  if (
    !index ||
    typeof index !== "object" ||
    Array.isArray(index) ||
    (index.revision !== undefined && (!Number.isSafeInteger(index.revision) || index.revision < 0)) ||
    (index.locked && notes.length)
  )
    throw Error("Invalid vault index.");
  validate(notes);
}

export function writeVault(root, notes, index, options = {}) {
  validateRequest(notes, index);
  return withVaultLock(root, (write) => write(notes, index, options));
}

// Settings and publication share the same critical section. In particular,
// an earlier watcher result must never reactivate a paused profile.
export function withVaultLock(root, action) {
  const home = path.dirname(root);
  if (!path.isAbsolute(root) || path.resolve(root) !== root || root === home || !stat(home)?.isDirectory())
    throw Error("Expected an absolute vault path in a private study profile.");
  directory(root);
  const owner = path.join(home, "vault-" + hash(path.basename(root)));
  const file = owner + ".sqlite";
  if (!stat(file)) {
    try {
      fs.writeFileSync(file, "", { flag: "wx", mode: 0o600 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const entry = stat(file + suffix);
    if (entry && (!entry.isFile() || entry.nlink !== 1n)) throw Error("Unsafe vault lock.");
  }
  const lock = new DatabaseSync(file);
  try {
    lock.exec("PRAGMA busy_timeout=3000; BEGIN IMMEDIATE");
    return action((notes, index, options = {}) => {
      validateRequest(notes, index);
      const folder = path.join(root, ".learner");
      directory(folder);
      const guard = path.join(folder, "paused");
      // Publish a separate lock even if the learner has edited the index.
      if (index.locked && !stat(guard)) fs.writeFileSync(guard, "", { flag: "wx", mode: 0o600 });
      const report = sync(root, notes, index, owner + ".json", options);
      if (!index.locked && stat(guard)?.isFile() && stat(guard).size === 0n) fs.unlinkSync(guard);
      return report;
    });
  } finally {
    lock.close();
  }
}
