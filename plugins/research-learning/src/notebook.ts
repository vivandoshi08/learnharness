import type { Snapshot } from "./backend.ts";
import { graphNodes, graphState, type GraphState, type GraphNode } from "./graph.ts";
import { concepts, type Concept } from "./concepts.ts";
import { renderProse } from "./math.ts";
import { overview, renderAnswer } from "./overview.ts";

type View = NonNullable<Snapshot["view"]>;
export type Notebook = {
  tab: string;
  tabs: string[];
  files?: boolean;
  outline?: boolean;
  search: boolean;
  query: string;
  collapsed: Set<string>;
  graph?: "notes" | "course";
  cameras: { notes: GraphState; course: GraphState };
};
export const notebookState = (): Notebook => ({
  tab: "home",
  tabs: ["home"],
  search: false,
  query: "",
  collapsed: new Set(["Curriculum"]),
  cameras: { notes: graphState(), course: graphState() },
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
  const notes = concepts(v.dialogue ?? []);
  const index = new Map(notes.map((n) => [n.id, n]));
  for (const n of notes) titles.set(n.id, n.concept);
  const activeNote = notes.find((n) => n.turns.some((t) => t.skill === v.companion.active.id));
  const subjects = new Map<string, typeof notes>();
  for (const n of notes) {
    const key = n.subject.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    if (!subjects.has(key)) subjects.set(key, []);
    subjects.get(key)!.push(n);
  }
  const courseNodes: GraphNode[] = v.map.map((u) => ({
    id: u.id,
    title: u.title,
    links: u.prerequisites,
    active: u.id === v.companion.active.id,
  }));
  const noteNodes: GraphNode[] = notes.map((n) => ({
    id: n.id,
    subject: n.subject,
    title: n.concept,
    links: n.links,
    active: n.id === activeNote?.id,
  }));
  const relatedNotes = (key: string) =>
    notes.filter((n) => n.id !== key && (n.links.includes(key) || index.get(key)?.links.includes(n.id)));
  const unitNotes = (key: string) => notes.filter((n) => n.turns.some((t) => t.skill === key));
  const matches = (values: (string | undefined)[], term: string) =>
    values.some((s) => s?.toLowerCase().includes(term));
  const turnMatches = (t: Concept["turns"][number], term: string) =>
    matches([t.topic, t.question, t.answer, t.note, t.gap, t.summary, t.notebook], term);
  function noteMatches(note: Concept, term: string) {
    const ref = note.reference;
    return (
      matches([note.subject, note.summary, note.takeaway], term) ||
      (ref &&
        (matches([ref.definition, ref.intuition, ...ref.recall], term) ||
          ref.sections.some((s) => matches([s.title, s.text, s.code, s.diagram], term)))) ||
      note.turns.some((t) => turnMatches(t, term))
    );
  }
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
  function select(key: string, term = "") {
    state.tab = key;
    if (!state.tabs.includes(key)) state.tabs.push(key);
    hideDrawers();
    draw(term);
    center.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
  }
  function link(parent: HTMLElement, key: string, term = "") {
    const b = action(parent, label(key), () => select(key, term));
    const note = index.get(key);
    if (note) b.title = note.subject + " · " + note.concept;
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
    if (search) tree.querySelector("input")?.select();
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
          const n = index.get(id);
          if (matches([name], term) || (n && noteMatches(n, term))) {
            const b = link(results, id, term);
            if (n) add(b, "span", "rl-subject", n.subject);
          }
        }
        if (!results.childElementCount) add(results, "small", "", "No matching notes");
      };
      query.oninput(new Event("input"));
      return;
    }
    function folder(title: string, key = title) {
      const toggle = action(
        tree,
        title,
        () => {
          if (state.collapsed.has(key)) state.collapsed.delete(key);
          else state.collapsed.add(key);
          update();
        },
        "down",
      );
      const group = add(tree, "div", "rl-group");
      function update() {
        group.hidden = state.collapsed.has(key);
        toggle.setAttribute("aria-expanded", String(!group.hidden));
      }
      update();
      return group;
    }
    link(tree, "home");
    if (!notes.length) add(tree, "small", "", "Your T3 lessons appear here.");
    for (const [subject, entries] of subjects) {
      const group = folder(entries[0]!.subject, "subject:" + subject);
      const limit = 6;
      for (const n of entries.slice(0, limit)) link(group, n.id);
      if (entries.length > limit) {
        const older = add(group, "details");
        older.dataset.key = "more-" + subject;
        add(older, "summary", "", String(entries.length - limit) + " earlier notes");
        for (const n of entries.slice(limit)) link(older, n.id);
        older.open = entries.slice(limit).some((n) => n.id === state.tab);
      }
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

  function draw(term = "") {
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
    const note = index.get(id);
    add(path, "span", "", "/");
    if (note) {
      add(path, "span", "rl-leaf", note.subject);
      add(path, "span", "", "/");
    }
    add(path, "span", "rl-leaf", id === "home" ? "Current study" : label(id));

    const paper = add(center, "div", "rl-paper");
    paper.tabIndex = 0;
    paper.setAttribute("aria-label", "Reading pane");
    const article = add(paper, "article", "rl-note");
    const prose = (tag: "h1" | "h2" | "p", s: string) => renderProse(add(article, tag), s);
    if (id === "home") overview(article, v);
    else if (note) {
      const latest = note.turns.at(-1)!;
      const date = (at: string) =>
        new Date(at).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: v.zone,
        });
      const eyebrow = add(article, "div", "rl-eyebrow");
      add(eyebrow, "span", "", note.subject);
      add(eyebrow, "time", "", date(latest.answeredAt ?? latest.at));
      prose("h1", note.concept);
      const ref = note.reference;
      if (ref) {
        if (note.importedReference) add(article, "small", "", "Imported reading · Ungraded");
        prose("p", ref.definition);
        renderProse(add(add(article, "div", "rl-next"), "p"), ref.intuition);
        for (const part of ref.sections) {
          prose("h2", part.title);
          prose("p", part.text);
          if (part.diagram) add(article, "pre", "rl-source rl-diagram", part.diagram).tabIndex = 0;
          if (part.code) {
            const block = add(article, "pre", "rl-source");
            block.tabIndex = 0;
            add(block, "code", "", part.code);
          }
        }
        if (ref.recall.length) {
          prose("h2", "Try from memory");
          const prompts = add(article, "ol", "rl-recall");
          for (const prompt of ref.recall) renderProse(add(prompts, "li"), prompt);
        }
      } else prose("p", note.summary);
      const relatives = relatedNotes(note.id);
      const course = v.map.filter((u) => note.turns.some((t) => t.skill === u.id));
      if (relatives.length || course.length) {
        prose("h2", "Connections");
        for (const ref of relatives) link(article, ref.id);
        for (const u of course) link(article, u.id);
      }
      if (ref && note.takeaway) {
        prose("h2", "From your lesson");
        prose("p", note.takeaway);
      }
      if (note.openGaps.length) {
        prose("h2", "What to revisit");
        for (const t of note.openGaps) prose("p", t.gap!);
      }
      if (note.resolvedGaps.length) {
        prose("h2", "Resolved in discussion");
        for (const { gap, resolution } of note.resolvedGaps) {
          prose("p", gap.gap!);
          if (resolution.summary && resolution.summary !== note.takeaway) prose("p", resolution.summary);
          const target = notes.find((n) => n.turns.some((t) => t.id === resolution.id));
          if (!target) continue;
          action(article, "Read your answer · " + date(resolution.answeredAt ?? resolution.at), () => {
            if (target.id !== state.tab) select(target.id);
            const entry = center.querySelector<HTMLDetailsElement>(`[data-key="exchange-${resolution.id}"]`);
            if (!entry) return;
            const history = entry.closest<HTMLDetailsElement>(".rl-history");
            if (history) history.open = true;
            entry.open = true;
            entry.querySelector("summary")?.focus();
          });
        }
      }
      if (latest.answer === undefined && (ref || latest.question !== note.summary)) {
        prose("h2", "Open question");
        prose("p", latest.question);
      }
      const history = ref ? add(article, "details", "rl-history") : null;
      if (history) {
        history.dataset.key = "history-" + note.id;
        add(history, "summary", "", "Discussion history · " + note.turns.length);
      } else prose("h2", "Discussion");
      add(history ?? article, "small", "", "Ungraded · Answers, feedback and earlier attempts");
      for (const t of [...note.turns].reverse()) {
        const entry = add(history ?? article, "details", "rl-exchange");
        entry.dataset.key = "exchange-" + t.id;
        entry.open = !!term && turnMatches(t, term);
        if (entry.open && history) history.open = true;
        const head = add(entry, "summary");
        renderProse(head, t.topic);
        add(head, "span", "", t.answer === undefined ? "Open" : date(t.answeredAt ?? t.at));
        renderProse(add(entry, "p"), t.question);
        if (t.notebook && !t.imported) add(entry, "small", "", "Editor · " + t.notebook);
        if (t.answer) {
          add(entry, "strong", "", "My reasoning");
          renderAnswer(entry, t.answer);
        }
        const meta = [
          t.imported ? "Imported" : "",
          t.assisted ? "With a hint" : "",
          t.feedbackAt ? "Feedback afterward" : "",
          t.confidence === undefined ? "" : "Confidence " + t.confidence + "%",
        ].filter(Boolean);
        if (meta.length) add(entry, "small", "", meta.join(" · "));
        if (t.note) {
          add(entry, "strong", "", "Tutor notes");
          renderProse(add(entry, "p"), t.note);
        }
        if (t.gap) {
          add(entry, "strong", "", "Observation at the time");
          renderProse(add(entry, "p"), t.gap);
        }
      }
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
      const related = unitNotes(id);
      for (const n of related) link(article, n.id);
      if (!related.length) add(article, "small", "", "No discussion yet.");
      const unlocks = v.map.filter((u) => u.prerequisites.includes(id));
      if (unlocks.length) {
        prose("h2", "Leads to");
        for (const u of unlocks) link(article, u.id);
      }
    } else {
      article.classList.add("rl-graph-page");
      const controls = add(article, "div", "rl-graph-tabs");
      const mode = !notes.length ? "course" : (state.graph ?? "notes");
      for (const [kind, title] of [
        ["notes", "Study notes"],
        ["course", "Curriculum"],
      ] as const) {
        const b = action(controls, title, () => {
          state.graph = kind;
          draw();
          center.querySelector<HTMLElement>(".rl-graph")?.focus({ preventScroll: true });
        });
        b.setAttribute("aria-pressed", String(kind === mode));
        b.disabled = kind === "notes" && !notes.length;
      }
      const stage = add(article, "div", "rl-stage");
      graphNodes(stage, mode === "course" ? courseNodes : noteNodes, select, state.cameras[mode]);
      add(article, "small", "", "Drag to pan or move a node · Scroll to zoom · Select to open");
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
    if (id === "graph") {
      add(
        guide.querySelector("span")!,
        "span",
        "",
        " · " + (notes.length && state.graph !== "course" ? "Notes" : "Units"),
      );
      for (const n of notes.length && state.graph !== "course" ? noteNodes : courseNodes) link(jumps, n.id);
    }
    for (const h of article.querySelectorAll("h2")) {
      action(jumps, h.textContent ?? "", () => {
        hideDrawers();
        paper.scrollTop =
          h.getBoundingClientRect().top - paper.getBoundingClientRect().top + paper.scrollTop - 22;
        paper.focus({ preventScroll: true });
      });
    }
    if (id !== "graph") {
      const local = add(outline, "div", "rl-links");
      const current = note ?? (unit ? undefined : activeNote);
      const related = current?.id ?? unit?.id ?? v.companion.active.id;
      const useNotes = !!current;
      action(
        local,
        "Graph view",
        () => {
          state.graph = useNotes ? "notes" : "course";
          select("graph");
        },
        "graph",
      );
      const nodes = useNotes ? noteNodes : courseNodes;
      const here = nodes.find((n) => n.id === related);
      if (here && (here.links.length || nodes.some((n) => n.links.includes(related)))) {
        const nearby = nodes.filter(
          (n) => n.id === related || n.links.includes(related) || here.links.includes(n.id),
        );
        const mini = add(local, "div", "rl-mini");
        graphNodes(
          mini,
          nearby.map((n) => ({ ...n, active: n === here })),
          select,
          undefined,
          true,
        );
      }
      add(local, "div", "rl-backlinks", "Linked mentions");
      const refs = useNotes ? relatedNotes(related) : unitNotes(related);
      for (const ref of refs.slice(0, 5)) link(local, ref.id);
      if (!refs.length && id !== related && titles.has(related)) link(local, related);
      else if (!refs.length) add(local, "small", "", "No linked discussions.");
    }
    add(status, "span", "", "T3  ·  Local checkpoint " + v.revision).setAttribute("role", "status");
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
