# M9 · T3-first companion in progress

T5–9 in TASKS.md are in review. Live Overview, notebook navigation, assessments and file relay passed the synthetic study journey and 126 plugin tests. Next verify the packaged release in Chrome and Electron. The Docker daemon did not answer, so the optional live check remains unverified in this run. The last verified release is below.

# M8 · math rendering verified

**Source freeze** [e2cf75183c9ba3c56cc17d24a66278e8ce99c499](https://github.com/vivandoshi08/learnharness/commit/e2cf75183c9ba3c56cc17d24a66278e8ce99c499) on branch research-learning/integration. This is the latest verified code commit. Later commits contain handoff evidence only. [Release manifest](release.json) and [task register](TASKS.md).

**Complete locally.** [T3 study](T3.md), [math-first curriculum](../../plans/Math-to-Transformers.md), five modes, two host session kinds, review and evidence replay, 7 ML units and a conditional probability fixture, optional Docker verification, controlled experiment, preferences, export, migration and removal are integrated. The fork owner is vivandoshi08. Upstream 1527464a and its host defaults are unchanged. The original workspace remains on local main.

**Checks for 0.2.1.** LaTeX, answer preview, Journal and editable source passed in Chrome. Plugin typecheck, lint, packaging, 104 tests and packaged browser suite passed with one live Docker test skipped. See [math screenshot](screenshots/lh-math-narrow.png).

**Checks for 0.2.0.** Plugin build, typecheck, lint, 101 checks, bidirectional T3 and Chrome study, and the packaged browser suite passed. One live Docker check skipped. Independent review led to a disclosure after an answered question, with a regression test. A CLI attestation guards learner submissions.

**Prior 0.1.0 baseline.** Clean dependency setup, SDK, typecheck, lint, host production build and dedicated-profile launch passed. The host API returned an active plugin, loss focus, 8 units and execution disabled. npm test passed 7,695 checks with 2 Windows-only skips. Plugin tests passed 95/95 including live Docker. Runner passed 10/10. The exact ZIP passed desktop, Chrome, saved draft, journal, upgrade, rollback, removal and native parity checks. See [matrix](TEST_MATRIX.md).

**Active workstreams.** None. Two independent audit rounds closed with regression fixtures in the code freeze. Disclosures survive transfer. Self-grading cannot cancel a regression. A different delayed artifact can earn credit after critique. Mixed finals use reserved families.

**Remaining checks and known failures.** No unresolved failure in the exercised suites. Q4 is blocked by the absence of a selected provider and paid evaluation allowance. Windows, signed distribution and longitudinal learning outcomes are unverified. [Limits](KNOWN_ISSUES.md).

**Exact next actions.** In T3, ask to continue the math-to-transformers lesson. For the optional browser view run `npm --prefix plugins/research-learning start` from the prepared checkout, then open http://localhost:3000/plugins/research-learning/today. On a new checkout follow the [setup guide](../../plugins/research-learning/README.md). For future changes read [RESUME](RESUME.md) and repeat the release gates. No public release was created.
