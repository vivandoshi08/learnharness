import type { Snapshot } from "./backend.ts";
import { graph } from "./graph.ts";
import { renderProse } from "./math.ts";
import { overview } from "./overview.ts";

type View = NonNullable<Snapshot["view"]>;
export type Notebook = {
  tab: string;
  tabs: string[];
  files?: boolean;
  outline?: boolean;
  search: boolean;
  query: string;
  collapsed: Set<string>;
};
export const notebookState = (): Notebook => ({
  tab: "home",
  tabs: ["home"],
  search: false,
  query: "",
  collapsed: new Set(),
});

const paths = {
  files: "M3 6V4h6l2 2h10v14H3z M3 9h18",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6",
  graph:
    "M8 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M21 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M12 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M8 7l8 2M6 9l3 7m3 1 5-5",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  file: "M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6m-6 4h6",
  left: "M3 4h18v16H3z M9 4v16",
  right: "M3 4h18v16H3z M15 4v16",
  close: "M6 6l12 12M6 18 18 6",
  sync: "M20 9a8.5 8.5 0 1 0 0 6M20 4v5h-5",
  down: "M6 9l6 6 6-6",
  outline: "M4 5h1m0 7H4m0 7h1M10 5h11m0 7H10m0 7h11",
  settings: "M4 7h4m4 0h8M4 17h8m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0m4 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  history: "M4 9a9 9 0 1 1 1 9M4 4v5h5M12 7v6l4 2",
};
function icon(node: HTMLElement, name: keyof typeof paths) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "rl-icon");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  node.prepend(svg);
}
function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls = "", value = "") {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = value;
  parent.append(n);
  return n;
}
function action(
  parent: HTMLElement,
  label: string,
  run: () => void,
  glyph?: keyof typeof paths,
  iconOnly = false,
) {
  const b = add(parent, "button", iconOnly ? "rl-tool" : "rl-entry", iconOnly ? "" : label);
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  if (glyph) icon(b, glyph);
  b.onclick = run;
  return b;
}

export function notebook(
  host: HTMLElement,
  v: View,
  state: Notebook,
  go: (p: string) => unknown,
  refresh: () => unknown,
) {
  const shell = add(host, "div", "rl-notebook");
  const folders = add(shell, "aside", "rl-files");
  folders.setAttribute("aria-label", "Notebook files");
  const center = add(shell, "div", "rl-center");
  const outline = add(shell, "aside", "rl-outline");
  outline.setAttribute("aria-label", "Note outline");
  const status = add(shell, "div", "rl-status");
  const titles = new Map([
    ["home", "Overview"],
    ["graph", "Graph view"],
  ]);
  for (const u of v.map) titles.set(u.id, u.title);
  const turns = new Map((v.dialogue ?? []).map((t) => [t.id, t]));
  for (const t of turns.values()) titles.set(t.id, t.topic);
  state.tabs = state.tabs.filter((k) => titles.has(k));
  if (!state.tabs.includes(state.tab)) state.tab = "home";
  const label = (key: string) => titles.get(key) ?? "Overview";
  function panes() {
    if (state.files === undefined) delete shell.dataset.files;
    else shell.dataset.files = String(state.files);
    if (state.outline === undefined) delete shell.dataset.outline;
    else shell.dataset.outline = String(state.outline);
  }
  function hideDrawers() {
    if (shell.clientWidth < 760) state.files = undefined;
    if (shell.clientWidth < 1030) state.outline = undefined;
    panes();
  }
  function select(key: string) {
    state.tab = key;
    if (!state.tabs.includes(key)) state.tabs.push(key);
    hideDrawers();
    draw();
    center.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
  }
  function link(parent: HTMLElement, key: string) {
    const b = action(parent, label(key), () => select(key));
    b.dataset.note = key;
    if (key === state.tab) b.setAttribute("aria-current", "page");
    return b;
  }
  const tools = add(folders, "div", "rl-tools");
  const tree = add(folders, "div", "rl-tree");
  function files(search: boolean) {
    state.search = search;
    state.files = shell.clientWidth < 760 ? true : undefined;
    if (shell.clientWidth < 1030) state.outline = undefined;
    panes();
    list();
    if (search) tree.querySelector("input")?.focus();
  }
  action(tools, "Files", () => files(false), "files", true);
  action(tools, "Search notes", () => files(true), "search", true);
  action(tools, "Graph view", () => select("graph"), "graph", true);
  action(
    tools,
    "Hide files",
    () => {
      state.files = false;
      panes();
      center.querySelector<HTMLElement>("[aria-current]")?.focus();
    },
    "left",
    true,
  );
  function list() {
    tree.replaceChildren();
    tools
      .querySelectorAll("button")
      .forEach((b, i) => b.classList.toggle("rl-chosen", i === (state.search ? 1 : 0)));
    if (state.search) {
      const query = add(tree, "input");
      query.type = "search";
      query.placeholder = "Find a note…";
      query.value = state.query;
      query.setAttribute("aria-label", "Find a note");
      const results = add(tree, "div", "rl-results");
      query.oninput = () => {
        state.query = query.value;
        const term = state.query.trim().toLowerCase();
        results.replaceChildren();
        for (const [id, name] of titles) {
          const t = turns.get(id);
          if ([name, t?.question, t?.answer, t?.note].some((s) => s?.toLowerCase().includes(term)))
            link(results, id);
        }
        if (!results.childElementCount) add(results, "small", "", "No matching notes");
      };
      query.oninput(new Event("input"));
      return;
    }
    function folder(title: string) {
      const toggle = action(
        tree,
        title,
        () => {
          if (state.collapsed.has(title)) state.collapsed.delete(title);
          else state.collapsed.add(title);
          update();
        },
        "down",
      );
      const group = add(tree, "div", "rl-group");
      function update() {
        group.hidden = state.collapsed.has(title);
        toggle.setAttribute("aria-expanded", String(!group.hidden));
      }
      update();
      return group;
    }
    link(tree, "home");
    const notes = folder("Study notes");
    if (!turns.size) add(notes, "small", "", "Your T3 lessons appear here.");
    for (const t of [...turns.values()].reverse()) {
      const b = link(notes, t.id);
      b.title = t.topic + " · " + new Date(t.at).toLocaleString();
      b.setAttribute("aria-label", b.title);
    }
    const curriculum = folder("Curriculum");
    for (const u of v.map) link(curriculum, u.id);
    const records = folder("Records");
    for (const p of ["Journal", "Progress", "Exercises"])
      action(records, p, () => go(p === "Exercises" ? "Today" : p));
  }
  const vault = add(folders, "div", "rl-vault");
  icon(vault, "book");
  add(vault, "span", "", "Learner");
  action(vault, "Settings", () => go("Settings"), "settings", true);

  function draw() {
    list();
    center.replaceChildren();
    outline.replaceChildren();
    status.replaceChildren();
    const tabs = add(center, "div", "rl-tabs");
    const toggleFiles = action(
      tabs,
      "Toggle files",
      () => {
        state.files = folders.getClientRects().length ? false : shell.clientWidth < 760 ? true : undefined;
        if (state.files && shell.clientWidth < 1030) state.outline = false;
        panes();
      },
      "left",
      true,
    );
    const strip = add(tabs, "div", "rl-strip");
    for (const key of state.tabs) {
      const tab = add(strip, "div", "rl-tab");
      if (key === state.tab) tab.classList.add("rl-selected");
      const b = link(tab, key);
      icon(b, key === "graph" ? "graph" : "file");
      if (key !== "home")
        action(
          tab,
          "Close " + label(key),
          () => {
            state.tabs = state.tabs.filter((k) => k !== key);
            select(state.tab === key ? state.tabs.at(-1)! : state.tab);
          },
          "close",
          true,
        );
    }
    const selected = strip.querySelector<HTMLElement>(".rl-selected");
    if (selected)
      strip.scrollLeft = Math.max(0, selected.offsetLeft + selected.offsetWidth - strip.clientWidth);
    action(tabs, "Open journal", () => go("Journal"), "history", true);
    action(
      tabs,
      "Toggle outline",
      () => {
        state.outline = outline.getClientRects().length ? false : shell.clientWidth < 1030 ? true : undefined;
        if (state.outline && shell.clientWidth < 1030) state.files = false;
        panes();
      },
      "right",
      true,
    );
    const path = add(center, "div", "rl-path");
    action(path, "Learner", () => select("home"));
    const id = state.tab;
    const unit = v.map.find((u) => u.id === id);
    const turn = turns.get(id);
    add(path, "span", "", "/");
    if (turn) {
      link(path, turn.skill);
      add(path, "span", "", "/");
    }
    add(path, "span", "rl-leaf", id === "home" ? "Current study" : label(id));

    const paper = add(center, "div", "rl-paper");
    paper.tabIndex = 0;
    paper.setAttribute("aria-label", "Reading pane");
    const article = add(paper, "article", "rl-note");
    const prose = (tag: "h1" | "h2" | "p", s: string) => renderProse(add(article, tag), s);
    if (id === "home") overview(article, v);
    else if (turn) {
      prose("h1", turn.topic);
      add(
        article,
        "small",
        "",
        new Date(turn.at).toLocaleString() +
          " · " +
          (turn.imported ? "Imported" : "Discussion") +
          " · Ungraded",
      );
      prose("h2", "Question");
      prose("p", turn.question);
      if (turn.notebook && !turn.imported) add(article, "small", "", "Editor · " + turn.notebook);
      prose("h2", "My reasoning");
      const source = turn.answer?.match(/^(`{3,})python\n([\s\S]*)\n\1$/);
      if (source) add(article, "pre", "rl-source", source[2]);
      else prose("p", turn.answer ?? "Open in T3");
      if (turn.answer === "") add(article, "small", "", "Skipped");
      if (turn.assisted || turn.feedbackAt || turn.confidence !== undefined)
        add(
          article,
          "small",
          "",
          [
            turn.assisted ? "With a hint" : "",
            turn.feedbackAt ? "Feedback afterward" : "",
            turn.confidence === undefined ? "" : "Confidence " + turn.confidence + "%",
          ]
            .filter(Boolean)
            .join(" · "),
        );
      if (turn.note) {
        prose("h2", "Tutor notes");
        prose("p", turn.note);
      }
      if (turn.gap) {
        prose("h2", "What to revisit");
        prose("p", turn.gap);
      }
      prose("h2", "Related unit");
      link(article, turn.skill);
    } else if (unit) {
      prose("h1", unit.title);
      prose("p", unit.objective);
      if (unit.prerequisites.length) {
        prose("h2", "Builds on");
        for (const k of unit.prerequisites) link(article, k);
      }
      prose("h2", "Evidence");
      if (!unit.states.length) add(article, "small", "", "No checked attempts in this unit yet.");
      for (const d of unit.states)
        prose(
          "p",
          d.dimension +
            " · " +
            (d.level == null ? "Unverified" : "Level " + d.level) +
            " · " +
            d.independentIds.length +
            " independent checks",
        );
      prose("h2", "Study notes");
      const related = [...turns.values()].filter((t) => t.skill === id);
      for (const t of related.reverse()) link(article, t.id);
      if (!related.length) add(article, "small", "", "No discussion yet.");
      const unlocks = v.map.filter((u) => u.prerequisites.includes(id));
      if (unlocks.length) {
        prose("h2", "Leads to");
        for (const u of unlocks) link(article, u.id);
      }
    } else {
      prose("h1", "Graph view");
      prose("p", "Select a unit to read its notes and see which skills it builds on.");
      graph(article, v, select);
    }
    const guide = add(outline, "div", "rl-tools");
    icon(guide, "outline");
    add(guide, "span", "", "Outline");
    action(
      guide,
      "Hide outline",
      () => {
        state.outline = false;
        panes();
        toggleFiles.focus();
      },
      "right",
      true,
    );
    const jumps = add(outline, "div", "rl-jumps");
    for (const h of article.querySelectorAll(id === "graph" ? "h1" : "h2")) {
      action(jumps, h.textContent ?? "", () => {
        hideDrawers();
        paper.scrollTop =
          h.getBoundingClientRect().top - paper.getBoundingClientRect().top + paper.scrollTop - 22;
        paper.focus({ preventScroll: true });
      });
    }
    if (id !== "graph") {
      const local = add(outline, "div", "rl-links");
      action(local, "Graph view", () => select("graph"), "graph");
      graph(local, v, select);
      const related = unit?.id ?? turn?.skill ?? v.companion.active.id;
      add(local, "div", "rl-backlinks", "Linked mentions");
      const refs = [...turns.values()].filter((t) => t.skill === related && t.id !== id).reverse();
      for (const t of refs.slice(0, 5)) link(local, t.id);
      if (!refs.length && id !== related) link(local, related);
      else if (!refs.length) add(local, "small", "", "No linked discussions.");
    }
    add(
      status,
      "span",
      "",
      id === "home"
        ? "T3  ·  Local checkpoint " + v.revision
        : "Read only  ·  " + article.innerText.split(/\s+/).length + " words",
    ).setAttribute("role", "status");
    action(status, "Refresh from T3", () => refresh(), "sync", true);
    action(status, "Exercises", () => go("Today"));
  }
  shell.onkeydown = (event) => {
    if (event.key === "Escape") {
      if (state.search) {
        state.search = false;
        state.query = "";
        list();
      }
      hideDrawers();
      center.querySelector<HTMLElement>("[aria-current]")?.focus();
    }
  };
  panes();
  draw();
}
