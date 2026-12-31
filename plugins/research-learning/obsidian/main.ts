import { ItemView, Notice, Plugin, TFile, type WorkspaceLeaf } from "obsidian";
import { graphState, graphNodes } from "../src/graph.ts";

type Entry = {
  path: string;
  subject: string;
  concept: string;
  links: string[];
  gaps: number;
  pending: boolean;
  recallAt?: string;
  unit?: {
    title: string;
    level: number | null;
    target: number;
    checks: number;
    due: boolean;
    repair: boolean;
    ready: boolean;
  };
};
type Index = {
  schema: 1;
  revision: number;
  locked: boolean;
  disabled?: boolean;
  conflicts?: number;
  entries: Entry[];
  recommendation?: { op: string; title: string; path?: string; reason: string };
};
const viewType = "learner-companion";
const file = ".learner/index.json";
async function readMap(app: Plugin["app"]) {
  const disk = app.vault.adapter;
  if (await disk.exists(".learner/paused"))
    return JSON.stringify({ schema: 1, revision: 0, locked: true, disabled: true });
  const raw = await disk.read(file);
  if (await disk.exists(".learner/paused")) throw Error();
  return raw;
}
const status = (e: Entry) =>
  e.gaps
    ? "Revisit"
    : e.recallAt && Date.parse(e.recallAt) <= Date.now()
      ? "Due"
      : e.pending
        ? "Open"
        : "Studying";
const colors = {
  Revisit: "var(--color-orange)",
  Due: "var(--color-blue)",
  Open: "var(--text-accent)",
  Studying: "var(--text-muted)",
};
function parse(raw: string): Index {
  const index: Index = JSON.parse(raw);
  if (index.schema !== 1 || !Number.isSafeInteger(index.revision) || typeof index.locked !== "boolean")
    throw Error();
  if (index.locked) return { ...index, entries: [] };
  if (
    !Array.isArray(index.entries) ||
    !index.entries.every(
      (e) =>
        e &&
        typeof e.path === "string" &&
        /^[^.\\/][^\\/]*\/[^.\\/][^\\/]*\.md$/.test(e.path) &&
        typeof e.subject === "string" &&
        typeof e.concept === "string" &&
        Array.isArray(e.links) &&
        e.links.every((l) => typeof l === "string") &&
        Number.isSafeInteger(e.gaps),
    )
  )
    throw Error();
  return index;
}

export default class Companion extends Plugin {
  async onload() {
    this.registerView(viewType, (leaf) => new MapView(leaf));
    const open = async () => {
      const w = this.app.workspace;
      let leaf: WorkspaceLeaf | null = w.getLeavesOfType(viewType)[0] ?? null;
      if (!leaf) {
        leaf = w.getLeaf("tab");
        await leaf.setViewState({ type: viewType, active: true });
      }
      if (leaf.view instanceof MapView) await leaf.view.refresh();
      await w.revealLeaf(leaf);
    };
    this.addRibbonIcon("network", "Explore Learner", open);
    this.addCommand({ id: "open-map", name: "Open study map", callback: open });
    this.addCommand({
      id: "open-next",
      name: "Open recommended note",
      callback: async () => {
        if (await openNote(this.app)) return;
        await open();
      },
    });
  }
}
// Always authorize navigation from a fresh index, even for an already drawn
// node, a hidden tab or a callback left over from before an assessment.
async function openNote(app: Plugin["app"], target?: string) {
  try {
    const index = parse(await readMap(app));
    const path = target ?? index.recommendation?.path;
    if (index.locked || !path || !index.entries.some((e) => e.path === path)) return false;
    const note = app.vault.getAbstractFileByPath(path);
    if (!(note instanceof TFile) || note.extension !== "md") {
      new Notice("Note unavailable. Check for a moved file or a sync conflict.");
      return false;
    }
    await app.workspace.getLeaf("tab").openFile(note);
    return true;
  } catch {
    return false;
  }
}

class MapView extends ItemView {
  private camera = graphState();
  private subject = "";
  private key = "";
  private lastRaw = "";
  private deadline = 0;
  private sequence = 0;
  private reading = false;
  private closed = false;
  private async navigate(path: string) {
    if (!(await openNote(this.app, path))) await this.refresh();
  }
  private clear() {
    this.key = "";
    this.lastRaw = "";
    this.camera = graphState();
    this.subject = "";
    this.contentEl.empty();
  }
  async onClose() {
    this.closed = true;
    this.sequence++;
    this.clear();
  }
  getViewType() {
    return viewType;
  }
  getDisplayText() {
    return "Study map";
  }
  getIcon() {
    return "network";
  }
  async onOpen() {
    this.closed = false;
    this.contentEl.classList.add("learner-map");
    this.registerInterval(
      window.setInterval(() => {
        if (this.contentEl.isShown() && !this.reading) return this.refresh();
      }, 2500),
    );
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        this.lastRaw = "";
      }),
    );
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        if (leaf === this.leaf) return this.refresh();
        else if (!this.contentEl.isShown()) {
          this.sequence++;
          this.reading = false;
          this.key = "";
          this.lastRaw = "";
          this.contentEl.empty();
        }
      }),
    );
    await this.refresh();
  }
  async refresh() {
    if (this.closed) return;
    const request = ++this.sequence;
    this.reading = true;
    try {
      const raw = await readMap(this.app);
      if (this.sequence !== request) return;
      if (raw === this.lastRaw && Date.now() < this.deadline) return;
      const index = parse(raw);
      let deadline = Infinity;
      const now = Date.now();
      const visible = index.entries.map((e) => {
        const recall = e.recallAt && Date.parse(e.recallAt);
        if (recall && recall > now) deadline = Math.min(deadline, recall);
        return [e, status(e), Object.keys(this.app.metadataCache.resolvedLinks[e.path] ?? {})];
      });
      // Revisions also change on unrelated journal writes. Do not interrupt
      // keyboard focus, scrolling or a drag when the visible map is unchanged.
      const key = JSON.stringify([
        index.locked,
        index.disabled,
        index.recommendation,
        index.conflicts,
        visible,
      ]);
      if (this.key !== key) this.render(index);
      this.key = key;
      this.deadline = deadline;
      this.lastRaw = raw;
    } catch {
      if (this.sequence !== request) return;
      this.clear();
      this.contentEl.setText("Waiting for Learner. Ask T3 to sync your vault or check for a sync conflict.");
    } finally {
      if (this.sequence === request) {
        this.reading = false;
      }
    }
  }
  render(index: Index) {
    const root = this.contentEl;
    const focus = root.ownerDocument.activeElement as HTMLElement | null;
    const focused = focus && root.contains(focus) ? (focus.dataset.node ?? focus.dataset.control) : undefined;
    const scroll = root.scrollTop;
    root.empty();
    if (index.locked) {
      this.camera = graphState();
      this.subject = "";
      root.createEl("p", {
        text: index.disabled
          ? "Study map hidden during checks or while sync is paused."
          : "Independent check in progress. Return to T3 to finish it.",
      });
      return;
    }
    const header = root.createDiv("learner-head");
    header.createEl("h2", { text: "Study map" });
    if (index.conflicts)
      root.createEl("p", {
        text: "Some notes have local edits or moved files. Ask T3 to check sync conflicts.",
      });
    const subjects = new Set(index.entries.map((e) => e.subject));
    if (!subjects.has(this.subject)) this.subject = "";
    if (subjects.size > 1) {
      const select = header.createEl("select", { attr: { "aria-label": "Filter by subject" } });
      for (const s of ["", ...subjects]) select.createEl("option", { text: s || "All subjects", value: s });
      select.dataset.control = "subjects";
      select.value = this.subject;
      select.onchange = () => {
        this.subject = select.value;
        this.camera = graphState();
        this.render(index);
        root.querySelector("select")?.focus();
      };
    }
    const entries = index.entries.filter((e) => !this.subject || e.subject === this.subject);
    if (!entries.length) {
      if (index.conflicts) return;
      root.createEl("p", { text: "Start a discussion in T3. Your first concept will appear here." });
      return;
    }
    const rec = index.recommendation;
    const selected = entries.find((e) => e.path === rec?.path);
    const open = (e: Entry) => this.navigate(e.path);
    if (rec && (selected || !this.subject)) {
      const next = root.createDiv("learner-next");
      next.createEl("small", { text: "Next in T3" });
      if (selected) {
        const button = next.createEl("button", { text: selected.concept });
        button.dataset.control = "recommendation";
        button.onclick = () => open(selected);
      } else next.createEl("strong", { text: String(rec.title) });
      next.createEl("p", { text: String(rec.reason) });
    }
    const panel = root.createDiv("learner-plot");
    const paths = new Set(entries.map((e) => e.path));
    const nodes = entries.map((e) => ({
      id: e.path,
      title: e.concept,
      subject: e.subject,
      active: e === selected,
      color: colors[status(e)],
      links: [
        ...new Set([...e.links, ...Object.keys(this.app.metadataCache.resolvedLinks[e.path] ?? {})]),
      ].filter((p) => paths.has(p)),
    }));
    graphNodes(
      panel,
      nodes,
      (id) => {
        const e = entries.find((e) => e.path === id);
        if (e) open(e);
      },
      this.camera,
    );
    const legend = root.createDiv("learner-key");
    for (const [label, color] of Object.entries(colors))
      legend.createSpan({ text: label }).style.setProperty("--tone", color);
    const list = root.createDiv("learner-notes");
    for (const e of entries) {
      const row = list.createEl("button", { cls: "learner-row" });
      row.dataset.control = "row:" + e.path;
      row.onclick = () => open(e);
      const title = row.createSpan({ text: e.concept });
      title.createEl("small", {
        text:
          e.subject +
          (e.pending ? " · Question open" : "") +
          (e.gaps ? " · " + e.gaps + " open " + (e.gaps === 1 ? "gap" : "gaps") : ""),
      });
      const score = e.unit?.level == null ? "Unassessed" : "Level " + e.unit.level + " / 5";
      const end = row.createSpan({ text: status(e) });
      end.style.setProperty("--tone", colors[status(e)]);
      end.createEl("small", {
        text: e.unit
          ? "Unit · " +
            e.unit.title +
            " · " +
            score +
            (e.unit.repair ? " · Repair" : e.unit.due ? " · Due" : e.unit.ready ? " · Target met" : "")
          : "Discussion only",
      });
      if (e.unit) row.title = e.unit.checks + " reviewed unit checks · Target " + e.unit.target;
    }
    root.scrollTop = scroll;
    if (focused)
      Array.from(root.querySelectorAll<HTMLElement | SVGGElement>("[data-node],[data-control]"))
        .find((e) => (e.dataset.node ?? e.dataset.control) === focused)
        ?.focus({ preventScroll: true });
  }
}
