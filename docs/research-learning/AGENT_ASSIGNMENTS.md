Shared integration branch with disjoint file ownership and path-specific commits to avoid replicating a large installed checkout on 16GB. Lead owns integration, UX, persistence, policy, assessment, planning, journals, QA and packaging. Course owns curricula.ts and course tests. Evidence owns evidence.ts and evidence tests. Runner owns tools/research-runner. Cross-provider review follows integration.

## T3 handoff

The curriculum agent wrote the 22-topic plan, the dialogue agent owned state, restore and engine fixtures, and the notebook agent implemented Today and Journal. The lead implemented client, launcher, handoff tests and integration. An independent cross-provider review checked both host paths on a synthetic profile and identified the post-answer feedback gap. See [verification](TEST_MATRIX.md).

## Companion

Dialogue owns atomic discussion and observation validation. Sync owns the revision listener and backend notices. QA owns the synthetic Chrome ↔ T3 journey. The lead owns recommendations, UI, integration, documentation and release verification.

The graph contributor implemented SVG navigation and checked all eight units and seven edges. The lead integrated the notebook and tested it in the dedicated launcher. Independent review found the interrupted-editor and placement issues recorded in the verification matrix.

Editor QA owns the eight temporary-file fixtures. The lead implemented the local-only adapter and file relay. Cross-provider reviews covered editor safety, observation semantics, live refresh and assessment privacy.

## M10
Lead owns concept projection, T3 handoff, launcher sync, Obsidian plugin and release. Subject owns discussion identity and recall. Notebook owns sidebar and graph interaction. Notes IO owns protected vault updates. Review against synthetic profiles before rollout.

## M10.1
The lead owns fixes and bounded verification. Independent read-only reviews covered the vault writer and map controller. A separate cross-provider review checks publication and navigation boundaries. No desktop processes are part of these checks.

## M11
The content contributor wrote and checked nine connected synthetic examples. Dialogue implemented reference validation at the turn boundary, storage and import fixtures. Notebook implemented and exercised the reading surface in memory. The lead owns the shared reference schema, projection, vault and T3 integration, regression tests and rollout. Independent review flagged retirement collisions, protocol omissions and the need to separate reading from help and grading. The release includes follow-up tests and tutor instructions.
