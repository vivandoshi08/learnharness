import type { Snapshot } from "./backend.ts";

// Stable positions keep the graph still when a T3 checkpoint changes. Only the
// presentation is fixed. Edges and their descriptions come from the skill map.
const layout: Record<string, [x: number, y: number, label: string, above?: boolean]> = {
  loss: [28, 80, "Loss"],
  autodiff: [64, 31, "Autodiff", true],
  mlp: [120, 42, "Networks", true],
  bigram: [73, 130, "Language"],
  attention: [128, 92, "Attention"],
  decoder: [182, 78, "Transformer", true],
  research: [192, 130, "Research"],
  probability: [187, 17, "Probability"],
};

function draw<K extends keyof SVGElementTagNameMap>(
  parent: Element,
  tag: K,
  attrs: Record<string, string | number> = {},
) {
  const child = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) child.setAttribute(key, String(value));
  parent.append(child);
  return child;
}

export function graph(parent: HTMLElement, view: NonNullable<Snapshot["view"]>, select: (id: string) => void) {
  const svg = draw(parent, "svg", {
    class: "rl-graph",
    viewBox: "0 0 224 158",
    role: "group",
    "aria-label": "Curriculum prerequisites. Use arrow keys to explore, Enter to open a unit.",
  });
  svg.style.cssText = "display:block;width:100%;max-width:420px;height:auto;margin-inline:auto";
  const accent = "var(--rl-purple, #a78bfa)";
  const muted = "var(--rl-muted, currentColor)";
  const units = view.map.filter((u) => Object.hasOwn(layout, u.id));
  const nodes = new Map<string, SVGGElement>();
  const edges = draw(svg, "g", { stroke: muted, "aria-hidden": "true" });
  for (const { id, prerequisites } of units) {
    const [x1, y1] = layout[id]!;
    for (const other of prerequisites) {
      if (!units.some((u) => u.id === other)) continue;
      const [x2, y2] = layout[other]!;
      draw(edges, "line", { x1, y1, x2, y2, opacity: 0.48, "stroke-width": 0.85 });
    }
  }

  for (const [index, unit] of units.entries()) {
    const { id, title, prerequisites } = unit;
    const [x, y, label, above] = layout[id]!;
    const active = id === view.companion.active.id;
    const prior = units.filter((u) => prerequisites.includes(u.id)).map((u) => u.title);
    const description = title + (prior.length ? " · builds on " + prior.join(" and ") : " · no prerequisites");
    const group = draw(svg, "g", {
      role: "button",
      tabindex: 0,
      "data-unit": id,
      "aria-label": description,
      transform: `translate(${x} ${y})`,
      fill: active ? accent : muted,
    });
    if (active) group.setAttribute("aria-current", "true");
    nodes.set(id, group);
    group.style.cursor = "pointer";
    draw(group, "title").textContent = description;
    draw(group, "circle", { r: 14, fill: "transparent" });
    if (active) draw(group, "circle", { r: 11, opacity: 0.16 });
    draw(group, "circle", { r: active ? 6 : 4.3 });
    const text = draw(group, "text", {
      x: id === "loss" ? -9 : id === "attention" ? 14 : 0,
      y: above ? -12 : 19,
      "text-anchor": "middle",
    });
    text.style.cssText = "font:10.8px system-ui,sans-serif";
    text.textContent = label;
    if (active) text.style.fontWeight = "600";

    const highlight = () =>
      group.setAttribute("fill", active || group.matches(":focus,:hover") ? accent : muted);
    for (const event of ["mouseenter", "mouseleave", "focus", "blur"]) group.addEventListener(event, highlight);
    group.onclick = () => select(id);
    group.onkeydown = (event) => {
      if (event.altKey || event.metaKey || event.ctrlKey || event.repeat) return;
      const { key } = event;
      if (!["Enter", " ", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (key === "Enter" || key === " ") return select(id);
      const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
      nodes.get(units[(index + step + units.length) % units.length]!.id)?.focus();
    };
  }
}
