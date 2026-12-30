# LearnHarness fork · Implementation plan for coding agents

**Objective** — Help a learner progress from understanding an explanation to independently deriving, building, testing and challenging an idea. Keep ordinary LearnHarness usable exactly as before. The first real curriculum is machine learning through transformer research. The implementation must work for other subjects too.

**Deliverable** — A working fork, an installable community plugin called **Research Learning** (`research-learning`), a separately isolated project runner, a tested ML starter curriculum, documentation and reproducible release evidence. This document specifies a proposed design. It does not claim implementation or user approval.

## 1. Start here

Give the lead agent this entire file. The lead owns integration through release. Execute every milestone, including tests, packaging and recovery exercises. The first working slice is an early checkpoint. A collection of prompts, a UI mockup or a passing mock provider alone is insufficient for completion.

1. Read [upstream AGENTS.md](https://github.com/amosblomqvist/learnharness/blob/main/AGENTS.md), nested instructions and the pinned checkout. At review time upstream requires investigation, human plan approval before implementation and a focused question for unresolved design decisions. Record explicit approval if the user has already given it. Otherwise present this plan with any discovered deviations for approval before coding. Respect the local Next.js documentation instruction. Do not change those rules to bypass them.
2. Confirm the authenticated GitHub account and intended fork owner. Reuse an existing fork when its parent matches. Create a new fork only in the authorized account. Never push to upstream. If remote access is unavailable, stage the work in a local clone and report remote steps separately. Keep credentials, transcripts, local profiles and datasets out of Git.
3. Pin upstream and record the actual SHA, Node/npm versions, OS, lockfile hash, plugin API version, baseline results and known failures in `docs/research-learning/baseline.md`. The inspected package identified itself as 0.9.3. Treat the pinned source as authoritative. Preserve AGPL-3.0-only notices and upstream attribution. Review distribution and source obligations before release. Do not publish a release automatically.
4. Use the commands below for a new authorized fork. Replace OWNER first. For an existing checkout inspect remotes and dirty state before adapting. Never reset or overwrite the user's work.

```bash
gh auth status
gh repo fork amosblomqvist/learnharness --clone=false
git clone https://github.com/OWNER/learnharness.git
cd learnharness
git remote add upstream https://github.com/amosblomqvist/learnharness.git
git fetch upstream main
git switch -c research-learning/integration upstream/main
git rev-parse HEAD
node --version
npm --version
npm ci
npm run plugins:setup
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

Run each check separately and save exit codes. Use a temporary profile and fake providers for automation. Check which owner the fork command will target before running it. Adapt to the actual default branch or approved organization. Do not run upstream signing or publishing scripts with someone else's identity.

### Source map to verify before writing code

| Source | Contract to inspect |
| --- | --- |
| [Architecture](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md) | Prober handoff, plan visits, question commits, practice conclusion, recovery, history and graph extraction |
| [Plugin authoring](https://github.com/amosblomqvist/learnharness/blob/main/docs/plugin-authoring.md) and [plugin architecture](https://github.com/amosblomqvist/learnharness/blob/main/docs/plugin-architecture.md) | Lifecycle, read-only records, plugin storage, prompt composition, session shapes, packaging |
| [SDK contracts](https://github.com/amosblomqvist/learnharness/tree/main/src/core) and [examples](https://github.com/amosblomqvist/learnharness/tree/main/examples/plugins) | Verify signatures in plugins.ts, plugin-ui.ts, plugin-agents.ts, plugin-questions.ts, plugin-problems.ts and plugin-submissions.ts |
| [Core plugins](https://github.com/amosblomqvist/learnharness/tree/main/plugins) | Reuse Flashcards for factual review, Coding Questions for trusted exercises, Drawing Pad and Session Notes where enabled |
| [Jane Street Socratic Tutor](https://github.com/janestreet/agent_skills/blob/master/socratic-tutor/SKILL.md) | Read at a recorded revision. Implement the teaching behaviors in original wording. Keep attribution and verify redistribution terms before copying any upstream text. |
| [Original walkthrough](https://www.youtube.com/watch?v=nfTDljFG2g0) | Preserve prediction, learner explanations, adaptive checks and reasoning links |

## 2. Preserve the existing product

Record golden interaction traces before changing anything. Run them with the plugin absent, installed but disabled, and enabled during ordinary native sessions. Compare saved records, available tools, provider calls and visible outcomes. Normalize IDs and timestamps only.

- Keep native Teach and Practice, confidence and optional thinking fields, dictation, diagrams, PDF imports, demos, source links, graph navigation, prompt customization, side questions, provider settings, session recovery and accessibility.
- Keep native probe → plan → predict → teach → verify. Keep practice's single active problem, saved solution and conclusion boundary. Do not promote a visited plan node or imported fact to a demonstrated skill.
- No global tutoring instructions, compulsory diagnostics, unsolicited grading of old chats, background model calls on installation or replacement home screen. Respect search, graph, provider and data access settings.
- All additions are opt-in. Provide one place to disable recommendations, exclude sessions, pause reviews, export records and erase derived data. Ordinary sessions must open after uninstall. Export plugin-specific records before uninstall and document any host limits on reopening custom sessions.
- Preserve the learner's right to explore, reject a recommendation, request help, contest a grade or work silently. No forced narration, audio collection or inference of effort from typing speed.

## 3. Architecture and ownership

Keep source in `plugins/research-learning/`. Leave `core-plugins.json` unchanged. Build with the checked-out SDK via `node scripts/build-plugin-types.mjs` and the documented local type package workflow. Use public type-only imports. No runtime imports from host internals. Model packaging on the closest working example.

| Proposed path | Owner | Responsibility |
| --- | --- | --- |
| `src/shared/`, `src/backend/storage/` | A · contracts | Runtime validators, IDs, migrations, evidence log, replay, export and purge |
| `src/backend/tutor/`, `prompts/` | B · pedagogy | Socratic policy, scoped session kinds, question validation, help controls |
| `src/backend/assessment/`, `src/backend/review/` | C · evaluation | Sealed attempts, checking, promotions, due dates, assessment bank |
| `src/backend/planning/`, `curricula/` | D · planning | Objectives, activity selection, adaptive schedules and starter content |
| `src/backend/projects/`, `src/backend/discovery/` | E · research | Project lifecycle, experiments, disclosure boundaries and journal |
| `src/frontend/` | F · interface | Views, side panel, skill map, keyboard controls and recovery states |
| Repository root `tools/research-runner/` | E · isolation | Disposable runner and fixed verification harness |
| `tests/` inside plugin, root integration tests, CI, docs | Lead + owners | End-to-end fixtures, host parity, release and upgrade checks |

Letters represent responsibilities. One agent can take several. Use separate worktrees and branches per workstream. Lead owns entry points, manifest, shared contracts after freeze, lockfiles and any host patches. Each change ships with tests, migration impact, reproducible demo and remaining limitations. Merge dependencies in section 11 order. Never let two agents silently redefine a shared schema.

### Integration decisions

- Use `registerView` for Today, Assess and Journal, `registerSidePanel` for progress, and `registerSettings` for preferences. Use SDK navigation for saved sessions. If programmatic session creation is unavailable, launch through the documented session picker with a visible copyable task brief.
- Use `registerSessionKind` for opt-in teaching and practice variants. Prefer a free-shaped session or plugin-owned view for Discovery. Scope instructions and tools to opted-in contexts. Verify actual phase composition with captured requests. Use custom question/problem renderers only for missing interactions.
- Implement Assess as a plugin-owned view with its own state machine, outside auto-continuing chat. Keep discovery attempts in a similar controlled view until comparison. Never depend on prompt obedience for withholding answers.
- Read saved sessions with `ctx.learning.listSessions()` and `getSession(id)`, graph projection with `graph()`. Reconcile selected, settled records on view open, resume and manual refresh. Use documented lifecycle hooks where available. Skip busy, compacting and unsupported records with an explicit status. Do not assume a universal turn hook or that native history search indexes plugin kinds.
- Keep derived data in plugin storage. Use `ctx.storage.withWriteScope` for synchronous durable deduplication and projection updates. Run inference and asynchronous work outside that callback. Use a plugin record kind only where host extraction semantics fit.
- **Host change gate** — First reproduce the missing capability with a test. Document the SDK limitation, proposed narrow addition, compatibility, approval and rollback. Keep any host patch in its own commit with a default-off path. Prefer a plugin-owned workflow when it preserves the same guarantees.

## 4. Evidence and skill mapping

Maintain three separate records. The native graph describes what was taught. The skill map describes what the learner demonstrated. The journal describes what they investigated. Link them by stable IDs and source anchors. A skill can use multiple propositions and vice versa. Never equate a transient plan-node ID with a persistent concept.

```ts
type Dimension = "explain" | "derive" | "implement" | "transfer"
  | "retain" | "design" | "judge"
type Level = 0 | 1 | 2 | 3 | 4 | 5
type Help = 0 | 1 | 2 | 3 | 4
type Verdict = "pass" | "partial" | "fail" | "ungraded" | "disputed"
type Evidence = {
  version: 1
  id: string
  profileId: string
  courseId: string
  skillId: string
  dimension: Dimension
  graphRefs: string[]
  source: { sessionId?: string, anchor: string, artifactId?: string }
  attemptId: string
  itemId: string
  familyId: string
  occurredAt: string
  mode: "learn" | "practice" | "build" | "discover" | "assess"
  representation: "verbal" | "math" | "code" | "visual" | "empirical"
  helpAllowed: Help
  helpUsed: Help | "unknown"
  revealed: boolean
  uncued: boolean
  delayed: boolean
  confidence?: number
  verdict: Verdict
  evaluator: "test" | "reference" | "human" | "model"
  rubricVersion: string
  policyVersion: string
  observations: string[]
  supersedes?: string
}
```

- Define validated records for Course, Goal, Skill, GraphLink, Activity, Item, Attempt, Evidence, Review, Project, Experiment and PolicyVersion. Store UTC timestamps, profile-local due dates, confidence in [0,1], stable IDs and schema versions. Keep scaffold policy separate from help actually delivered. Text of misconceptions must link to evidence and be correctable.
- Stable event key includes profile, source occurrence, attempt, skill, dimension and rubric revision. Retries cannot create extra checks. A correction supersedes the old judgment and recomputes affected levels and due dates. A regrade never becomes another attempt. Track exact variants and shared families across generated items.
- Use a durable journal and disposable indexes. Detect interrupted writes, replay from validated entries, quarantine corrupt records and expose repair status. Back up before migrating. Test migrate twice and restore. Purge physically removes selected content and derived indexes, including queued jobs and app-managed copies. Prevent automatic reimport after exclusion. Explain separately retained user exports.
- Keep raw learner writing in its original location wherever possible. Historical analysis requires selected sources and a preview of any provider-bound content. Store concise observations and source links. Unknown help, uncertain mapping or missing provenance can inform practice but cannot certify independence. Flag broken graph links for relinking after graph edits.
- Treat model interpretation as a proposal. Objective results and reviewed rubrics outrank unsupported judgments. Disagreement pauses affected advancement until resolved. Never award credit for words the tutor supplied.

## 5. Jane Street–inspired tutoring as a selectable policy

Expose **Original**, **Socratic** and **Independent** choices in the plugin. Original routes to native behavior. Socratic is the suggested choice for a new plugin course. Independent opens a silent attempt. A one-off factual request gets a direct answer without enrolling the learner. If intent is unclear, clarify once. Store the chosen policy and prompt version with each activity.

### Socratic state machine

1. **Scope** — Ask what the learner wants to be able to do and what they already have. Split the active branch into 4–10 observable skills, fewer for a small goal. Show broad subjects as branches. Let the learner start with a project or question.
2. **Diagnose** — Announce the brief placement check. Ask 3–5 questions of varying difficulty, individually, with optional confidence and scratch work. Withhold instruction and grading feedback until placement ends. If native select questions reveal grades early, use free recall or a plugin diagnostic view. Unobserved skills remain unknown. Show a provisional map and allow an override.
3. **Plan** — Reuse LearnHarness dependencies and existing knowledge. Show the next reasoning step and why it matters. Accept learner detours. Keep the host plan acyclic. Represent repeated project → gap → lesson → project visits in activity history.
4. **Predict** — Ask one question and wait. Rotate prediction, causal explanation, counterexample, identifying a flawed claim, analogy and applying a concept across representations. No hint, answer, second demand or continuation after posing it. Preserve learner thinking before, during and after explanations.
5. **Respond** — For a correct result with missing justification, probe the gap. For an error, narrow the question to the contradiction. After two failed attempts on the same idea, give a brief explanation by default, adjustable to three. Introduce irreducibly new information directly when necessary. Recheck through a different example. For sound answers, occasionally challenge a boundary case. Never claim a correct answer is false to provoke debate.
6. **Verify** — Ask for a reconstruction after several guided steps. Distinguish prompted repair from independent retrieval. Record evidence, show changes and rotate in a previously studied concept when due. Finish with a short summary and one suggested next action.
7. **Complete** — Once every required skill meets target, offer a mixed final covering each skill and one integrative task. Freeze rubric and items before starting. Require a pass on each required skill and the integration task. Partial results reopen only affected work. Allow early exams without waiving unmet requirements.

Implement the pedagogy as a small versioned policy module, original editable prompt fragments and validated tutor actions. Example actions are ask, clarify, explain, verify and finish. Server checks pending item count, disclosure state and allowed tools. On an invalid generation, retry once with the validation error then offer a safe authored question or pause. No second automatic learner turn. Use human review fixtures for semantic quality that syntax checks cannot guarantee.

**Controls** — Support show progress, harder, easier, just tell me, save state, resume from, pause, skip and challenge grade as UI controls and typed commands. A direct-answer override applies to the current item only, records disclosure and returns to the prior policy. During an exam, offer to submit or leave the attempt before revealing help. Export a portable versioned checkpoint with skill map, weaknesses, due work and references. Validate imports as data, preview conflicts and mark unverifiable claims provisional. Never import active answer keys through learner checkpoints.

### Performance levels and promotion

| Level | Observable meaning |
| --- | --- |
| Unknown | No usable evidence yet |
| 0 | Diagnostic establishes unfamiliarity |
| 1 | Recognizes the idea |
| 2 | Can follow and account for a worked example |
| 3 | Can solve with support |
| 4 | Can solve independently |
| 5 | Can explain clearly and handle a difficult boundary case |

These levels describe skill, while help levels below describe intervention. Higher skill and higher help have opposite meanings. Do not combine them into a single score.

Proposed defaults below are adjustable product choices. Jane Street supplies the teaching pattern. The timing and evidence rules below make it testable in software.

- Placement is provisional. For each skill and required dimension, promote only on two distinct qualifying checks at the proposed level across different item families, including at least one uncued retrieval outside the immediate explanation sequence. For level 3, independent checks may include a supported solution plus an unaided recall of the principle. Level 4 requires two unassisted solutions, with one delayed by at least 24 hours after relevant instruction or disclosure. Level 5 additionally requires a clear teach-back and a successful edge case. Never infer level 4 from a fluent explanation of code alone.
- Compute each skill's confirmed level as the minimum over its explicitly required dimensions. Show per-dimension evidence and unknowns. Course target defaults to 4, or 5 for full mastery. Show counts meeting target, confidence calibration and evidence age. Never average away a missing prerequisite.
- A verified failed delayed review lowers the affected dimension by one level, floors at zero, retains prior peak and schedules repair. No duplicate demotion on replay. Re-earn using fresh checks after regression. An ambiguous, interrupted or disputed result leaves the prior level visible with a pending flag. No advancement while disputed. Missing reviews indicate stale evidence.
- New checks must be scored against frozen criteria. Model-only judgments remain labeled. For executable dimensions require independent tests for level 4+. For open-ended work allow reviewed rubrics. Keep model scores provisional where disagreement or weak evidence remains.

### Worked acceptance transcript

Learner says the three example gradients are −8, −18 and +32 and concludes the weight must rise because two examples favor an increase. The tutor asks a single question about the sum. After the learner says +6, ask what subtracting a positive mean gradient does. Then ask what cancellation would establish about individual errors. A zero mean gradient alone need not imply zero individual errors or a global minimum. Later, present an unfamiliar weighted-loss problem without naming the method. Only the later unaided attempt can contribute delayed evidence. A learner who asks for the answer can continue immediately without false credit.

## 6. Activity modes and intervention rules

| Help | Behavior |
| --- | --- |
| 4 | Guided prediction, explanation and verification |
| 3 | Give intermediate objectives while learner chooses steps |
| 2 | Provide a minimal hint only on request |
| 1 | Critique only after a committed attempt |
| 0 | No tutor interaction until final submission |

Start new material at 4, ordinary practice at 2, Build and Discover at 1, Assess at 0. Offer less support after repeated success. Let the learner request a different setting per skill. At 2 or lower, never intervene based on time alone. Record each actual hint, revealed example and solution. Keep model-provided examples from counting as learner attempts.

**Learn** uses section 5. **Practice** varies concept count, cue familiarity, help and representation. Change one difficulty axis at a time when diagnosing a failure. Target the same concept through plain language, geometry, equations, code, observations and abstraction. For repeated failures offer a smaller prerequisite task. Preserve the original problem and return to it. Mix in earlier work without exposing the target concept before retrieval.

**Assess** follows draft → sealed → active → submitted → graded → reviewed, with abandoned and disputed states. Commit distinct held-out items, private solutions, rubric version, target skills and test hashes server-side. Send only the public problem and allowed assets to the client. Persist answer drafts and timer state across restart. Submit atomically once. Do not send keys in HTML, network payloads, browser storage, logs, exports or tutoring context before submission. Disable session-specific hints, inference, search and automatic feedback while active. A failed grader leaves a submitted attempt retryable. New exam attempts use fresh families. This is a local self-assessment tool, with no claim of preventing outside help or access by a machine owner.

**Build** provides a brief, constraints, permitted dependencies, public examples, private verification and an artifact snapshot. Require an independent plan before critique. Keep validation attempts, output, runtime, test revision and help history. Offer code review after commitment. Support multiple revisions, diff and rerun. Preserve failures and allow export of learner-authored work.

**Discover** follows problem → constraints → hypotheses → predictions → design → experiment → comparison → reflection. Freeze the learner's proposal before revealing the reference. Use a separate context for coaching that has no solution, answer-bearing title, historical hints, graph retrieval or research tools. Start with authored, neutral problem briefs. Keep reference material out of prompts until comparison. Ask for two plausible mechanisms, a distinguishing test and a predicted result. Let a learner record why only one mechanism seems viable. Score assumptions, falsifiability, controls, trade-offs, evidence and revision of beliefs. Reward defensible alternatives even when they differ from the historical solution. A single LLM may critique a proposal but cannot certify novelty.

### Runner boundary

Existing Coding Questions executes local code with user permissions. Keep it available for explicitly trusted work. Use a separate opt-in runner for generated tests and independent projects.

- Implement a fixed, versioned local runner protocol. Only named templates, bounded source files, fixtures and limits enter. Reject arbitrary shell commands, absolute paths, traversal, symlinks and unexpected file types. Pin a Python CPU image and supported dependencies. Include a small fixture dataset and seeds. No GPU or paid inference needed for baseline projects.
- Require a verified isolated runtime. Use a disposable non-root sandbox with network disabled, no inherited secrets, no host workspace or Docker socket mounted into tasks, read-only base, bounded scratch space, dropped privileges, process, CPU, memory, time and output limits. Keep answer keys and checking logic outside student execution. Compare returned outputs against trusted expectations externally. Treat output as data.
- Destroy workspaces on exit, failure, cancellation and startup recovery. Test denial of network, host files, excess output and resource exhaustion with benign fixtures. If isolation is unavailable, disable execution, explain setup and support artifact-only submission. No unsandboxed fallback and no automatic pass. Document supported runtimes, threat model and residual limitations.

## 7. Curriculum, review and research journal

**Three time horizons.** Store long-term capabilities, weekly project milestones and daily activities. Each goal specifies required skills, target levels, optional dependencies, an application, a measurable pass condition and a time budget. Let a learner begin with a project, log a blocker, open one targeted lesson and resume the exact artifact. Allow multiple tracks and a permanent Explore action.

**Today algorithm.** Take available minutes, selected goal, upcoming milestone, due reviews, unresolved gaps, current project, interests and exclusions. Reserve 15% for optional exploration by default. Fill at most 25% with the oldest due reviews, favoring required weak skills. Use remaining time for the current project blocker, then the highest-priority unmet goal, then project continuation. Break ties by earliest deadline, number of dependent activities unlocked and stable ID. Prefer tasks fitting the remaining budget. Offer a smaller checkpoint for oversized tasks. Let unused time roll forward. Never silently exceed the budget. Show the reason for each choice, swap, postpone, pin and resume controls. Recompute after a completed activity or manual change. A 15-minute window must still produce a useful option.

**Review scheduler.** Keep the existing Flashcards plugin responsible for fact recall. Offer conceptual derivations, code reconstruction, debugging and transfer tasks in a separate queue. Start with local calendar offsets of 1, 3, 7, 14 and 30 days from initial success, configurable. After a late success pick the next future offset, then monthly at the end. After a failed review schedule a targeted repair and restart after successful repair. For partial results queue a new variant the next day. Enforce the independent 24-hour rule separately. Avoid duplicate due tasks, missed-day backlogs, same-family repeats and duplicate credit from flashcards. Test DST, time-zone changes, capped review time and offline resumes with a fake clock.

**Journal.** Save problem, assumptions, prior knowledge, hypotheses, prediction with confidence, intervention, controls, falsification criterion, run configuration, baseline, results, alternative explanations and next question. Snapshot pre-run predictions. Corrections create dated revisions. Include dataset version, seed, code revision and artifact hashes. Link positive, negative and inconclusive results to the relevant skills. Permit manual entries and private notes. Suggested patterns in reasoning need multiple cited examples and learner correction controls. Keep tentative findings separate from established graph propositions.

**Evaluation of the tutor.** Version the teaching policy, prompts, item banks and rubrics. Show unassisted passes over eligible attempts, median time to first confirmed level 4, assistance by skill, delayed performance by interval, transfer by unseen family, project test outcomes and predicted versus observed confidence. Show denominators, missing records and evaluation method. Exclude abandoned attempts from pass rates but report counts. Allow opt-in within-learner comparisons of prediction-first versus explanation-first or project-first versus prerequisite-first on comparable skill sets. Predeclare delayed outcomes and keep held-out tests separate. Label small samples and selection effects. Never automatically change curriculum or prompts from noisy comparisons.

## 8. Starter course and test content

Ship a versioned, editable course called **From gradients to transformer research**. Use small original or appropriately licensed tasks. Each unit requires skill definitions, dependencies, diagnostics, an explanation, practice variants, one project, one transfer test, one discovery brief and a rubric. For every assessed skill supply at least two distinct practice families and two held-out families with independently validated references. Check bank exhaustion before scheduling. If fresh items run out, request author review or use explicitly labeled practice. Never silently recycle an exam.

| Unit | Independent deliverable | Discovery or investigation |
| --- | --- | --- |
| 1. Loss and optimization | Scalar linear regression, MSE gradient, finite-difference check and SGD | Predict how feature scaling changes stable step sizes |
| 2. Chain rule and autodiff | Scalar reverse-mode graph supporting fan-out and repeated variables | Compare forward and reverse work for one loss and many inputs |
| 3. Neural networks | Train a tiny MLP and diagnose a failed run | Separate poor initialization from an unsuitable learning rate |
| 4. Language modeling | Tokenize a tiny corpus, train a bigram baseline and report held-out loss | Explain what information a fixed context loses |
| 5. Attention | Vectorized masked attention with reference loop and causality tests | Design a content-dependent communication mechanism before seeing attention |
| 6. Transformer | Assemble a tiny decoder block, overfit a tiny batch and compare with baseline | Predict and test the effect of removing positional information on an order-sensitive task |
| 7. Research | Reproduce a small result, vary one factor and defend conclusions | Propose a follow-up that distinguishes competing explanations |

Include optional follow-on tracks for post-training, inference systems, research methods and Wander-oriented agent evaluation. Give each a goal, prerequisites, project brief and assessment outline. Label incomplete banks as outlines. The core engine must also pass a non-ML fixture such as explaining and applying conditional probability.

### First vertical slice with deterministic answers

Use the model ŷ = wx with no intercept, x = [1, 2], y = [2, 4], w = 0 and mean squared error without a factor of 1/2. Expected loss is 10, gradient is −10 and a step of 0.1 gives w = 1 and loss 2.5. The quadratic curvature is 5. For this example, constant step sizes strictly between 0 and 0.4 converge from a nonoptimal start. Multiplying inputs by 10 multiplies curvature by 100, yielding an upper bound of 0.004. The minimizer also changes if targets are held fixed.

1. Diagnose a learner who gets the number right but says gradients are decided by majority vote. Do not award independence. Use the section 5 contradiction question.
2. Commit a hint, repair the error and solve a related problem. Confirm native graph coverage can coexist with a provisional skill. Restart and reindex twice. Counts must remain unchanged.
3. Build scalar SGD, compare analytic and numeric gradients with declared tolerances, predict the scaling effect and run the controlled experiment. Record both a stable and divergent case. Treat overflow as a reported run outcome.
4. Advance a fake clock 25 hours. Present a fresh uncued problem with different data and surface context. Verify one pass alone cannot certify level 4. After a second eligible family passes, show promotion only in dimensions supported by evidence.
5. Fail a later review. Verify a single demotion, repair recommendation and retained history. Contest the grade, resolve the dispute and verify deterministic recomputation. Export, reimport into a clean profile, disable the plugin and reopen native sessions.

## 9. Interface, privacy and failure behavior

- **Today** shows objective, available minutes, Continue, due work, one recommended activity with reason, alternative activities and Explore. Make it useful on a cold start without history access.
- **Session side panel** shows original plan separately from the skill map, current focus, assistance level, pending question and review status. Update on confirmed changes. Selecting a skill reveals qualifying and missing evidence, source navigation, peak, regression, corrections and a suggested independent check.
- **Project and Journal** show a brief, workspace or upload, checkpoints, experiment form, results, comparison and export. **Exam** shows only allowed materials, progress, autosave state, submit and leave controls. Prevent accidental answer disclosure through previews, accessibility text and notifications.
- Support keyboard-only navigation, screen readers, text alongside color, light and dark appearance, narrow windows and zoom. Test first-use, pending, empty, error, offline, expired or missing provider, interrupted evaluation, missing plugin and unsupported record states.
- No additional telemetry. Keep records local by default. Show when selected material will go to a configured model provider. Never silently change provider or send a complete history for a small task. Use bounded, redacted excerpts. Allow cancellation and explicit per-session cost limits. Cache by input and policy version. If a budget is exhausted preserve progress and offer local activities.
- Treat course imports, PDFs, tutor outputs and code as untrusted data. Validate schemas and sizes, escape rendered content, limit tools by phase and reject instructions embedded in sources. No credentials in prompts, exports, crash reports or fixtures.

## 10. Quality gates

Create plugin scripts `typecheck`, `lint`, `test`, `test:integration`, `test:e2e`, `test:runner`, `build` and `package`. Document prerequisites and run them in CI from the plugin directory. Keep root checks from section 1. The following are required tests, with fixtures committed to the fork.

| Suite | Required acceptance evidence |
| --- | --- |
| Native parity | Same observable native workflows in all three plugin states, including recovery, custom prompts and core plugin coexistence |
| Tutor | One pending question, no diagnostic instruction leaks, narrower follow-up, direct override resets, ambiguous answer stays partial, challenge correct reasoning and recheck after explanation |
| Learning model | Unknown versus zero, repeat-family rejection, no hinted promotion, graph relink, conflict resolution, review regression, replay after crash, purge and export round trip |
| Assessment | Inspect payloads, rendered DOM, storage and model requests for sentinel solutions. No leaks, no active tutor calls, exactly-once submission, restart, retry grader and mixed final remediation |
| Planner | Cold start, limited time, missed days, time zones, forced detour, changing goals and deterministic replay |
| Research | Neutral brief, sealed comparison, preserved prediction, failed run, alternative design earns credit and model cannot certify novelty |
| Runner | Known reference passes, incorrect implementation fails, isolated fixtures enforce limits, unavailable runtime fails closed and cleanup succeeds |
| Release | Fresh installation, desktop and browser smoke runs, upgrade with populated profile, rollback, disabled and uninstalled states |

Use deterministic fake agents for CI, captured tool requests and a real browser against a temporary profile. Add a separate live-provider smoke test using an approved provider and explicit budget, with synthetic learner data. Inspect at least one full good and one flawed transcript per mode for pedagogical quality. Report any unrun platform, provider or isolation test as unverified. Never treat a mock pass as proof of live behavior.

## 11. Merge order and release

| Milestone | Work and dependencies | Exit demonstration |
| --- | --- | --- |
| M0 · Lead | Approval, pin, baseline, scope and extension spike | Build/load tiny plugin, read one fixture, persist one event, reopen, disable cleanly |
| M1 · A + lead | Freeze schemas, event contracts, fake clock, manifest and integration harness | Deterministic replay, migrations and golden native tests |
| M2 · B + C + F | Socratic Learn, adaptive Practice, evidence panel, sealed Assess and first delayed check | Complete the gradient lesson through two checks and a regression |
| M3 · D + F | Planner, review queue, Today, portable checkpoints and Explore | Resume a project detour after restart and honor daily budget |
| M4 · E + C | Isolated runner, Build, Discovery and journal. Runner work can start after M1 | Run scaling experiment, compare a prior prediction and verify isolation |
| M5 · All | Complete content banks, analytics, mixed finals and accessibility | All five modes, seven units and non-ML fixture work on a fresh profile |
| M6 · Lead | Compatibility, performance, privacy, release rehearsal and docs | Install packaged artifact on a clean profile and reproduce end-to-end tests |

**Coding-agent operating procedure.** Keep `docs/research-learning/status.md` with issue ID, owner, dependency, branch, commit, acceptance test, result and next action. Each workstream starts with a failing fixture and ends with a reviewable commit. Check upstream drift only at deliberate integration checkpoints. Fix failures at the responsible layer. Do not weaken tests, change native defaults or substitute a placeholder for blocked functionality. If blocked on one integration, continue independent work and record the exact unresolved dependency.

**Packaging.** Build the community plugin to `dist/`. Put the contents of that directory at ZIP root with validated manifest, entries and assets. Test installation under the matching folder ID, enablement and restart using the pinned host's Community plugins workflow. Community plugins are trusted local code. Explain this trust choice before asking a learner to enable them. Package runner setup separately with pinned versions. Provide a source-linked release manifest, checksums, sample data, test reports, install, development, privacy, backup, recovery, upgrade and removal instructions. Avoid distributing live learner data or provider credentials.

**Rollback.** Stop pending jobs, export plugin records, disable the plugin and restart. Verify native golden journeys. For an incompatible upgrade restore the last compatible plugin and matching backup in a test profile before replacing live data. Keep any host changes separately revertible. Document which records need the plugin to render.

**Final handoff.** Report fork URL, pinned upstream SHA, implementation commit, changed host files with rationale, exact setup commands, artifact locations, checks passed and failed, unverified assumptions and a short demonstration recording or reproducible walkthrough. Separate software correctness from educational outcomes. The latter require real delayed performance over time.

**Definition of done** — A new learner can start with a real problem, receive only the help they choose, return to the original problem, independently demonstrate competence later, run an experiment and inspect why the next activity was recommended. A returning LearnHarness user can ignore the entire extension and continue their existing workflow.

