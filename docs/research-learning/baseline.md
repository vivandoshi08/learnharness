Pinned [LearnHarness](https://github.com/amosblomqvist/learnharness/commit/1527464a41b02849b9eb230b3bb77ac984f15342) 0.9.3 API v1, macOS 15.7.3 arm64, Node 26.9.0, npm 11.19.1. Root lock SHA256 5a3554bae52bfe0555915140af11bf05f4101000a7d5aab0b3954242eb058536. Local logs in /tmp/lhbase. Clean build uses git archive upstream/main and cloned dependency tree. Original workspace preserved on main.

Exit codes on 2026-12-29

- npm ci, npm run plugins:setup, npm run typecheck, npm run lint all 0.
- npm test exited 1 under concurrent build load. 7,692 passes, 2 failures in the generated document and generic grading SDK type checks, 1 cancelled Antigravity catalog hydration, 2 skipped. All 15 tests from the three affected files passed serially under NODE_ENV=test with tsx --test --test-concurrency=1. See test matrix for integrated run.
- Isolated upstream npm run build exited 0. A simultaneous working-tree build encountered unfinished main.ts. Rerun after assembly is the release gate.
- Clean production host built in /tmp/lhbase/source. Golden synthetic teaching and practice records are in tests/browser.mjs. Read-only replay captured before installation, after install, activation, disable and removal with restart.

Release rerun at 49273e0c used a fresh archived checkout, locked dependencies and regenerated SDK. Root typecheck, lint, build and dedicated launcher returned success. The launcher was also tested in the prepared workspace. Its temporary server stopped cleanly. Browser fixtures exercised the untouched pinned production host separately. See TEST_MATRIX.md for counts and reruns.
