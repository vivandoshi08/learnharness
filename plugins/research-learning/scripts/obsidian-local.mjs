import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
const source = path.resolve(import.meta.dirname, "../obsidian/dist");
const id = "learner-companion";

function directory(folder) {
  if (!fs.lstatSync(folder, { throwIfNoEntry: false })) fs.mkdirSync(folder, { mode: 0o700 });
  if (!fs.lstatSync(folder).isDirectory()) throw Error("Unsafe installation directory.");
  return folder;
}
function regular(file) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (info && (!info.isFile() || info.nlink !== 1)) throw Error("Unsafe installation file.");
  return !!info;
}
function create(file, content) {
  fs.writeFileSync(file, JSON.stringify(content), { flag: "wx", mode: 0o600 });
}

// Install files only. Never launch a desktop process or edit the vault registry,
// restricted mode, or the list of plugins in an existing Obsidian profile.
export function install(home) {
  const root = path.join(home, "Learner");
  if (
    !fs.lstatSync(home).isDirectory() ||
    !fs.lstatSync(root).isDirectory() ||
    !fs.lstatSync(path.join(root, ".learner")).isDirectory() ||
    !regular(path.join(root, ".learner/index.json"))
  )
    throw Error("Sync the dedicated Learner vault first.");
  const config = path.join(root, ".obsidian");
  const owner = path.join(home, "learner-companion.json");
  if (!regular(owner)) {
    if (fs.lstatSync(config, { throwIfNoEntry: false }))
      throw Error("This vault has existing settings. Install Learner Companion manually.");
    create(owner, { id });
  }
  const identity = JSON.parse(fs.readFileSync(owner, "utf8"));
  if (identity.id !== id) throw Error("Unrecognized local installation.");
  directory(config);
  const plugin = directory(path.join(directory(path.join(config, "plugins")), id));
  for (const name of ["manifest.json", "styles.css", "main.js", "LICENSE"]) {
    const file = path.join(plugin, name);
    const bytes = fs.readFileSync(path.join(source, name));
    if (regular(file) && fs.readFileSync(file).equals(bytes)) continue;
    const temp = file + "." + randomUUID();
    fs.writeFileSync(temp, bytes, { flag: "wx", mode: 0o600 });
    fs.renameSync(temp, file);
  }

  if (!identity.installed) {
    const prefs = path.join(config, "app.json");
    if (!regular(prefs)) create(prefs, { showInlineTitle: false, defaultViewMode: "preview" });
    const tmp = owner + "." + randomUUID();
    create(tmp, { ...identity, installed: true });
    fs.renameSync(tmp, owner);
  }
  return { root, plugin };
}
