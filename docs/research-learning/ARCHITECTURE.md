# Architecture and extension guide

Research Learning is a community plugin under [plugins/research-learning](../../plugins/research-learning). The root runtime, native records, graph algorithms, provider defaults, session prompts, built-in plugins and core-plugins.json are unchanged. The launcher installs the built package into an ignored study profile. A user of the stock host can install the same ZIP manually.

## Boundaries

| Boundary | Authority |
|---|---|
| Host | Providers, native Teach and Practice, prompts, model tools, settings, session records, plan visits, graph propositions and reasoning chains |
| Plugin frontend | SDK views, settings and session panel, DOM controls and explicit commands. It imports server types only. The build rejects additional browser dependencies. |
| Plugin backend | Validation, scope checks, frozen questions, scoring, serialized state changes and public projections. Raw saved answers, solutions and disclosures never form a model transcript. |
| Project runner | An opt-in host-side Docker orchestrator and external deterministic checker. The submitted Python receives data cases only. [Threat model and setup](../../tools/research-runner/README.md) |
| Human reviewer | Rubric-based judgments of explanations and experiments. Identity is attested locally. No authentication or proof of novelty. |

## A turn

The frontend calls the study operation with an action and expected revision. The backend reads the latest validated journal revision inside the SDK write queue. A mutation increments the revision, checks phase authority, changes the profile and publishes an atomic text replacement. The checksum detects accidental damage. It does not authenticate the device owner. Only the current task is returned during a controlled attempt. Optional coaching reserves its call allowance before inference. Docker and inference run outside the write scope. On return the same revision must still be current. Live notifications are hints to reread state.

Assess selects unused authored families, freezes private items and a policy digest, timestamps the start and retires the families. Submit commits the final draft once. Grade runs separately against the sealed content. A grading failure leaves the submitted state available for retry. Delayed evidence uses question exposure and submission time, never time spent waiting for grading. Scores can be challenged. An unsupported replacement verdict is retained as an objection. Original results continue to govern verified performance.

A graph reference records coverage, a journal records an investigation, and a skill level is projected from reviewed evidence. The course's numeric theory target combines derivation and transfer by minimum. Completing the ML course additionally requires independent implementation and the integrative final. Explanations, delayed recall and experimental judgment are shown separately to avoid duplicating attempts.

## Extending

1. Edit [curricula.ts](../../plugins/research-learning/src/curricula.ts). Keep IDs stable, version a changed rubric and supply observable objectives, prerequisites, distinct families and checked references. Use numeric keys only where objective. Open-ended explanations belong to human review. No arbitrary course JavaScript or remote course loader is accepted.
2. Add review variants in [review.ts](../../plugins/research-learning/src/review.ts), review prompts in [teach.ts](../../plugins/research-learning/src/teach.ts) and independent fixtures in tests. Keep the two mixed-final families separate from unit exams. Update portable restrictions for new disclosure kinds.
3. For a new executable task edit the runner’s exercises, external checks and test-only Python references. Require positive, negative and isolation cases. Never mount the checkout, grant network, send a solution or launch a fallback Python process.
4. For a new policy change [policy.ts](../../plugins/research-learning/src/policy.ts), increment its identifier and add a deterministic transcript and a provider trace. Keep changes scoped to plugin kinds. No global instructions. Validate model selections against authored options.
5. When adding state, validate in storage.ts, update purge and portable merge, test old records and two migration passes. Keep active item keys out of public views and exports. Build and install via the [README](../../plugins/research-learning/README.md). The SDK is regenerated from the pinned checkout, never copied from another release.

## T3 companion

The tutor drives all five modes through [the study client](T3.md). It runs the plugin offline or uses the same backend as the open app. The client never reads a T3 database. Agent instructions in this checkout are the entry point. An answer, an optional observation, assistance and the follow-up can be written in one transaction. The engine computes [companion.ts](../../plugins/research-learning/src/companion.ts) only after active task and teach-back guards. Both the client and [overview.ts](../../plugins/research-learning/src/overview.ts) use that projection. Extend it in one place and add synthetic clock fixtures to companion.test.ts.

The existing today route mounts Overview. Exercises opens the classic study surface. [live.ts](../../plugins/research-learning/src/live.ts) coalesces revision notices, refetches on reconnect and visibility, and removes its listeners at unmount. Only the revision is broadcast. The serialized UI keeps expanded evidence and focus across refreshes. An external check hides history and holds interrupted editor text in memory for manual recovery on return. The interrupted text never enters an export or a model prompt. Classic editors never silently rebase their writes.

### Notebook

The Overview route opens a read-only notebook inside the bounded plugin surface. [notebook.ts](../../plugins/research-learning/src/notebook.ts) projects existing discussion turns and units into tabs and searchable notes. Tab, drawer and search state are per mount. Navigation never calls focus on the engine. [graph.ts](../../plugins/research-learning/src/graph.ts) draws the actual prerequisite links using stable node positions and supports keyboard selection. When adding a curriculum unit, add its position and short label to the layout. Files and outline use drawers at smaller sizes. The host controls its normal title bar, session sidebar and settings.

### Code and note files

The T3 client alone imports the [editor adapter](../../plugins/research-learning/scripts/editor.mjs). The plugin cannot launch a process to edit a file. The backend stores an optional simple filename on a dialogue turn. Files are created exclusively below the ignored private notebooks directory and survive plugin erase or rollback. Opening an existing file never replaces it. On this Mac Launch Services targets Visual Studio Code directly because the command named code on PATH may be unrelated. Only explicit relays copy saved text into the journal. Execution still requires the opt-in isolated Build runner.
