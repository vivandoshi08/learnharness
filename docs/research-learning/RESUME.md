# Resume

1. Check git status, git log and git remote -v. Use research-learning/integration. Never push upstream or rewrite the original main branch. The fork and modification were authorized in the commissioning request. No publication or paid service commitment was authorized.
2. Read [approved plan](../../plans/LearnHarness-Implementation-Plan.md), [state](PROJECT_STATE.md), [task register](TASKS.md), [decisions](DECISIONS.md) and [limits](KNOWN_ISSUES.md). Verify the pinned host before rebasing. Changes to SDK contracts require rerunning plugins:setup.
3. Follow the [development guide](ARCHITECTURE.md). Reproduce any regression with a synthetic fixture before changing behavior. Use a disposable profile. Never put private data in tests. Keep backend answer data outside browser bundles.
4. Run [release gates](TEST_MATRIX.md) with Docker enabled only for isolated verification. The study app defaults to artifact-only mode. Never use the user's profile for QA. A live coach smoke is separate, requires a configured model and call budget, and defaults to dry run.
5. Before distributing a new bundle, commit all plugin and runner edits. Run package, verify the ZIP root, repeat real-host installation, compare the checksum and preserve the paired source commit. Update this folder. Do not sign, publish or deploy automatically.
