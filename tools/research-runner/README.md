# Research runner 1.1

Optional CPU verifier for Research Learning. The plugin backend bundles the local orchestrator and checker. The Python runtime is a separate, digest-pinned Docker image. No daemon listens for project submissions. Native Coding Questions is unchanged.

## Setup and verification

Use Node 26, a trusted local Docker CLI on PATH, and a Linux Docker engine with cgroups v2, seccomp and a Unix socket. Tested with Docker Desktop 27.3.1 on Apple Silicon. Start Docker, then run these commands from the repository root.

```sh
docker pull python@sha256:e7eb637a371cde6969075753238611dfda78dc9eeea4b5790708ebf4f1addee7
LH_RUNNER_LIVE=1 node --test tools/research-runner/runner.test.ts
```

Enable the runner in Research Learning after verification. Offline checks omit LH_RUNNER_LIVE and skip container exercises. A missing image, unsupported runtime or unavailable daemon cannot earn credit. Save the artifact and rerun after fixing the setup. For upgrades rerun the suite before switching the image or changing a checker. To package separately, run `git archive --format=zip --output=/tmp/research-runner.zip HEAD tools/research-runner LICENSE`.

## Protocol

The host calls `run(unitId, source, signal?, advanced = false)` with one of loss, autodiff, mlp, bigram, attention, decoder or research. Each unit has a separate transfer family (`advanced=true`) with a distinct solution contract. The tasks cover online affine updates, directional differentiation, sensitivity analysis, interpolated frequencies, sparse masking, rotary keys and a paired sign-flip test. See `advancedBriefs` for the corresponding public instructions. A single UTF-8 source string (64 KiB max) defines solve(case). No file paths, symlinks, shell commands, packages, caller-controlled argv, user images or custom limits are accepted by the protocol. CPython 3.13.18 standard library only. The container receives one JSON document containing source and seeded cases via stdin. It returns one JSON array, one value per case, via stdout. The host checks shape, finiteness and reference tolerances, or evaluates returned weights independently. Never parse output as instructions. A pass establishes observable results on these cases only. It cannot prove a particular algorithm, authorship, originality or absence of hard-coding.

The result includes status, bounded feedback, durationMs and revision. Use the public briefs for examples. To add a task, define its cases, brief and host-side check in exercises.ts, add a test-only reference in references.ts, include mutations and increment the revision. Do not include reference implementations in frontend assets. No hidden assessment keys enter the sandbox.

## Isolation and recovery

One concurrent task per module. Only a local Unix endpoint is supported. A new container starts with uid and gid 65534, dropped capabilities, no privilege escalation, builtin seccomp, no host mounts or socket, read-only root, isolated network, disabled IPC and Docker logging, 8 MiB tmpfs, 16 tasks, one CPU, 128 MiB memory without extra swap, 64 open files, four CPU seconds per process, eight seconds under a separate PID 1 supervisor, ten seconds host wall time, 32 KiB combined output. The bootstrap checks effective limits before evaluating source, signals readiness and launches a supervised worker. Worker exit codes cannot masquerade as preflight failure. Only allowlisted built-in exception labels can reach submitted feedback. No application secrets are passed to the container. The CLI and local engine are trusted. The source and cases travel through stdin, outside process arguments. The host keeps expected values and grading logic. Failures expose bounded feedback.

Normal exit uses automatic removal. Interrupts and limits force removal by a random name. Startup recovery scans only runner-labelled containers with the expected name older than 15 seconds. If Docker becomes unreachable while a job is active, restart Docker and run `node --input-type=module -e "import {recover} from './tools/research-runner/index.ts'; await recover()"` after 15 seconds. No host workspace exists to restore. The plugin retains learner submissions independently.

Containers share a kernel. Use a dedicated disposable VM for adversarial workloads. This is local self-assessment, unsuitable for hostile multi-tenant use. A device administrator can inspect inputs or change the checker. Docker Desktop or daemon failures can interrupt execution. Pinning avoids silent upgrades and requires deliberate patch updates. Removing or disabling this plugin does not remove the separately installed Python image.
