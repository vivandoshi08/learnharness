import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
const base = path.resolve(import.meta.dirname, "../obsidian");
const dist = path.join(base, "dist");
if (!fs.existsSync(dist)) fs.mkdirSync(dist);
if (!fs.lstatSync(dist).isDirectory()) throw Error("Expected a build directory.");
const result = await build({
  absWorkingDir: base,
  entryPoints: ["main.ts"],
  write: false,
  bundle: true,
  target: "es2022",
  format: "cjs",
  platform: "browser",
  external: ["obsidian"],
  metafile: true,
});
if (Object.keys(result.metafile.inputs).some((name) => !["main.ts", "../src/graph.ts"].includes(name)))
  throw Error("Unexpected plugin dependency.");
for (const name of ["manifest.json", "styles.css", "main.js", "LICENSE"]) {
  const file = path.join(dist, name);
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error("Unsafe output.");
  fs.writeFileSync(
    file,
    name === "main.js"
      ? result.outputFiles[0].contents
      : fs.readFileSync(path.join(base, name === "LICENSE" ? "../LICENSE" : name)),
  );
}
console.log("Obsidian · Learner Companion built");
