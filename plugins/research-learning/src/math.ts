import katex from "katex";

type Part = { text: string; tex?: string; display?: boolean };

// Treat prose as text, including code spans, fenced examples and escaped delimiters.
// Only explicit math crosses the renderer boundary. In particular, never reformat
// a Python program, infer formulas from numbers or parse a learner's HTML.
export function mathParts(value: string): Part[] {
  const parts: Part[] = [];
  let start = 0;
  const open = /`+|\\[([\\$]|\$\$?/g;
  for (let match; (match = open.exec(value)); ) {
    const left = match[0];
    if (left.startsWith("`")) {
      const end = value.indexOf(left, open.lastIndex);
      if (end === -1 && left.length >= 3) break;
      if (end !== -1) open.lastIndex = end + left.length;
      continue;
    }
    if (left === "\\$" || left === "\\\\") continue;
    const right = left === "\\(" ? "\\)" : left === "\\[" ? "\\]" : left;
    const begin = open.lastIndex;
    const inline = left === "$";
    if (inline && /\s/.test(value[begin] ?? "")) continue;
    let i = begin;
    // Bound parsing work and leave incomplete expressions untouched while typing.
    for (; i < value.length && i - begin <= 4096; i++) {
      if (value.startsWith(right, i)) break;
      if (value[i] === "`" || (inline && value[i] === "\n")) break;
      if (value[i] === "\\") i++;
    }
    if (!value.startsWith(right, i) || i - begin > 4096) continue;
    if (inline && (/\s/.test(value[i - 1]!) || /[\d$]/.test(value[i + 1] ?? ""))) continue;
    const tex = value.slice(begin, i).trim();
    if (!tex) continue;
    if (match.index > start) parts.push({ text: value.slice(start, match.index) });
    start = open.lastIndex = i + right.length;
    parts.push({ text: value.slice(match.index, start), tex, display: left === "$$" || left === "\\[" });
    if (parts.length >= 128) break;
  }
  if (start < value.length) parts.push({ text: value.slice(start) });
  return parts;
}

export function renderProse(node: HTMLElement, value: string) {
  node.replaceChildren();
  let count = 0;
  for (const part of mathParts(value)) {
    if (part.tex) {
      const slot = document.createElement("span");
      try {
        katex.render(part.tex, slot, {
          displayMode: part.display,
          output: "htmlAndMathml",
          trust: false,
          throwOnError: true,
          strict: "ignore",
          maxExpand: 300,
          maxSize: 20,
        });
        slot.className = part.display ? "rl-equation" : "rl-inline";
        slot.querySelector(".katex")?.setAttribute("data-tex", part.tex);
        node.append(slot);
        count++;
        continue;
      } catch {
        // A malformed or unsupported expression stays readable and editable.
      }
    }
    node.append(part.text);
  }
  return count;
}

export function attachPreview(field: HTMLTextAreaElement, parent: HTMLElement) {
  const preview = document.createElement("div");
  preview.className = "rl-math-preview";
  preview.setAttribute("role", "group");
  preview.setAttribute("aria-label", "Math preview");
  parent.append(preview);
  const update = () => {
    preview.hidden = !renderProse(preview, field.value);
  };
  let timer: ReturnType<typeof setTimeout>;
  field.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (field.isConnected) update();
    }, 120);
  });
  update();
}
