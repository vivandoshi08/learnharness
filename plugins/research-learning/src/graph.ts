// Used by both the companion and the Obsidian view. Positions and camera belong
// to the open view so a new study turn doesn't interrupt exploration.
export type GraphNode = {
  id: string;
  title: string;
  subject?: string;
  links: string[];
  active?: boolean;
  color?: string;
};
type Point = { x: number; y: number };
export const graphState = () => ({
  x: 0,
  y: 0,
  zoom: 1,
  frame: undefined as { width: number; height: number } | undefined,
  positions: new Map<string, Point>(),
});
export type GraphState = ReturnType<typeof graphState>;

function draw<K extends keyof SVGElementTagNameMap>(
  parent: Element,
  tag: K,
  attrs: Record<string, string | number> = {},
) {
  const child = parent.ownerDocument.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) child.setAttribute(key, String(value));
  parent.append(child);
  return child;
}

// Seed a sunflower layout, then bring connected notes closer and separate labels.
// Bound the quadratic relaxation for large notebooks. Keep manual placements.
function position(nodes: GraphNode[], positions: Map<string, Point>) {
  const known = new Set(nodes.map((n) => n.id));
  for (const id of positions.keys()) if (!known.has(id)) positions.delete(id);
  const fresh = nodes.filter((n) => !positions.has(n.id));
  const occupied = new Set([...positions.values()].map((p) => p.x + "," + p.y));
  let i = positions.size;
  for (const node of fresh) {
    let point;
    do {
      point = {
        x: 120 * Math.sqrt(i) * Math.cos(i * 2.4),
        y: 70 * Math.sqrt(i) * Math.sin(i * 2.4),
      };
      i++;
    } while (occupied.has(point.x + "," + point.y));
    positions.set(node.id, point);
  }
  if (nodes.length > 150) return;
  for (let k = 0; k < 42; k++) {
    for (const node of fresh) {
      const p = positions.get(node.id)!;
      p.x *= 0.994;
      p.y *= 0.994;
      for (const link of node.links) {
        const other = positions.get(link);
        if (!other) continue;
        p.x += (other.x - p.x) * 0.035;
        p.y += (other.y - p.y) * 0.035;
      }
      for (const [id, q] of positions) {
        if (id === node.id) continue;
        const dx = (p.x - q.x) / 225,
          dy = (p.y - q.y) / 105;
        const d = Math.hypot(dx, dy);
        if (d >= 1) continue;
        if (!d) {
          p.x += 20;
          continue;
        }
        p.x += (((1 - d) * dx) / d) * 85;
        p.y += (((1 - d) * dy) / d) * 40;
      }
    }
  }
}

export function graphNodes(
  parent: HTMLElement,
  nodes: GraphNode[],
  select: (id: string) => void,
  state: GraphState = graphState(),
  compact = false,
) {
  const doc = parent.ownerDocument;
  const panel = doc.createElement("div");
  panel.style.cssText = "position:relative;width:100%;height:100%;overflow:hidden";
  parent.append(panel);
  const svg = draw(panel, "svg", {
    class: "rl-graph",
    role: "group",
    tabindex: 0,
    "aria-label":
      "Graph. Drag to move, scroll or use plus and minus to zoom, Home to fit. Arrows explore, Shift and arrows pan. Enter opens a note.",
  });
  svg.style.cssText = "display:block;width:100%;height:100%;touch-action:none;user-select:none;cursor:grab";
  const accent = "var(--rl-purple, #a78bfa)";
  const muted = "var(--rl-muted, currentColor)";
  const world = draw(svg, "g", { class: "rl-camera" });
  const edges = draw(world, "g", { stroke: muted, "aria-hidden": "true", "pointer-events": "none" });
  const groups = new Map<string, SVGGElement>();
  const { positions } = state;
  position(nodes, positions);
  // Use the same fitted coordinates on resize, including when a drawer is hidden.
  let width: number;
  let height: number;
  function bounds() {
    width = state.frame?.width ?? (compact ? 270 : 485);
    height = state.frame?.height ?? (compact ? 190 : 300);
    if (!state.frame)
      for (const p of positions.values()) {
        width = Math.max(width, Math.abs(p.x) * 2 + (compact ? 85 : 215));
        height = Math.max(height, Math.abs(p.y) * 2 + 128);
      }
    svg.setAttribute("viewBox", [-width / 2, -height / 2, width, height].join(" "));
  }
  bounds();
  function transform() {
    world.setAttribute("transform", `translate(${state.x} ${state.y}) scale(${state.zoom})`);
  }
  transform();
  function preserveFrame() {
    state.frame = { width, height };
  }
  function zoom(factor: number, x = 0, y = 0) {
    preserveFrame();
    const z = Math.max(0.2, Math.min(24, state.zoom * factor));
    state.x = x - ((x - state.x) * z) / state.zoom;
    state.y = y - ((y - state.y) * z) / state.zoom;
    state.zoom = z;
    transform();
  }
  function fit() {
    state.x = state.y = 0;
    state.zoom = 1;
    state.frame = undefined;
    bounds();
    transform();
  }
  if (!compact) {
    const controls = doc.createElement("div");
    controls.style.cssText =
      "position:absolute;top:8px;right:8px;display:flex;gap:4px;background:var(--rl-paper,transparent);border-radius:6px";
    panel.append(controls);
    for (const [symbol, label, run] of [
      ["−", "Zoom out", () => zoom(0.8)],
      ["+", "Zoom in", () => zoom(1.25)],
      ["Fit", "Fit graph", fit],
    ] as const) {
      const button = doc.createElement("button");
      button.type = "button";
      button.title = label;
      button.setAttribute("aria-label", label);
      button.textContent = symbol;
      button.style.cssText =
        "font:14px system-ui,sans-serif;min-width:30px;height:30px;justify-content:center";
      button.onclick = run;
      controls.append(button);
    }
  }

  const links: { a: string; b: string; line: SVGLineElement }[] = [];
  const adjacent = new Map(nodes.map((n) => [n.id, new Set<string>()]));
  for (const { id, links: refs } of nodes) {
    for (const ref of refs) {
      if (id === ref || !adjacent.has(ref) || adjacent.get(id)!.has(ref)) continue;
      adjacent.get(id)!.add(ref);
      adjacent.get(ref)!.add(id);
      const line = draw(edges, "line", { opacity: 0.38, "stroke-width": 1.4 });
      links.push({ a: id, b: ref, line });
    }
  }
  const incident = new Map<string, typeof links>();
  for (const edge of links) {
    for (const id of [edge.a, edge.b]) {
      if (!incident.has(id)) incident.set(id, []);
      incident.get(id)!.push(edge);
    }
  }
  function place(id?: string) {
    for (const [key, g] of id ? [[id, groups.get(id)!] as const] : groups) {
      const { x, y } = positions.get(key)!;
      g.setAttribute("transform", `translate(${x} ${y})`);
    }
    for (const { a, b, line } of id ? (incident.get(id) ?? []) : links) {
      const p = positions.get(a)!,
        q = positions.get(b)!;
      line.setAttribute("x1", String(p.x));
      line.setAttribute("y1", String(p.y));
      line.setAttribute("x2", String(q.x));
      line.setAttribute("y2", String(q.y));
    }
  }
  // In the outline, show the selected label at reading size below the map.
  const caption = doc.createElement("div");
  const current = nodes.find((n) => n.active)?.title ?? "";
  if (compact) {
    caption.textContent = current;
    caption.style.cssText =
      "position:absolute;inset:auto 0 0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;text-align:center;font:12px system-ui,sans-serif;pointer-events:none";
    panel.append(caption);
  }
  function highlight(id?: string) {
    if (compact) caption.textContent = nodes.find((n) => n.id === id)?.title ?? current;
    for (const [key, g] of groups)
      g.setAttribute("opacity", !id || key === id || adjacent.get(id)?.has(key) ? "1" : ".25");
    for (const { a, b, line } of links) {
      const nearby = id === a || id === b;
      line.setAttribute("opacity", nearby ? ".95" : id ? ".09" : ".38");
      line.setAttribute("stroke", nearby ? accent : muted);
    }
  }

  let drag: { pointer: number; start: Point; origin: Point; id?: string; moved: boolean } | undefined;
  function point(e: PointerEvent | WheelEvent) {
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform(svg.getScreenCTM()!.inverse());
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0 || drag) return;
    const g = (e.target as Element).closest<SVGGElement>("[data-node]");
    const id = g?.dataset.node;
    const { x, y } = id ? positions.get(id)! : state;
    drag = { pointer: e.pointerId, start: point(e), origin: { x, y }, id, moved: false };
    (g ?? svg).setPointerCapture(e.pointerId);
    svg.style.cursor = "grabbing";
  };
  svg.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const p = point(e);
    const dx = p.x - drag.start.x,
      dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) * svg.getScreenCTM()!.a < 4) return;
    drag.moved = true;
    preserveFrame();
    if (drag.id) {
      const node = positions.get(drag.id)!;
      node.x = drag.origin.x + dx / state.zoom;
      node.y = drag.origin.y + dy / state.zoom;
      place(drag.id);
    } else {
      state.x = drag.origin.x + dx;
      state.y = drag.origin.y + dy;
      transform();
    }
  };
  let suppress = false;
  svg.onlostpointercapture = (e) => {
    if (drag?.pointer !== e.pointerId) return;
    suppress = drag.moved;
    drag = undefined;
    svg.style.cursor = "grab";
  };
  if (!compact)
    svg.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (drag) return;
        const p = point(e);
        zoom(
          Math.exp(-Math.sign(e.deltaY) * Math.min(0.42, Math.abs(e.deltaY) * (e.deltaMode ? 0.12 : 0.003))),
          p.x,
          p.y,
        );
      },
      { passive: false },
    );

  svg.onkeydown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key;
    const id = (event.target as Element).closest<SVGGElement>("[data-node]")?.dataset.node;
    if (key === "Home") fit();
    else if (key === "+" || key === "=") zoom(1.25);
    else if (key === "-") zoom(0.8);
    else if (key.startsWith("Arrow")) {
      const dir = key === "ArrowUp" || key === "ArrowLeft" ? -1 : 1;
      if (event.shiftKey) {
        preserveFrame();
        state[key === "ArrowLeft" || key === "ArrowRight" ? "x" : "y"] += dir * 38;
        transform();
      } else if (nodes.length) {
        const index = nodes.findIndex((n) => n.id === id);
        const target = nodes[index === -1 ? 0 : (index + dir + nodes.length) % nodes.length]!;
        groups.get(target.id)?.focus({ preventScroll: true });
        const p = positions.get(target.id)!;
        if (
          Math.abs(p.x * state.zoom + state.x) > width / 2 - 55 ||
          Math.abs(p.y * state.zoom + state.y) > height / 2 - 38
        ) {
          state.x = -p.x * state.zoom;
          state.y = -p.y * state.zoom;
          transform();
        }
      }
    } else if (id && (key === "Enter" || key === " ")) {
      if (!event.repeat) select(id);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const labels = new Map<string, number>();
  for (const node of nodes) labels.set(node.title, (labels.get(node.title) ?? 0) + 1);
  for (const node of nodes) {
    const { id, title, subject, active } = node;
    const description = subject ? subject + " · " + title : title;
    const color = node.color ?? (active ? accent : muted);
    const group = draw(world, "g", {
      role: "button",
      tabindex: 0,
      "data-node": id,
      [subject ? "data-concept" : "data-unit"]: id,
      "aria-label": description,
      fill: color,
    });
    if (active) group.setAttribute("aria-current", "true");
    groups.set(id, group);
    group.style.cursor = "pointer";
    draw(group, "title").textContent = description;
    draw(group, "circle", { r: 19, fill: "transparent" });
    if (active) draw(group, "circle", { r: 16, opacity: 0.15 });
    draw(group, "circle", { r: (active ? 8 : 5.3) + Math.min(4, adjacent.get(id)!.size * 0.65) });
    if (!compact) {
      const text = draw(group, "text", {
        y: 28,
        "text-anchor": "middle",
        "paint-order": "stroke",
        stroke: "var(--rl-paper,transparent)",
        "stroke-width": 4,
        "stroke-linejoin": "round",
      });
      text.style.cssText = "font:15px system-ui,sans-serif";
      text.textContent = title.length > 24 ? title.slice(0, 23) + "…" : title;
      if (active) text.style.fontWeight = "600";
      if (subject && labels.get(title)! > 1) {
        const context = draw(group, "text", { y: 45, "text-anchor": "middle", fill: muted });
        context.style.cssText = "font:12px system-ui,sans-serif";
        context.textContent = subject.length > 26 ? subject.slice(0, 25) + "…" : subject;
      }
    }
    group.onmouseenter = group.onfocus = () => highlight(id);
    group.onmouseleave = group.onblur = () => highlight();
    group.onclick = (e) => {
      if (!e.detail || !suppress) select(id);
      suppress = false;
    };
  }
  place();
}
