# Release evidence · 0.3.0

[Archive](release.json) · [Desktop](screenshots/lh-companion.png) · [Narrow](screenshots/lh-companion-narrow.png) · [Light](screenshots/lh-overview-light.png). All captures are synthetic.

From plugins/research-learning with the existing pinned host build and Node 26.9.0, run the following.

| Check | Observed result |
|---|---|
| `npm run typecheck`, `npm run lint`, `npm run build` | Passed, known host pages warning |
| `npm test` | 127 passed, zero failed, one live Docker scenario skipped. Includes dialogue validation, stale/guided responses, editor file integrity, simulated recall across DST, event coalescing and lifecycle |
| `npm run test:integration` | 22 passed, one live Docker scenario skipped, included in the full count |
| `npm run test:study` | Chrome and real T3 client on a disposable profile. Offline restart, upgrade, stale reply, real event delivery, disclosure attribution, preserved details, math, search, tabs, outline, keyboard graph, narrow drawer, exact source replay, interrupted Build recovery, all modes, assessment isolation and shutdown passed |
| `npm run package` then `LH_PLUGIN_ZIP=research-learning-0.3.0.zip LH_DESKTOP_SMOKE=1 npm run test:e2e` | Verified hash. Electron mounted with native preload. Chrome exercised themes, keyboard operation, saved drafts, assessment privacy, portable restore, native parity and removal. Populated profile upgraded from 0.3.0 to a synthetic 0.3.1 and rolled back with its grade and draft |
| Dedicated launcher | Prior profile backed up, installed bundle matched built files. HTTP 200. VS Code launch accepted on macOS, reopening preserved the file and study revision |

No live provider inference or isolated Docker execution was performed during this release. The root host did not change. Historical baseline results below are separate.

# Release evidence · 0.2.1

[Archive](release.json) · [Narrow preview](screenshots/lh-math-narrow.png). Plugin typecheck, lint, 104 tests, study handoff and the packaged Chrome suite passed. One live Docker test skipped. Tests cover four delimiters, inline and display math, matrix, fraction, literal code, currencies, unfinished syntax, untrusted HTML, preview, refresh and Journal. The 0.2.1 → 0.2.2 → 0.2.1 synthetic rollback retained the previous work.

# Release evidence · 0.2.0

[Source and archive hash](release.json) · [Chrome capture](screenshots/lh-t3.png) · [Tutor protocol](T3.md)

* Plugin typecheck, lint, build and packaging passed. The plugin suite passed 101 of 102 checks. One live Docker journey skipped. Seven discussion tests cover stale replies, assessment isolation, before and after feedback, disclosure, erasure and portable restore.
* The study test used a fresh private profile. Node processes reopened the same turn across exit and upgrade. Chrome submitted a response at 0% confidence, stale edits failed, and T3 sent the next question. The test exercised placement, practice, artifact save, a frozen experiment, exam sealing and grading, and a second exam resumed after shutdown.
* The packaged browser suite passed on 0.2.0 including native parity, draft recovery, a synthetic 0.2.1 upgrade and rollback, export, erase, restore and removal. Host, Electron and live Docker baseline results below are from the previous release. No live provider inference was requested.

# Release evidence · 0.1.0

Source [49273e0c](https://github.com/vivandoshi08/learnharness/tree/49273e0ca9a9dc876608c3db117c5a78b2980016) on macOS 15.7.3 arm64, Node 26.9.0, npm 11.19.1. [Requirement register](TASKS.md) links the 24 user requirements and supporting gates to implementation and tests. [Baseline](baseline.md) records the original dependency lock and resource-sensitive failures.

|Check|Observed result|
|---|---|
|Host lock install, plugin setup, typecheck and lint|Pass. SDK regenerated from the pinned host.|
|Root npm test|7,695 passed, 0 failed, 0 cancelled, 2 Windows-only skips in 797 suites, 230.1 s.|
|Plugin typecheck, lint, build and package|Pass. Plugin-only lint reports a missing Next pages directory warning. The plugin has no Next pages.|
|Plugin tests with live runner|95 passed, 0 failed or skipped, 17.6 s. Includes deterministic fake agent and real host integration.|
|Explicit integration subset|23 passed in 16.1 s. Included in the preceding coverage.|
|Live Docker suite|10 passed in 35.4 s. Fourteen project families, incorrect mutations, fixed fixtures, denial of network and host files, cgroup and output limits, cancellation, supervisor, orphan recovery and cleanup.|
|Complete SDK journey|Two independent implementations and two spaced unit exams per ML unit, then an integrative final. Simulated Date, real isolated Python execution.|
|Exact ZIP on pristine host|Pass. Chrome, Electron development shell, Docker, on-disk profile, restart mid-exam, synthetic 0.1.1 upgrade and backup rollback, linked and excluded native records, journal evaluation, erasure, provisional restore and uninstall.|
|Native parity|Pass. Compare provider requests, tools, custom prompt composition, recorded responses, verified solution boundaries, Session Notes coexistence, no activation inference.|
|Human-facing checks|Keyboard traversal at 430px, dark and Ivory screenshots, labels and focus, manual review of captured screens. [Ten paired transcripts](TRANSCRIPTS.md). No formal assistive-technology audit.|
|Live model|Dry run only. The provider transport is tested with a synthetic provider. No spending or account access in this run.|

## Reproduce

Run from a fresh checkout of the integration branch. The smoke creates and removes its own temporary profile. Puppeteer requires local Chrome, with CHROME_PATH if different from the Mac default. Electron requires its binary. Set LH_DESKTOP_SMOKE only on a machine with a display. Follow the [runner setup](../../tools/research-runner/README.md) first for live checks. The ZIP script requires zip, unzip and a clean plugin and runner source tree.

```sh
npm ci
npm run plugins:setup
npm run typecheck
npm run lint
npm test
npm run build
cd plugins/research-learning
npm run typecheck
npm run lint
LH_RUNNER_LIVE=1 npm test
LH_RUNNER_LIVE=1 npm run test:integration
LH_RUNNER_LIVE=1 npm run test:runner
npm run package
LH_RUNNER_LIVE=1 LH_DESKTOP_SMOKE=1 LH_PLUGIN_ZIP=research-learning-0.1.0.zip npm run test:e2e
npm run test:live
```

The exact ZIP was also run with LH_SMOKE_ROOT pointing at the separate, unmodified upstream build. Standard npm test is important. An exploratory direct tsx invocation omitted npm_execpath, causing the upstream installer fixture to reject its environment. All 12 tests in that file passed under npm. A full run during other checks saw one ACP spawnSync timeout. Its isolated rerun passed, then the complete npm suite passed unchanged. No root test or threshold was modified.

## Artifacts

The [release manifest](release.json) identifies the local ZIP and its source. SHA-256 for the separately archived runner is `b2d5f0b4597d5b018886c33322cb4f083f6772c724c5f8ae16b406fe60cde9b7`. The ZIP root contains the manifest, browser script, CSS, server entry, README and license material. Local generated archives stay outside Git. There is no published release. Rebuilding a ZIP can change its timestamps and checksum.

[Desktop](screenshots/lh-desktop.png) · [Light](screenshots/lh-light.png) · [Narrow](screenshots/lh-narrow.png) · [Learn](screenshots/lh-learn.png) · [Practice](screenshots/lh-practice.png) · [Build](screenshots/lh-build.png) · [Journal](screenshots/lh-journal.png) · [Scaling](screenshots/lh-scaling.png) · [Assess](screenshots/lh-exam.png) · [Progress](screenshots/lh-progress.png)

## 0.4.0
- Serial plugin tests passed 158, failed 0, skipped 1 optional Docker test. TypeScript and ESLint passed. A 256 MiB TypeScript process cap was insufficient, and the bounded 512 MiB rerun passed.
- The synthetic Chrome study run passed grouped navigation, search, graph pan and zoom, focus and camera retention, assessment hiding and draft recovery before the desktop incident.
- The file-only installer passed a disposable offline profile rehearsal including a simulated upgrade, backup and second-process read. The built plugin passed its isolated command and assessment-lock contract. Final native graphics and packaged Electron runs are unverified. See KNOWN_ISSUES.md.

## 0.4.1
- Plugin suite ran serially with a 128 MiB test heap. 161 passed, none failed and one optional live Docker journey skipped. TypeScript and ESLint passed separately. ESLint retains the upstream pages-directory warning.
- `test:obsidian` loads the built plugin using the existing LinkeDOM dependency, a temporary vault and a simulated Obsidian adapter. Assertions cover commands, native link data, two subjects sharing one title, note selection, filter, zoom retention, delayed recall, stale button and graph callbacks, a hidden tab during pause, index corruption and recovery, shutdown during an in-flight read, and distinct positions after replacing a node in a 180-node graph.
- The watcher's instance check, merging of overlapping refreshes, assessment lock and shutdown were exercised with simulated loopback responses. Independent review found no blocker after the changes. A late older locked response may temporarily hide an unlocked map until the next sync.
- The final build was not tested in a native desktop process. Keep the incident guard in AGENTS.md in effect.

## M11 · 0.5.0

From plugins/research-learning, typecheck and lint passed with the pre-existing Next pages directory warning. Serial Node tests passed 170, failed 0 and skipped the optional live Docker exercise. Nine new reference fixtures cover storage, imports, privacy, mathematical syntax, chapter links, code fencing, editing, closure, merge, erasure and redirect collisions. The notebook contributor also rendered all nine readings and 105 expressions in a synthetic DOM. The build's dependency allowlist stayed active. Both archives were generated from clean committed plugin source. The bounded Obsidian test passed including the 180-node fixture. No native Obsidian run, browser screenshot, model or learner-code execution was required.

Run `node tests/note-client.mjs` after build. The disposable CLI test exercised a non-ML reading, follow-up, list, scoped read, standalone revision, restart, annotation retention and idempotence. The local run also set `LH_PREVIOUS_ZIP=research-learning-0.4.1.zip` to exercise replacement and backup of the older installed files. This simulates an older install, without running old code on a new journal. The actual file-only upgrade preserved journal bytes and all ten existing user-owned note regions. The next sync reported zero writes, conflicts or stale paths.
