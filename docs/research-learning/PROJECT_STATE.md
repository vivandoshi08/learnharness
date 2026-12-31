# M11 · Standalone concept readings

**Latest verified source** [9e3db978](https://github.com/vivandoshi08/learnharness/commit/9e3db9783caaa3a2b58369450bf42baef039707e), [0.5.0 packages](release.json). T16–18 verified within the bounded test scope. The dedicated local installation and vault have been upgraded, with backups. Journal bytes and text outside generated regions were preserved. The running app serves the updated plugin. Refresh an already open Learner tab once.

**Current status** Nine introductory readings, arbitrary-subject T3 authoring and revision, note search, separated observations and retirement of skipped prompts are integrated. No active implementation streams. Typecheck, lint, 170 tests, offline client rehearsal and bounded map checks passed. One live Docker test skipped. No failures in executed checks.

**Decisions and next steps** Preserve old bookmarks and annotations with redirects. Use [the teaching protocol](T3.md#write-a-concept-reference-as-you-teach) for the next completed concept. No passive chat ingestion. Restore the paired backup before downgrading. Desktop graphics retesting remains blocked here. Live provider and isolated Docker checks were outside this change. A long-lived event subscription can delay server shutdown. See [known issues](KNOWN_ISSUES.md).

# M10.1 · Study map reliability

**Verified source** [ca14f9c2](https://github.com/vivandoshi08/learnharness/commit/ca14f9c2c7458a276cd6209a488d4984c5a82b0b) for the bounded checks. [Package checksums](release.json) cover the LearnHarness plugin and Learner Companion 0.4.1.

**Status** T14–15 verified. The optional plugin is installed and disabled. The previous profile was backed up and the journal was byte-identical across the file-only upgrade. No active build workers. Serial tests passed 161 with one Docker skip, plus the bundled in-memory view and simulated watcher tests. Typecheck and lint passed. A disposable 0.4.0 upgrade with subsequent T3 writes and a fresh offline read passed. Independent review found no blocker in the four sync and navigation fixes.

**Remaining checks** The final native graphics retest remains deferred following the earlier incident. Do not automate it here. Open items are the live Docker and provider checks and independent desktop validation in a suitable environment. Continue studying through T3. If a stale lock briefly hides the map, a study read refreshes the index. See [test matrix](TEST_MATRIX.md) and [vault guide](OBSIDIAN.md).

# M10 · Private vault and study map

**Latest verified source** [69a54ef0](https://github.com/vivandoshi08/learnharness/commit/69a54ef0d1c64a1450040f853448b9f52d743ffe) for the bounded checks in [TEST_MATRIX](TEST_MATRIX.md). Local 0.4.0 file-only installation and backup completed. The journal remained byte-identical during installation. Desktop activation is off. No active build workers.

**Status** Subject-aware notes, protected vault writes, course evidence separation and interactive maps implemented. File-only installation passed on a synthetic profile. Chrome notebook interactions, serial tests, lint, typecheck and bundled Obsidian command harness passed. Scope and limits are in [the matrix](TEST_MATRIX.md) and [Obsidian guide](OBSIDIAN.md).

**Blocker and next actions** Native Obsidian automation triggered runaway GPU helper memory and the Mac was force-reset. No desktop test, auto-launch or automatic plugin enablement should run here. Continue T3 study via the offline client. Review [known issues](KNOWN_ISSUES.md) before any additional desktop work. Final native retest deferred. Live provider and optional Docker checks remain outstanding.

## Previously verified M9 · T3-first notebook and editor verified

**Latest verified source** [e2babedd](https://github.com/vivandoshi08/learnharness/commit/e2babedd754d5f00aadad00b0bff4b5b210f2ecb) on research-learning/integration. Documentation and screenshots follow the source commit. [Archive manifest](release.json), [tasks](TASKS.md) and [checks](TEST_MATRIX.md).

**Status** 0.3.0 is installed locally. T5–9 are complete. The default read-only notebook follows T3 saves, with searchable linked notes, a course graph and typeset math. Coding exercises can open a private editor. Original exercises are secondary. Observations steer practice without granting mastery. No active workstreams.

**Verification and blockers** Typecheck, lint, 127 plugin tests, the T3 handoff and packaged Chrome and Electron smoke passed. One optional Docker-backed test skipped. The daemon did not respond to the local probe. Q4 live model evaluation remains blocked. No host source changed. No unresolved failure in the suites run. [Limits](KNOWN_ISSUES.md).

**Next actions** Continue in this project's T3 chat. Open http://localhost:3000/plugins/research-learning/today for the companion. Reopen an existing coding file by asking the tutor. For maintenance follow [RESUME](RESUME.md). Recheck the live runner when the daemon responds.

## Earlier releases

**Complete locally.** [T3 study](T3.md), [math-first curriculum](../../plans/Math-to-Transformers.md), five modes, two host session kinds, review and evidence replay, 7 ML units and a conditional probability fixture, optional Docker verification, controlled experiment, preferences, export, migration and removal are integrated. The fork owner is vivandoshi08. Upstream 1527464a and its host defaults are unchanged. The original workspace remains on local main.

**Checks for 0.2.1.** LaTeX, answer preview, Journal and editable source passed in Chrome. Plugin typecheck, lint, packaging, 104 tests and packaged browser suite passed with one live Docker test skipped. See [math screenshot](screenshots/lh-math-narrow.png).

**Checks for 0.2.0.** Plugin build, typecheck, lint, 101 checks, bidirectional T3 and Chrome study, and the packaged browser suite passed. One live Docker check skipped. Independent review led to a disclosure after an answered question, with a regression test. A CLI attestation guards learner submissions.

**Prior 0.1.0 baseline.** Clean dependency setup, SDK, typecheck, lint, host production build and dedicated-profile launch passed. The host API returned an active plugin, loss focus, 8 units and execution disabled. npm test passed 7,695 checks with 2 Windows-only skips. Plugin tests passed 95/95 including live Docker. Runner passed 10/10. The exact ZIP passed desktop, Chrome, saved draft, journal, upgrade, rollback, removal and native parity checks. See [matrix](TEST_MATRIX.md).
