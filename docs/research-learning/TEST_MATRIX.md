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
