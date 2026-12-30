[Contracts](../../plugins/research-learning/src/contracts.ts) are frozen for v1. Server-only curricula export units, integrative, tracks and matches. Evidence exports project(events, nowISO, zone, offsets), effective and analytics. Runner provides run(unitId, source, signal), briefs, setup and recover. Task IDs are stable across these modules.

## Runtime contracts

- Every `study` bridge request uses an operation name. Reads return a profile revision. Writes require that revision, and stale calls fail without replacing work. The frontend serializes autosaves. The runner and model selector cannot commit over a changed profile.
- State, Task, Entry, Revision, Project and Experiment are defined in engine.ts. Item and Unit are authored bank records. A Goal contains an application, pass condition, minutes, deadline and target. A Review is a derived DimensionState, rebuilt from evidence and the selected local calendar. Global IDs are never inferred from native plan nodes.
- The server returns a public task during placement or assessment and an isolated prompt for an active teach-back. On submission the server verifies the commitment. A reviewed judgment links its predecessor with supersedes. Event keys include profile, source occurrence, item, skill, dimension, attempt and rubric.
- `coachPreview` allows authored public exercises only. `coach` selects one whitelisted reasoning prompt with 0–2 attempts, a 64-token output ceiling and cancellation. It cannot write grades. Native chats are separate.
- Runner v1.1 selects standard or transfer families with a fourth boolean argument. Input is a single UTF-8 program, not file paths or a shell command. The result exposes status, duration, checker revision and bounded output.
- Portable v1 transfer is conservative. Project hash validation protects integrity, imported verdicts are provisional, disclosure restrictions merge, and no restore authorizes model access, native history or Docker. Full stopped-host recovery requires a private profile backup.

## Companion contract

`advance` takes the pending turn id, exact answer, next topic and one question. Like `reply` it accepts optional confidence, neutral note, post-answer feedback, and either a short `gap` or the id of a gap it `resolves`. Assisted or corrected answers cannot close observations. The new fields are optional within the current journal version. Import keeps observations outside local planning and drops links to conflicting local gaps. An older plugin must use its matching pre-upgrade backup.

`companion` in the progress section contains active unit, topic, time, per-unit discussion counts, observations, due discussion recalls and one recommendation. Default summary limits observations to four. See [T3 protocol](T3.md) for the action mapping. Active checks and teach-backs exclude this projection entirely. No recommendation writes a grade.
