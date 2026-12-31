import { renderAnswer } from "./overview.ts";
import { follow } from "./live.ts";
import { notebook, notebookState } from "./notebook.ts";
import { attachPreview, renderProse } from "./math.ts";
import type { PluginFrontendContext } from "learnharness-plugin-api";
import type { Snapshot } from "./backend.ts";
type Args = Record<string, unknown>;
const pages = ["Today", "Build", "Discover", "Journal", "Assess", "Progress", "Settings", "Overview"];
const names = (key: string) => key.replace(/([A-Z])/g, " $1").replace(/^./, (x) => x.toUpperCase());
function download(name: string, body: string) {
  const a = document.createElement("a"),
    url = URL.createObjectURL(new Blob([body], { type: "text/plain" }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function mount(
  ctx: PluginFrontendContext,
  host: HTMLElement,
  signal: AbortSignal,
  start: string,
  session?: string,
) {
  const root = document.createElement("div");
  root.className = "rl";
  host.append(root);
  const side = start === "Panel";
  const book = notebookState();
  // The host reserves Tab. Keep navigation local to this mounted surface.
  root.tabIndex = -1;
  root.setAttribute("role", "region");
  root.setAttribute(
    "aria-label",
    "Research Learning. Option or Alt and arrows move through controls. Space activates.",
  );
  root.addEventListener(
    "keydown",
    (event) => {
      if (
        event.isComposing ||
        !event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        !["ArrowDown", "ArrowUp"].includes(event.key)
      )
        return;
      const controls = Array.from(
        root.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input,select,textarea,summary,svg [role=button]",
        ),
      ).filter((node) => node.getClientRects().length);
      if (!controls.length) return;
      event.preventDefault();
      event.stopPropagation();
      const index = controls.indexOf(document.activeElement as HTMLElement);
      const direction = event.key === "ArrowDown" ? 1 : -1;
      controls[(index + direction + controls.length) % controls.length]?.focus();
    },
    { signal },
  );
  let page = start,
    data: Snapshot,
    replyDraft: { id: string; answer: string; confidence: string } | undefined,
    chain = Promise.resolve(),
    timer: ReturnType<typeof setTimeout> | undefined;
  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = "",
    parent: HTMLElement = root,
    cls = "",
  ) {
    const node = document.createElement(tag);
    if (text && (["h1", "h2", "p", "dd", "summary", "small"].includes(tag) || cls === "rl-feedback"))
      renderProse(node, text);
    else node.textContent = text;
    node.className = cls;
    parent.append(node);
    return node;
  }
  const notice = el("div", "", root, "rl-notice");
  notice.setAttribute("role", "alert");
  const body = el("div", "", root, "rl-body");
  const text = (v: string, parent: HTMLElement = body) => el("p", v, parent);
  const small = (v: string, parent: HTMLElement = body) => el("small", v, parent);
  const heading = (v: string, parent: HTMLElement = body) => el("h2", v, parent);
  const row = (parent: HTMLElement = body) => el("div", "", parent, "rl-row");
  function details(label: string, parent: HTMLElement = body) {
    const box = el("details", "", parent);
    el("summary", label, box);
    return box;
  }
  function button(parent: HTMLElement, label: string, fn: () => unknown, primary = false) {
    const b = el("button", label, parent, primary ? "rl-primary" : "");
    b.type = "button";
    b.onclick = () => {
      try {
        Promise.resolve(fn()).catch(error);
      } catch (e) {
        error(e);
      }
    };
    return b;
  }
  function input(parent: HTMLElement, key: string, label: string, value = "", kind = "text") {
    const l = el("label", label, parent);
    const f = kind === "area" ? el("textarea", "", l) : el("input", "", l);
    if (f instanceof HTMLInputElement) f.type = kind;
    f.name = key;
    f.value = value;
    if (f instanceof HTMLTextAreaElement && key !== "code") attachPreview(f, parent);
    return f;
  }
  function select(parent: HTMLElement, label: string, values: string[][], value: string) {
    const f = el("select", "", el("label", label, parent));
    for (const [key, title] of values) el("option", title ?? key, f).value = key!;
    f.value = value;
    return f;
  }
  function error(e: unknown) {
    if (signal.aborted) return;
    notice.textContent = e instanceof Error ? e.message : "Unable to save.";
    button(notice, "Reload", () => send("read"));
  }
  const call = <T>(op: string, args: Args = {}) =>
    ctx.call<T>("study", { ...args, op, revision: data?.revision ?? 0 });
  function send(op: string, args: Args = {}, next = page) {
    clearTimeout(timer);
    const revision = data?.revision;
    const pendingTask = data?.task;
    chain = chain
      .then(async () => {
        if (signal.aborted) return;
        if (
          op !== "read" &&
          revision !== data?.revision &&
          (!pendingTask ||
            pendingTask.id !== data.task?.id ||
            pendingTask.index !== data.task.index ||
            pendingTask.status !== data.task.status)
        )
          return;
        notice.replaceChildren();
        const response = await call<Snapshot>(op, args);
        if (signal.aborted) return;
        data = response;
        if (op === "draft") {
          const status = body.querySelector("[role=status]");
          if (status) status.textContent = "Saved locally";
          return;
        }
        page = next;
        render();
      })
      .catch(error);
    return chain;
  }
  // If a separate client starts a check, keep edited fields in memory only.
  // Stale forms may be copied after the check, never submitted over a newer revision.
  const edited = new Set<HTMLInputElement | HTMLTextAreaElement>();
  let interrupted: { profile: string; page: string; fields: [string, string][] } | undefined;
  body.addEventListener(
    "input",
    (event) => {
      const field = event.target;
      if (
        (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
        field.name &&
        !["file", "password", "checkbox"].includes(field.type)
      )
        edited.add(field);
    },
    { capture: true, signal },
  );
  function sync(revision?: number) {
    chain = chain
      .then(async () => {
        if (signal.aborted || (revision !== undefined && revision <= data?.revision)) return;
        const response = await call<Snapshot>("read");
        if (signal.aborted) return;
        if (page !== "Overview" && data) {
          if (response.revision === data.revision) return;
          const sameCheck =
            (data.task && data.task.id === response.task?.id) ||
            (data.active && data.active.id === response.active?.id);
          if (!response.view && data.view && edited.size) {
            interrupted = {
              profile: data.view.profile,
              page,
              fields: [...edited].filter((f) => f.isConnected && f.value).map((f) => [f.name, f.value]),
            };
          }
          // Never silently rebase an editor over an external write.
          if (
            (!side || edited.size) &&
            ((response.view && data.view && response.view.profile === data.view.profile) || sameCheck)
          ) {
            notice.textContent = "T3 changed this session. Copy unsaved work before reloading.";
            button(notice, "Reload", () => send("read"));
            return;
          }
          if (!side) page = "Overview";
          clearTimeout(timer);
        }
        const scroll = root.scrollTop;
        const panes = [".rl-paper", ".rl-tree", ".rl-outline"].map(
          (selector) => [selector, body.querySelector(selector)?.scrollTop ?? 0] as const,
        );
        const search = body.querySelector<HTMLInputElement>(".rl-tree input");
        const position = search && search === document.activeElement ? search.selectionStart : null;
        const open = new Set(
          [...body.querySelectorAll("details[open]")].map((d) => d.getAttribute("data-key")),
        );
        const focused = document.activeElement;
        const graphNode = body.contains(focused) ? focused?.getAttribute("data-node") : undefined;
        const key = focused?.closest("details")?.getAttribute("data-key");
        const label = body.contains(focused) && focused?.tagName === "BUTTON" ? focused.textContent : null;
        notice.replaceChildren();
        data = response;
        render(true);
        for (const box of body.querySelectorAll("details[data-key]")) {
          if (open.has(box.getAttribute("data-key"))) box.setAttribute("open", "");
          if (key === box.getAttribute("data-key"))
            box.querySelector("summary")?.focus({ preventScroll: true });
        }
        if (graphNode)
          [...body.querySelectorAll<SVGGElement>("[data-node]")]
            .find((g) => g.dataset.node === graphNode)
            ?.focus({ preventScroll: true });
        if (label)
          [...body.querySelectorAll("button")]
            .find((b) => b.textContent === label)
            ?.focus({ preventScroll: true });
        if (data.view) {
          root.scrollTop = scroll;
          for (const [selector, y] of panes) {
            const pane = body.querySelector(selector);
            if (pane) pane.scrollTop = y;
          }
          if (position !== null) {
            const query = body.querySelector<HTMLInputElement>(".rl-tree input");
            query?.focus({ preventScroll: true });
            query?.setSelectionRange(position, position);
          }
        }
      })
      .catch(error);
    return chain;
  }
  function go(target: string) {
    if (target === "Overview") {
      book.tab = "home";
      return send("read", {}, target);
    }
    page = target;
    render();
  }
  function render(background = false) {
    draw();
    if (!background && !side && !root.contains(document.activeElement)) {
      const target =
        body.querySelector<HTMLElement>(".rl-tabs [aria-current],nav [aria-current]") ??
        body.querySelector<HTMLElement>("textarea,button");
      target?.focus({ preventScroll: true });
    }
    if (!side && page !== "Overview") small("Alt / Option + ↑ ↓ moves focus · Space activates");
  }
  function draw() {
    edited.clear();
    body.replaceChildren();
    root.scrollTop = 0;
    const { task: t, view: v, active } = data;
    body.classList.toggle("rl-wide", page === "Overview" && !!v);
    if (page === "Overview" && (active || t)) {
      const check = el("div", "", body, "rl-check");
      small("T3   /   IN PROGRESS", check);
      el(
        "h1",
        active
          ? "Independent teach-back"
          : t?.mode === "assess"
            ? "Independent assessment"
            : t?.stage === "placement"
              ? "Placement"
              : "Practice",
        check,
      );
      if (t)
        text(
          t.status === "submitted" ? "Answers sealed" : "Question " + (t.index + 1) + " of " + t.total,
          check,
        );
      small("Continue in T3. Your overview will return when this check ends.", check);
      button(check, "Exercises", () => go("Today"));
      return;
    }
    if (active) {
      heading("Independent teach-back");
      if (side) return;
      text(active.question);
      const response = input(body, "answer", "Explanation and boundary case", "", "area");
      button(
        body,
        "Commit explanation",
        () => send("teach-submit", { id: active.id, answer: response.value }, "Assess"),
        true,
      );
      button(body, "Leave", () => send("teach-leave", { id: active.id }, "Assess"));
      return;
    }
    if (t) {
      const exam = t.mode === "assess",
        place = t.stage === "placement";
      if (side) {
        heading("Current check");
        text(exam ? "Independent assessment in progress." : t.question);
        small("Help " + t.help);
        return;
      }
      small(
        (exam
          ? "Independent assessment"
          : place
            ? "Placement · feedback after the last question"
            : t.stage === "repair"
              ? "Reconstruct the reasoning"
              : "Recall") +
          "   /   " +
          (t.index + 1) +
          " of " +
          t.total,
      );
      if (t.status === "submitted") {
        heading("Answers sealed");
        text("Your submission is saved. Grading runs locally and can be retried.");
        button(body, "Grade", () => send("grade", {}, "Assess"), true);
        return;
      }
      el("h1", t.question, body);
      if (t.prompt) text(t.prompt);
      if (t.coachStatus) small(t.coachStatus + " · " + t.calls + " model calls");
      const answer = input(body, "answer", "Your answer", t.entry.answer, "area");
      const thinking = input(
        body,
        "thinking",
        "Reasoning or scratch work · optional",
        t.entry.thinking,
        "area",
      );
      const confidence = input(
        body,
        "confidence",
        "Confidence · 0–100% (optional)",
        String(t.entry.confidence === undefined ? "" : Math.round(100 * t.entry.confidence)),
        "number",
      );
      const fields = () => ({
        answer: answer.value,
        thinking: thinking.value,
        confidence: confidence.value,
        taskId: t.id,
      });
      const status = small("Saved locally · started " + new Date(t.started).toLocaleTimeString());
      status.setAttribute("role", "status");
      for (const x of [answer, thinking, confidence])
        x.oninput = () => {
          clearTimeout(timer);
          status.textContent = "Saving…";
          timer = setTimeout(() => send("draft", fields()), 350);
        };
      const controls = row();
      if (exam) {
        if (t.index) button(controls, "Previous", () => send("previous", fields()));
        const last = t.index === t.total - 1;
        button(controls, last ? "Submit" : "Next", () => send(last ? "submit" : "next", fields()), true);
        button(controls, "Leave", () => {
          if (confirm("Abandon this attempt and retire its questions?")) return send("leave", {}, "Assess");
        });
      } else {
        const submit = () => {
          const command = answer.value.toLowerCase().trim();
          if (command === "just tell me") return send("tell");
          if (command === "harder" || command === "easier") return send(command, { ...fields(), answer: "" });
          if (command === "skip") return send("skip");
          if (["save state", "pause", "show progress"].includes(command))
            return send(
              "pause",
              { ...fields(), answer: "" },
              command === "show progress" ? "Progress" : "Today",
            );
          return send("answer", fields(), "Today");
        };
        button(controls, "Continue", submit, true);
        if (!place && t.help >= 2) button(controls, "Hint", () => send("hint", fields()));
        if (!place && t.stage !== "review") {
          button(controls, "Just tell me", () => send("tell", {}, "Today"));
          if (t.help > 0) button(controls, "Harder", () => send("harder", fields()));
          if (t.help < 4) button(controls, "Easier", () => send("easier", fields()));
        }
        if (t.preview) {
          const opt = details("Optional reasoning prompt");
          text(
            "The configured Cheap slot can select a prompt. No draft or learner history is sent. Provider charges may apply. Two calls maximum for this item, up to 64 output tokens each.",
            opt,
          );
          el("pre", t.preview, opt);
          const limit = select(
            opt,
            "Allow calls for this request",
            [
              ["0", "Local only"],
              ["1", "One"],
              ["2", "Two · retry only on invalid format"],
            ].slice(0, 3 - t.calls),
            "0",
          );
          button(opt, "Request prompt", () =>
            send("coach", { ...fields(), preview: t.preview, budget: Number(limit.value) }),
          );
          button(opt, "Cancel request", () => call("cancel"));
        }
        button(controls, "Pause", () => send("pause", fields(), "Today"));
        button(controls, "Skip", () => send("skip", {}, "Today"));
      }
      answer.focus();
      return;
    }
    if (!v) return;
    const focus = v.map.find((x) => x.id === v.focus)!;
    const options = v.map.map((m) => [m.id, m.title]);
    const discussion = v.dialogue ?? [];
    const latest = discussion.at(-1);
    const pending = latest?.answer === undefined ? latest : undefined;
    if (replyDraft?.id !== pending?.id) replyDraft = undefined;
    if (!side && page !== "Overview") {
      const nav = el("nav", "", body);
      for (const p of pages) {
        const b = button(nav, p, () => go(p));
        if (page === p) b.setAttribute("aria-current", "page");
      }
    }
    if (v.recovery) text(v.recovery);
    if (interrupted?.profile !== v.profile) interrupted = undefined;
    if (interrupted?.fields.length) {
      const box = details("Unsaved " + interrupted.page + " draft · copy before closing");
      box.className = "rl-interrupted";
      box.dataset.key = "interrupted";
      for (const [key, value] of interrupted.fields) {
        small(names(key), box);
        el("pre", value, box);
      }
      button(box, "Dismiss draft", () => {
        interrupted = undefined;
        box.remove();
      });
    }
    if (page === "Overview") {
      notebook(body, v, book, go, sync);
      return;
    }
    if (v.feedback && page !== "Discover") el("div", v.feedback, body, "rl-feedback");
    const choose = () => {
      const f = select(body, "Focus", options, v.focus);
      f.onchange = () => send("focus", { id: f.value });
    };
    if (page === "Today") {
      if (pending) {
        small(
          "T3 DISCUSSION   /   UNGRADED" +
            (pending.assisted ? "   /   WITH HELP" : "") +
            (pending.imported ? "   /   IMPORTED" : ""),
        );
        el("h1", pending.topic, body);
        text(pending.question);
        if (pending.assisted && pending.note) text(pending.note);
        const answer = input(body, "reply", "Your reasoning", replyDraft?.answer, "area");
        answer.maxLength = 12000;
        const confidence = input(
          body,
          "confidence",
          "Confidence · 0–100% (optional)",
          replyDraft?.confidence,
          "number",
        ) as HTMLInputElement;
        confidence.min = "0";
        confidence.max = "100";
        confidence.step = "any";
        const actions = row();
        const save = button(
          actions,
          "Save response",
          () => {
            if (!confidence.reportValidity()) return;
            return send("reply", { id: pending.id, answer: answer.value, confidence: confidence.value });
          },
          true,
        );
        save.disabled = !answer.value.trim();
        answer.oninput = confidence.oninput = () => {
          replyDraft = { id: pending.id, answer: answer.value, confidence: confidence.value };
          save.disabled = !answer.value.trim();
        };
        button(actions, "Refresh from T3", () => send("read"));
        button(actions, "Skip question", () => {
          if (confirm("Close this question and discard any unsaved response?"))
            return send("close-question", { id: pending.id });
        });
        small("Save here or answer in T3. Return to T3 for the next question.");
      } else if (latest) {
        const actions = row();
        small("Continue the discussion in T3.", actions);
        button(actions, "Refresh from T3", () => send("read"));
      }
      small(v.focus === "probability" ? "PROBABILITY" : "FROM GRADIENTS TO TRANSFORMER RESEARCH");
      el(pending ? "h2" : "h1", focus.title, body);
      text(v.goal || focus.objective);
      const edit = details(v.minutes + " minutes today · " + (v.milestone || "Set a weekly milestone"));
      const goal = input(edit, "goal", "Long-term capability", v.goal),
        milestone = input(edit, "milestone", "Weekly deliverable", v.milestone),
        deadline = input(edit, "deadline", "Due", v.deadline, "date"),
        minutes = input(edit, "minutes", "Available minutes", String(v.minutes), "number");
      const g = v.goals?.find((x) => x.id === v.focus);
      const application = input(edit, "application", "Application", g?.application ?? v.brief, "area"),
        pass = input(edit, "pass", "Pass condition", g?.pass ?? "");
      button(edit, "Update plan", () =>
        send("plan", {
          application: application.value,
          pass: pass.value,
          goal: goal.value,
          milestone: milestone.value,
          minutes: minutes.value,
          deadline: deadline.value,
        }),
      );
      if (v.goals?.length) {
        const goals = details("Saved goals");
        for (const g of v.goals)
          button(goals, (g.goal || g.id) + " · " + (g.deadline || "open"), () => send("focus", { id: g.id }));
      }
      for (const x of v.saved)
        button(body, "Resume " + x.skill + " · " + x.stage, () => send("resume", { id: x.id }));
      for (const p of v.projects)
        button(body, "Return to " + p.id + (p.blocker ? " · blocked on " + p.blocker : ""), () =>
          send("return", { id: p.id }, "Build"),
        );
      v.activities.forEach((a, i) => {
        const box =
          i === 0 && !pending
            ? el("section", "", body)
            : details(names(a.op) + " · " + a.id + " · " + a.minutes + " min");
        if (!i && !pending) {
          small("UP NEXT   /   " + a.minutes + " MIN", box);
          heading(v.map.find((x) => x.id === a.id)!.title, box);
        }
        text(a.reason.replace(focus.objective, "").trim(), box);
        const r = row(box);
        button(
          r,
          "Continue",
          () =>
            send(
              a.op,
              { id: a.id, dimension: "dimension" in a ? a.dimension : undefined },
              a.op === "build" ? "Build" : "Today",
            ),
          true,
        );
        button(r, v.pin === a.id ? "Unpin" : "Pin", () => send("pin", { id: v.pin === a.id ? "" : a.id }));
        const alternative = v.activities.find((x) => x.id !== a.id);
        if (i === 0 && alternative) button(r, "Swap", () => send("pin", { id: alternative.id }));
        button(r, "Postpone", () => send("postpone", { id: a.id }));
      });
      small(v.due.length + " due · " + v.reserve + " min for exploration · " + v.left + " min free");
      heading("Explore");
      choose();
      const actions = row();
      button(actions, "Learn", () => send("learn"), true);
      button(actions, "Practice", () => send("practice"));
      button(actions, "Read explanation", () => send("explain"));
      button(actions, v.interests?.includes(v.focus) ? "Remove interest" : "Add interest", () =>
        send("interest", { id: v.focus }),
      );
      button(actions, "Native sessions", () => ctx.app.openHome());
      const help = select(
        body,
        "Assistance · " + v.policy,
        [
          ["auto", "Automatic · fade with success"],
          ["4", "4 · Guided"],
          ["3", "3 · Milestones"],
          ["2", "2 · Hint on request"],
          ["1", "1 · Critique after commitment"],
          ["0", "0 · Silent"],
        ],
        String(v.support[v.focus] ?? "auto"),
      );
      help.onchange = () => send("support", { help: help.value });
      const commands = details("Study commands");
      const command = input(
        commands,
        "command",
        "show progress · save state · resume from: ID · challenge grade · harder · easier",
      );
      button(commands, "Apply command", async () => {
        const raw = command.value.trim(),
          cmd = raw.toLowerCase();
        if (cmd === "show progress" || cmd === "challenge grade") return go("Progress");
        if (cmd === "save state")
          return download("research-learning.json", JSON.stringify(await call("export")));
        if (cmd.startsWith("resume from:")) {
          const id = raw.slice(raw.indexOf(":") + 1).trim();
          const task = v.saved.find((x) => x.id === id || x.skill === id);
          if (!task) throw Error("Use a saved skill ID. For a portable checkpoint open Settings.");
          return send("resume", { id: task.id });
        }
        if (cmd === "harder" || cmd === "easier")
          return send("support", {
            help: String(Math.min(4, Math.max(0, (v.support[v.focus] ?? 2) + (cmd === "harder" ? -1 : 1)))),
          });
        throw Error("Unknown command. Use a listed command or the activity controls.");
      });
      for (const x of v.saved) small(x.skill + " · " + x.id, commands);
      const follow = details("Follow-on tracks");
      for (const x of v.tracks) {
        heading(x.title, follow);
        text([x.goal, x.prerequisites, x.project, x.assessment].join("\n"), follow);
      }
    }
    if (page === "Assess") {
      el("h1", "Independent assessment", body);
      choose();
      text("No hints or feedback until submission. You can leave, but the questions will be retired.");
      small(v.available + " fresh items · graded against fixed numeric references");
      const r = row();
      button(r, "Start assessment", () => send("exam"), true);
      button(r, "Mixed final", () => send("final"));
      const teachBox = details("Teach-back · level 5");
      text(
        "After level 4, explain a difficult case to a human reviewer. Complete two independent checks at least a day apart in each dimension.",
        teachBox,
      );
      for (const dimension of ["derive", "transfer"])
        button(teachBox, names(dimension), () => send("teach-start", { dimension }));
      for (const x of [...(v.teach ?? [])].reverse()) {
        const review = details(x.skill + " · " + x.dimension + " · " + (x.verdict ?? x.status));
        review.open = x.status === "submitted";
        text(x.question, review);
        text(x.answer ?? "", review);
        if (x.rubric) text(x.rubric, review);
        if (x.status === "submitted") {
          const person = input(review, "reviewer", "Reviewer name"),
            why = input(review, "reason", "Evidence against the rubric · at least 20 characters", "", "area");
          const verdict = select(review, "Verdict", [["partial"], ["pass"], ["fail"]], "partial");
          button(review, "Record review", () =>
            send("teach-review", {
              id: x.id,
              reason: why.value,
              reviewer: person.value,
              verdict: verdict.value,
            }),
          );
        } else if (x.reason) text(x.reviewer + " · " + x.reason, review);
      }
      for (const a of [...v.assessment].reverse()) {
        const box = details(a.status + " · " + new Date(a.at).toLocaleString());
        for (const result of a.results) text(result, box);
        if (a.status === "graded") button(box, "Mark reviewed", () => send("reviewed", { id: a.id }));
      }
    }
    if (page === "Build") {
      choose();
      heading("Build independently");
      text(v.brief);
      const p = v.projects.find((x) => x.id === v.focus);
      if (v.codeBrief) el("pre", v.codeBrief, body);
      if (v.advancedBrief) {
        const advanced = details("Transfer project · independent second family");
        advanced.open = v.activities.some((a) => a.id === v.focus && a.advanced);
        text(v.advancedBrief, advanced);
      }
      const plan = input(body, "plan", "Your approach and a test that could break it", p?.plan, "area");
      const code = input(body, "code", "Python · standard library", p?.code, "area");
      code.className = "rl-code";
      code.spellcheck = false;
      const draft = () => ({ plan: plan.value, code: code.value });
      const actions = row();
      button(actions, "Commit revision", () => send("commit", draft()), true);
      button(actions, "Save draft", () => send("save", draft()));
      button(actions, "Export source", () => download(v.focus + ".py", code.value));
      const detour = details("Blocked? Take a short lesson");
      const blocker = select(detour, "Missing prerequisite", options, focus.prerequisites[0] ?? focus.id);
      button(detour, "Save and switch focus", () =>
        send("block", { ...draft(), blocker: blocker.value }, "Today"),
      );
      if (!v.runner || !v.codeBrief) {
        text(
          v.codeBrief
            ? "Artifact only. Enable Docker checks in Settings."
            : "Manual project · no execution template.",
        );
      }
      if (p?.history.length) {
        const r = row();
        if (v.runner && v.codeBrief) {
          button(
            r,
            "Run committed code",
            () => {
              small("Checking in Docker…");
              return send("run");
            },
            true,
          );
          button(r, "Run transfer checks", () => send("run", { advanced: true }));
          button(r, "Cancel run", () => call("cancel"));
        }
        button(r, "Request critique", () => send("critique", draft()));
        for (const [i, x] of [...p.history.entries()].reverse()) {
          const box = details(
            "Revision " + (i + 1) + " · " + (x.result?.status ?? "saved") + " · " + x.hash.slice(0, 10),
          );
          if (i === p.history.length - 1) box.open = true;
          text(x.plan, box);
          if (x.result)
            el("pre", x.result.output + "\n" + x.result.durationMs + " ms · " + x.result.revision, box);
          const prev = p.history[i - 1]?.code.split("\n") ?? [],
            lines = x.code.split("\n");
          el(
            "pre",
            Array.from({ length: Math.max(lines.length, prev.length) }, (_, j) =>
              prev[j] === lines[j]
                ? "  " + lines[j]
                : [prev[j] !== undefined ? "- " + prev[j] : "", lines[j] !== undefined ? "+ " + lines[j] : ""]
                    .filter(Boolean)
                    .join("\n"),
            ).join("\n"),
            box,
          );
          button(box, "Load source", () => {
            code.value = x.code;
            plan.value = x.plan;
            plan.dispatchEvent(new Event("input"));
          });
        }
      }
    }
    function form(parent: HTMLElement, keys: string[]) {
      const controls = keys.map((k) =>
        input(
          parent,
          k,
          names(k),
          "",
          ["seed", "confidence", "dataset", "codeRevision", "outcome"].includes(k) ? "text" : "area",
        ),
      );
      return () => Object.fromEntries(controls.map((x) => [x.name, x.value]));
    }
    if (page === "Discover") {
      small("INVESTIGATION   /   BEFORE THE EXPERIMENT");
      el("h1", "Design a test", body);
      text(v.discovery);
      text(
        "Propose two explanations or say why only one seems viable. Record confidence as 0–100. For a manual study use “manual” for code and seed.",
      );
      const values = form(body, [
        "assumptions",
        "priorKnowledge",
        "mechanism",
        "alternativeOrReason",
        "prediction",
        "confidence",
        "intervention",
        "controls",
        "falsification",
        "baseline",
        "dataset",
        "seed",
        "codeRevision",
      ]);
      button(body, "Freeze prediction", () => send("propose", values(), "Journal"), true);
    }
    if (page === "Journal") {
      if (discussion.length) {
        const history = details("T3 discussion · " + discussion.length);
        small("Ungraded questions and responses, newest first.", history);
        // Keep personal notes out of the rendered page until requested.
        history.ontoggle = () => {
          if (!history.open || history.querySelector("details")) return;
          for (const turn of [...discussion].reverse().sort((a, b) => b.at.localeCompare(a.at))) {
            const entry = details(new Date(turn.at).toLocaleString() + " · " + turn.topic, history);
            if (turn.imported) small("Imported from a checkpoint", entry);
            text(turn.question, entry);
            if (turn === pending) button(entry, "Answer on Today", () => go("Today"));
            else if (turn.answer) {
              small("Your response", entry);
              renderAnswer(entry, turn.answer);
            } else small("Skipped", entry);
            if (turn.confidence !== undefined) small("Confidence · " + turn.confidence + "%", entry);
            if (turn.assisted) small("Received help", entry);
            if (turn.feedbackAt) small("Feedback after response", entry);
            if (turn.note) text(turn.note, entry);
            if (turn.gap) text("Tutor observation · " + turn.gap, entry);
            if (turn.resolves) small("Addressed an earlier observation", entry);
          }
        };
      }
      heading("Experiment journal");
      button(body, "New investigation", () => go("Discover"));
      if (!v.experiments.length)
        text("Choose a unit on Today, then freeze a prediction before running your experiment.");
      for (const x of [...v.experiments].reverse()) {
        const box = details(new Date(x.at).toLocaleDateString() + " · " + x.proposal.prediction);
        if (x === v.experiments.at(-1)) box.open = true;
        small("Prediction · " + x.hash.slice(0, 12), box);
        for (const record of [x.proposal, ...x.results]) {
          const dl = el("dl", "", box);
          for (const [k, val] of Object.entries(record)) {
            el("dt", names(k), dl);
            el("dd", val, dl);
          }
        }
        if (x.skill === "loss") {
          const lab = details("Controlled test · feature scaling", box);
          const steps = input(lab, "steps", "Updates per condition", "12", "number");
          button(lab, "Run fixed experiment", () => send("scale", { id: x.id, steps: steps.value }));
          if (x.runs.length) lab.open = true;
          for (const run of x.runs) {
            small(run.at + " · " + run.steps + " steps · same targets, starting at zero", lab);
            for (const result of run.results) {
              text("Scale ×" + result.scale + " · step " + result.rate + " · " + result.trend, lab);
              const trace = result.trace;
              const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
              svg.setAttribute("viewBox", "0 0 320 56");
              svg.setAttribute("aria-hidden", "true");
              const line = document.createElementNS(svg.namespaceURI, "polyline");
              const ys = trace.map((z) => Math.log10(Math.max(z, 1e-30))),
                min = Math.min(...ys),
                max = Math.max(...ys);
              line.setAttribute(
                "points",
                ys
                  .map((y, i) =>
                    [4 + (312 * i) / (ys.length - 1), 52 - (48 * (y - min)) / (max - min || 1)].join(","),
                  )
                  .join(" "),
              );
              line.setAttribute("fill", "none");
              line.setAttribute("stroke", "currentColor");
              line.setAttribute("stroke-width", "1.5");
              svg.append(line);
              lab.append(svg);
              small(
                "Log loss · " +
                  trace[0] +
                  " → " +
                  trace.at(-1)!.toPrecision(4) +
                  " · curvature " +
                  result.curvature +
                  " · optimum " +
                  result.optimum,
                lab,
              );
            }
          }
        }
        if (x.reference) {
          heading("Compare mechanisms", box);
          text(x.reference, box);
          text(x.rubric, box);
          small("A different design can work. These notes do not certify novelty.", box);
        }
        if (x.results.length) {
          const reflection = details("Evaluate the investigation", box);
          text("Judge the design on its evidence. Agreement with the reference is optional.", reflection);
          const ratings = [
            "assumptions",
            "falsifiability",
            "controls",
            "tradeOffs",
            "evidence",
            "revision",
          ].map(
            (k) =>
              [
                k,
                select(reflection, names(k), [["missing"], ["partial"], ["supported"]], "partial"),
              ] as const,
          );
          const reason = input(reflection, "reason", "Cite results and justify the ratings", "", "area");
          button(reflection, "Save evaluation", () =>
            send("reflect", {
              id: x.id,
              reason: reason.value,
              ...Object.fromEntries(
                ratings.map(([k, f]) => [k === "revision" ? "revisionRating" : k, f.value]),
              ),
            }),
          );
          const reviewer = input(reflection, "reviewer", "Human reviewer name · independent review only");
          small(
            "A human reviewer may award design credit for a defensible alternative. Support all six criteria and cite specific results. A self-evaluation never awards credit.",
            reflection,
          );
          button(reflection, "Record human review", () =>
            send("design-review", {
              id: x.id,
              reviewer: reviewer.value,
              reason: reason.value,
              ...Object.fromEntries(
                ratings.map(([k, f]) => [k === "revision" ? "revisionRating" : k, f.value]),
              ),
            }),
          );
          for (const r of v.feedbackReviews?.filter((r) => r.id === x.id) ?? [])
            text(
              r.at +
                " · " +
                r.reason +
                "\n" +
                Object.entries(r.ratings)
                  .map(([k, v]) => names(k) + " " + v)
                  .join(" · "),
              reflection,
            );
        }
        const edit = x.results.length ? details("Append a dated correction", box) : box;
        const values = form(edit, [
          "outcome",
          "results",
          "alternativeExplanation",
          "reflection",
          "nextQuestion",
          "privateNotes",
        ]);
        button(edit, "Record results", () => send("result", { ...values(), id: x.id }), true);
      }
    }
    if (page === "Progress" || side) {
      const map = v.map.filter((x) => x.id !== "probability");
      if (side && session) {
        const native = details("Native plan · visits only");
        if (!v.history) text("Enable local source linking in Settings to view this plan.", native);
        else
          void call<string[]>("native-plan", { session })
            .then((nodes) => {
              if (!native.isConnected) return;
              if (!nodes.length) text("No settled plan available.", native);
              for (const name of nodes) text(name, native);
            })
            .catch(error);
        small(focus.title + " · assistance " + (v.support[v.focus] ?? "automatic"));
      }
      heading("Skill map");
      text(
        map.filter((x) => x.ready).length +
          " of " +
          map.length +
          " at target " +
          v.target +
          " · " +
          v.due.length +
          " reviews due",
      );
      small("0 unfamiliar · 1 recognize · 2 follow · 3 supported · 4 independent · 5 teach and defend");
      for (const m of v.map) {
        const box = details(m.title + "   ·   " + (m.level === null ? "Unknown" : m.level + "/5"));
        if (m.id === v.focus) box.open = true;
        text(m.objective, box);
        const checks = v.current.filter(
          (x) =>
            x.skillId === m.id &&
            x.helpUsed === 0 &&
            !x.revealed &&
            !x.provisional &&
            ["pass", "partial", "fail"].includes(x.verdict),
        );
        const facets = details("Explanation, retention and judgment", box);
        for (const [label, rows] of [
          ["Reviewed explanations", checks.filter((e) => e.teachBack)],
          ["Delayed retrieval", checks.filter((e) => e.delayed)],
          ["Experiment judgment", checks.filter((e) => e.mode === "discover" && e.evaluator === "human")],
        ] as const)
          small(
            label +
              " · " +
              (rows.length
                ? rows.filter((e) => e.verdict === "pass").length + "/" + rows.length + " passed"
                : "Unknown"),
            facets,
          );
        small("These are overlapping observations. They do not add checks to the skill level.", facets);
        if (m.id !== "probability")
          small(
            m.buildReady
              ? "Implementation verified"
              : "Implementation requires two independent project families.",
            box,
          );
        for (const name of new Set([...m.required, ...m.states.map((x) => x.dimension)])) {
          const d = m.states.find((x) => x.dimension === name);
          const line = row(box);
          el("span", names(name), line);
          const meter = el("meter", "", line);
          meter.hidden = d?.level == null;
          meter.max = 5;
          meter.value = d?.level ?? 0;
          meter.setAttribute("aria-label", name);
          small(
            (d?.level ?? "Unknown") +
              " · peak " +
              (d?.peak ?? "—") +
              (d?.pending ? " · pending" : "") +
              (d?.repair ? " · repair" : "") +
              (d?.due ? " · due " + d.due : ""),
            line,
          );
          if (d)
            small(
              "Last evidence " +
                d.lastAt.slice(0, 10) +
                (d.stale ? " · stale" : "") +
                (d.peak !== null && d.level !== null && d.peak > d.level ? " · below peak" : ""),
              box,
            );
          small(
            (d?.independentIds.length ?? 0) +
              " independent checks · need two families and a delayed pass" +
              (d?.placement != null ? " · placement " + d.placement : ""),
            box,
          );
        }
        button(box, "Independent check", () => send("exam", { id: m.id }));
        for (const e of v.current.filter((x) => x.skillId === m.id).reverse()) {
          const item = details(e.dimension + " · " + e.verdict + " · " + e.occurredAt.slice(0, 10), box);
          const a = v.attempts.find((x) => x.id === e.id || x.id === e.supersedes);
          if (a) text([a.prompt, a.entry.answer, a.entry.thinking].join("\n"), item);
          text(
            e.familyId +
              " · " +
              e.evaluator +
              " · help " +
              e.helpUsed +
              (e.revealed ? " · revealed" : "") +
              (e.provisional ? " · provisional" : "") +
              (e.delayed ? " · delayed" : "") +
              "\n" +
              e.observations.join("\n"),
            item,
          );
          const reason = input(item, "reason", "Correction or objection");
          if (e.verdict === "disputed") {
            small(
              "Alternate self-grades are recorded as objections. The original verified result remains in force.",
              item,
            );
            const verdict = select(item, "Reviewed result", [["partial"], ["fail"], ["pass"]], "partial");
            button(item, "Resolve", () =>
              send("resolve", { id: e.id, reason: reason.value, verdict: verdict.value }),
            );
          } else button(item, "Challenge grade", () => send("challenge", { id: e.id, reason: reason.value }));
        }
      }
      if (side) {
        small("The native plan records visits. This map records checked attempts.");
        button(body, "Refresh evidence", () => send("read"));
      }
      if (v.history) {
        const box = details("Link saved work · " + focus.title);
        const session = select(
          box,
          "Session",
          data.sessions.map((x) => [x.id, x.title + " · " + x.status]),
          "",
        );
        const graph = select(
          box,
          "Proposition",
          [["", "No proposition"], ...data.graph.map((x) => [x.id, x.title])],
          "",
        );
        button(box, "Link source", () => send("link", { session: session.value, graph: graph.value }));
        button(box, "Exclude session", () => send("exclude", { id: session.value }));
        for (const x of v.links) {
          const source = data.sessions.find((r) => r.id === x.session);
          if (source) button(box, x.skill + " · " + source.title, () => ctx.app.openSession(x.session));
          else small("Missing session", box);
          if (x.graph)
            text(
              data.graph.find((r) => r.id === x.graph)?.title ??
                "Broken proposition · unlink and choose the current proposition",
              box,
            );
          button(box, "Unlink source", () =>
            send("unlink", { id: x.session, graph: x.graph, skill: x.skill }),
          );
        }
      }
      const stats = v.stats;
      const box = details("Learning outcomes");
      for (const k of ["independent", "transfer", "projects"] as const)
        text(names(k) + " · " + stats[k].passes + "/" + stats[k].total, box);
      const pct = (n: number | null) => (n === null ? "—" : Math.round(n * 100) + "%");
      text(
        "Predicted " +
          pct(stats.calibration.predicted) +
          " · observed " +
          pct(stats.calibration.observed) +
          " across " +
          stats.calibration.total +
          " checks · " +
          stats.calibration.missing +
          " missing",
        box,
      );
      small("Small, self-selected samples. No causal claims. Time to level 4 in hours.", box);
      text(
        (stats.medianHours === null
          ? "No confirmed level 4 yet"
          : "Median time to independence · " + stats.medianHours.toFixed(1) + " h") +
          " · " +
          stats.confirmedDimensions +
          " of " +
          stats.observedDimensions +
          " dimensions",
        box,
      );
      for (const d of stats.delayed)
        text("After " + d.days + " days · " + d.passes + "/" + d.total + " passed", box);
      for (const a of stats.assistance)
        text(
          a.skillId + " · assisted on " + a.assisted + "/" + a.total + " · " + a.unknown + " unknown",
          box,
        );
      small(
        "Review methods · " +
          Object.entries(stats.methods)
            .map(([k, value]) => k + " " + value)
            .join(" · "),
        box,
      );
      small(
        stats.abandoned +
          " abandoned · " +
          stats.omitted +
          " ungraded or ineligible records excluded from pass rates",
        box,
      );
      const compare = details("Preregister a comparison", box);
      text(
        "Compare prediction-first with explanation-first or project-first with prerequisite-first on matched units. Specify a delayed outcome before opening held-out tests.",
        compare,
      );
      const design = select(
        compare,
        "Order",
        [["prediction-first vs explanation-first"], ["project-first vs prerequisite-first"]],
        "prediction-first vs explanation-first",
      );
      text(
        "Use two different units, one per approach. For the second arm, read the explanation first or work on a prerequisite before committing a project. Commit a project and attempt Practice or a project check in both units before comparing. Compare fresh unit exams after 24 hours.",
        compare,
      );
      const first = select(compare, "First arm", options, "loss"),
        second = select(compare, "Second arm", options, "attention"),
        outcome = input(compare, "outcome", "Prediction about delayed independent performance");
      button(compare, "Register", () => {
        if (first.value === second.value) throw Error("Choose two different units.");
        return send("compare", {
          design: design.value,
          skills: first.value + "," + second.value,
          outcome: outcome.value,
        });
      });
      for (const result of v.comparative) {
        heading(result.title, compare);
        text(result.summary, compare);
      }
      for (const x of v.comparisons) text([x.at, x.design, x.skills, x.outcome].join("\n"), compare);
    }
    if (page === "Settings") {
      heading("Learning preferences");
      const policy = select(body, "Teaching policy", [["Socratic"], ["Independent"], ["Original"]], v.policy);
      const threshold = select(body, "Explain after this many errors", [["2"], ["3"]], String(v.threshold));
      const target = select(body, "Target level", [["4"], ["5"]], String(v.target));
      const zone = input(body, "zone", "Time zone", v.zone),
        offsets = input(body, "offsets", "Review days", v.offsets.join(", "));
      const check = (label: string, on: boolean) => {
        const x = el("input", "", el("label", label, body));
        x.type = "checkbox";
        x.checked = on;
        return x;
      };
      const recommend = check("Show recommendations", v.recommend),
        paused = check("Pause reviews", v.paused),
        history = check("Allow local session and graph linking", v.history),
        runner = check("Enable isolated Docker checks", v.runner);
      small("Install Docker and pull the pinned CPU image before running code.");
      el("pre", v.setup, body);
      button(
        body,
        "Save preferences",
        () =>
          send("settings", {
            policy: policy.value,
            threshold: threshold.value,
            target: target.value,
            zone: zone.value,
            offsets: offsets.value,
            recommend: recommend.checked,
            paused: paused.checked,
            runner: runner.checked,
            history: history.checked,
          }),
        true,
      );
      heading("Local records");
      text(
        "Checkpoints include private notes, discussions and code. Store them securely. Erasing this profile does not delete exported files or native sessions.",
      );
      button(body, "Export checkpoint", async () =>
        download("research-learning.json", JSON.stringify(await call("export"))),
      );
      const file = input(body, "backup", "Import checkpoint", "", "file") as HTMLInputElement;
      file.onchange = async () => {
        try {
          const f = file.files?.[0];
          if (!f || f.size > 18_000_000) throw Error("Choose a checkpoint under 18 MB.");
          const data = await f.text(),
            info = await call<{
              count: number;
              conflicts: number;
              projects: number;
              experiments: number;
              dialogue?: number;
            }>("preview", { data });
          if (
            confirm(
              "Import " +
                info.count +
                " provisional records, " +
                (info.dialogue ? info.dialogue + " discussion entries, " : "") +
                info.projects +
                " projects and " +
                info.experiments +
                " experiments? Skip " +
                info.conflicts +
                " conflicts.",
            )
          )
            await send("import", { data });
        } catch (e) {
          error(e);
        }
      };
      const danger = details("Erase plugin data");
      small(
        "Export first. Removing a unit clears linked evidence, project revisions and investigations. Retired assessment families stay retired.",
        danger,
      );
      button(danger, "Erase " + focus.title, () => {
        if (confirm("Remove all work for " + focus.title + " from this profile?"))
          return send("erase-unit", { id: focus.id, confirm: "ERASE" }, "Today");
      });
      const confirmField = input(danger, "confirm", "Type ERASE");
      button(danger, "Erase local profile", () => send("purge", { confirm: confirmField.value }, "Today"));
    }
  }
  small("Opening local work…");
  void send("read");
  follow(ctx, signal, sync);
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
      root.remove();
    },
    { once: true },
  );
}
export function activate(ctx: PluginFrontendContext) {
  for (const name of ["Today", "Assess", "Journal"])
    ctx.registerView({
      id: name.toLowerCase(),
      name: name === "Today" ? "Research Learning" : name,
      mount: (host, signal) => mount(ctx, host, signal, name === "Today" ? "Overview" : name),
    });
  ctx.registerSettings((host, signal) => mount(ctx, host, signal, "Settings"));
  const panel = ctx.registerSidePanel({
    id: "skills",
    title: "Skill map",
    mount: (host, c) =>
      mount(ctx, host, c.signal, "Panel", c.surface === "session" ? c.sessionId : undefined),
  });
  ctx.registerAction({ id: "open-today", name: "Research Learning", run: () => ctx.app.openView("today") });
  ctx.placeAction({ id: "open-today", actionId: "open-today", location: "sidebar" });
  ctx.registerAction({
    id: "show-skills",
    name: "Show skill map",
    run: () => {
      panel.open();
    },
  });
  ctx.placeAction({
    id: "show-skills",
    actionId: "show-skills",
    location: "top-bar",
    sessions: ["teaching", "practice"],
    iconOnly: true,
  });
}
