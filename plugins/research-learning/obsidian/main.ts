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
      await w.revealLeaf(leaf);
    };
    this.addRibbonIcon("network", "Explore Learner", open);
    this.addCommand({ id: "open-map", name: "Open study map", callback: open });
    this.addCommand({
      id: "open-next",
      name: "Open recommended note",
      callback: async () => {
        try {
          const index = parse(await readMap(this.app));
          const e = index.entries.find((e) => e.path === index.recommendation?.path);
          if (e) return await openNote(this.app.workspace.getLeaf("tab"), e);
        } catch {
          /* Map shows sync recovery. */
        }
        await open();
      },
    });
  }
}
async function openNote(leaf: WorkspaceLeaf, e: Entry) {
  const note = leaf.view.app.vault.getAbstractFileByPath(e.path);
  if (note instanceof TFile && note.extension === "md") await leaf.openFile(note);
  else new Notice("Note unavailable. Check for a moved file or a sync conflict.");
}

class MapView extends ItemView {
  private camera = graphState();
  private subject = "";
  private key = "";
  private reading = false;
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
    this.contentEl.classList.add("learner-map");
    this.registerInterval(
      window.setInterval(() => {
        if (this.contentEl.isShown()) void this.refresh();
      }, 2500),
    );
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        this.key = "";
      }),
    );
    await this.refresh();
  }
  async refresh() {
    if (this.reading) return;
    this.reading = true;
    try {
      const raw = await readMap(this.app);
      const index = parse(raw);
      const key = raw + index.entries.map(status).join();
      if (this.key === key) return;
      this.render(index);
      this.key = key;
    } catch {
      this.contentEl.setText("Waiting for Learner. Ask T3 to sync your vault or check for a sync conflict.");
      this.key = "";
    } finally {
      this.reading = false;
    }
  }
  render(index: Index) {
    const root = this.contentEl;
    const focused = (root.ownerDocument.activeElement as HTMLElement | null)?.dataset?.node;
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
    const subjects = new Set(index.entries.map((e) => e.subject));
    if (!subjects.has(this.subject)) this.subject = "";
    if (subjects.size > 1) {
      const select = header.createEl("select", { attr: { "aria-label": "Filter by subject" } });
      for (const s of ["", ...subjects]) select.createEl("option", { text: s || "All subjects", value: s });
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
      root.createEl("p", { text: "Start a discussion in T3. Your first concept will appear here." });
      return;
    }
    const rec = index.recommendation;
    const selected = entries.find((e) => e.path === rec?.path);
    const open = (e: Entry) => void openNote(this.app.workspace.getLeaf("tab"), e);
    if (rec && (selected || !this.subject)) {
      const next = root.createDiv("learner-next");
      next.createEl("small", { text: "Next in T3" });
      if (selected) next.createEl("button", { text: selected.concept }).onclick = () => open(selected);
      else next.createEl("strong", { text: String(rec.title) });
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
    if (focused)
      Array.from(panel.querySelectorAll<SVGGElement>("[data-node]"))
        .find((e) => e.dataset.node === focused)
        ?.focus({ preventScroll: true });
  }
}
