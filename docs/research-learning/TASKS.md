# Implementation register

Branch `research-learning/integration`. Code freeze `e2babedd`. See [verification](TEST_MATRIX.md) for exact commands and [audit](EVALUATION.md) for limits. Each row maps one requested capability to the integration surface and acceptance evidence. Paths are relative to plugins/research-learning unless noted.

|ID · plan|Owner|Depends|Status|Acceptance criterion|Evidence|
|---|---|---|---|---|---|
|M0 §1–3|Lead|approval|VERIFIED|Pin host, install optional plugin, persist and reopen a fixture without changing core defaults|baseline.md, tests/parity.test.ts, tests/browser.mjs|
|R01 §4|Evidence|M0|VERIFIED|Scoped durable journal rejects stale writes, recovers valid revisions and deduplicates checks|src/storage.ts and evidence.ts, tests/storage.test.ts|
|R02 §4–5|Evidence|R01|VERIFIED|Separate dimensions, null placement distinction, minimum required level, retain peak|tests/evidence.test.ts and teach.test.ts|
|R03 §5|Lead|R01|VERIFIED|Vote error triggers one contradiction at a time and records objection|src/policy.ts, tests/integration.test.ts and audit.test.ts|
|R04 §5–6|Lead|R02|VERIFIED|Fade assistance, honor overrides, preserve disclosure restrictions|src/engine.ts, tests/journeys.test.ts and portable.test.ts|
|R05 §5|Evidence|R02|VERIFIED|A fresh delayed check is needed, demote once on verified failure|tests/evidence.test.ts, journeys.test.ts|
|R06 §7|Planner|R05|VERIFIED|DST, late returns, partial next day, repair, local calendar separate from elapsed time|src/evidence.ts, tests/evidence.test.ts|
|R07 §6|Lead|R02|VERIFIED|Retire families, withhold keys, submit only once, preserve drafts, retry grading|src/engine.ts, tests/browser.mjs and journeys.test.ts|
|R08 §7|Planner|R06|VERIFIED|Long goal, deadline, weekly milestone and daily plan fit budget, include exploration|src/planner.ts, tests/planner.test.ts|
|R09 §7|Planner|R08|VERIFIED|Resume a blocked revision or take earliest prerequisite|tests/planner.test.ts and journeys.test.ts|
|R10 §5|Lead|R03|VERIFIED|Original, Socratic and Independent routes, placement with no early grades, reviewed explanations|src/engine.ts and teach.ts, tests/integration.test.ts, teach.test.ts, parity.test.ts|
|R11 §6|Lead|R04|VERIFIED|One active practice task, assistance ledger, review variants and immediate overrides|src/review.ts, tests/journeys.test.ts|
|R12 §6|Runner|M0|VERIFIED|Plans and commits, diff, isolated tests, artifact-only path, cancellation and limits|tools/research-runner/runner.test.ts at root, tests/browser.mjs|
|R13 §6|Lead|R01|VERIFIED|Freeze before comparison, human review of defensible alternatives, no novelty claim|tests/audit.test.ts and journeys.test.ts|
|R14 §6|Lead|R07|VERIFIED|Assess solo or with mixed final, keep held-out families, require all project and theory checks|tests/graduate.test.ts, journeys.test.ts|
|R15 §7|Lead|R13|VERIFIED|Prediction, conditions, artifact, result revisions, charts, reflection and correction survive reload|src/lab.ts, tests/lab.test.ts and browser.mjs|
|R16 §6|Runner|R12|VERIFIED|Two distinct implementation families per ML unit, mutations fail, delays and critique tracked|tools/research-runner at root, tests/audit.test.ts and graduate.test.ts|
|R17 §8|Course|R13|VERIFIED|Offer neutral reinvention briefs and hold back comparison until results|src/curricula.ts, tests/course.test.ts and journeys.test.ts|
|R18 §6–8|Course|R11|VERIFIED|Verbal, math, code, empirical and visual work in a shared course|tests/course.test.ts, lab.test.ts, browser.mjs|
|R19 §5–8|Course|R18|VERIFIED|Generalize across held-out task and project families|tests/graduate.test.ts and journeys.test.ts|
|R20 §7|Evidence|R05|VERIFIED|Independent rates, missing data, confidence, time, methods and delayed intervals|src/evidence.ts, tests/evidence.test.ts|
|R21 §7|Course|R20|VERIFIED|Predeclare comparisons, match actual sequences and suppress unsupported inferences|src/comparison.ts, tests/comparison.test.ts|
|R22 §2,9|Lead|M0|VERIFIED|Keep local opt-ins, exclusion, pause, pin, assistance and choice of policy|src/main.ts and backend.ts, tests/browser.mjs and planner.test.ts|
|R23 §4,11|Evidence|R01|VERIFIED|Export, conservative merge, corruption recovery, migrations, erasure, upgrade and rollback|tests/portable.test.ts, storage.test.ts, audit.test.ts and browser.mjs|
|R24 §8|Course|R10–19|VERIFIED|Seven ML units, probability, four outlines, two reserved finals and independent reference checks|src/curricula.ts, tests/course.test.ts and graduate.test.ts|
|Q1 §2,10|Evidence|M0|VERIFIED|Native records, tools and prompts survive absent, disabled, enabled and removed plugin|tests/parity.test.ts, browser.mjs|
|Q2 §9–10|Runner|R22|VERIFIED|Desktop and browser, narrow and light, keyboard control and restart|tests/browser.mjs, screenshots/|
|Q3 §9–10|Evidence|R10|VERIFIED|Bounded local/fake provider selection, cancellation, malformed response, no tool authority|src/coach.ts, tests/coach.test.ts|
|Q4 §10|Lead|Q3|BLOCKED|Live provider call with approved model and budget|tests/live.mjs dry run only. No configured funded slot in the isolated profile|
|Q5 §11|Lead|R01–24|VERIFIED|Clean package, test install, checksums, source and rollback evidence|release.json, TEST_MATRIX.md and browser.mjs|
|T1|Curriculum|R01|VERIFIED|Four phases, 22 topics, one question at a time, eight app checkpoints|plans/Math-to-Transformers.md, T3.md|
|T2|Engine, UI|R01–24|VERIFIED|Persistent discussion, no automatic credit, portable, absent during exams|tests/dialogue.test.ts, screenshots/lh-t3.png|
|T3|Lead|T1–2|VERIFIED|Use the same engine with or without a running browser, reject stale writes, support five modes|tests/study.mjs and packaged tests/browser.mjs|
|T4|Lead, QA|T3|VERIFIED|Render LaTeX in prompts and discussion, preview learner math, preserve source and code|tests/math.test.ts, tests/study.mjs, screenshots/lh-math-narrow.png|
|T5|Dialogue|T3|VERIFIED|Save an answer, provisional observation and next prompt atomically without mastery credit|tests/dialogue.test.ts and tests/study.mjs|
|T6|Lead|T5|VERIFIED|Shared T3 + Overview recommendation, review, evidence, current topic and project context|tests/companion.test.ts, tests/study.mjs|
|T7|Sync, QA|T6|VERIFIED|Live change delivery, exam privacy, responsive and classic exercise paths|tests/live.test.ts and packaged Chrome and Electron smoke|
|T8|Lead, graph|T6–7|VERIFIED|Obsidian-style notebook, searchable study notes, tabbed reading, LaTeX, outline, linked units and keyboard graph|Synthetic Chrome notebook journey|
|T9|Lead, file QA|T5|VERIFIED|Prompt a private editor, recover saved work without overwriting, preserve indentation, deny all file operations during a check|tests/editor.test.ts and tests/study.mjs|
|T10|Subject|T5|VERIFIED|Separate custom discussion, concept recall and graded units|tests/subject.test.ts|
|T11|Notebook|T8|VERIFIED|Group notes, pan, zoom and keep the camera through refresh|tests/study.mjs synthetic Chrome run|
|T12|Notes IO, lead|T10|VERIFIED|Opt-in local sync, safe annotations, conflicts, erasure, offline backup and upgrade|tests/notes-io.test.ts, tests/vault.test.ts and CLI rehearsal|
|T13|Lead|T11–12|IN_REVIEW|Installable desktop map, next-note and check lock|tests/obsidian.mjs passed. Final desktop retest blocked by graphics incident|
|T14|Lead|T12|VERIFIED|Pause and first-sync interruption preserve ownership and prevent stale writes. Conflicts are isolated.|tests/vault.test.ts|
|T15|Lead|T13|VERIFIED|Bundled map refresh, guarded navigation, graph updates, recall and shutdown work in memory.|tests/obsidian.mjs|
|T16|Dialogue|T5|VERIFIED|Attach, revise and restore structured readings on answered turns only, without grades or changing a pending question|tests/reference-dialogue.test.ts, tests/note-client.mjs|
|T17|Notebook, content|T11,T16|VERIFIED|Read definitions, derivations, worked examples, recall and separate observation states for nine introductory topics|src/ml-notes.ts, tests/reference-notes.test.ts, synthetic in-memory UI|
|T18|Lead|T12,T16|VERIFIED|Retire old pending prompts and merged names without dropping annotations or replacing edited content|tests/reference-notes.test.ts, tests/note-client.mjs|
