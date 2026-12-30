# Ten synthetic learner transcripts

These are deterministic replays of the [Research Learning engine](../../plugins/research-learning/src/engine.ts). Each case started with `fresh()` at `2026-03-07T20:00:00.000Z`. The replay sent `act(state, command, now)` and read `present(state, now)`. Quoted prompts and responses are excerpts from those calls. Explanatory notes report the state after each exchange. Exam text, keys and post-grade solutions are withheld.

Each pair tests the difference between a convincing performance and one that leaves an important gap. The cases use synthetic learners and local authored feedback. They provide no estimate of how much anyone learned.

## Learn · a number and its justification

**Sound reasoning.** Sent `learn`, three individual `answer` commands, then `learn` and two responses to the same guided item.

> Tutor — For predictions wx, inputs [1, 2], targets [2, 4] and w = 0, what is the derivative of mean squared error with respect to w, without a factor of ½?
>
> Learner — −10. Average 2(wx − y)x over both samples.
>
> Tutor — A sensor predicts zero for targets 2 and 4. What is its mean squared error?
>
> Learner — 10.
>
> Tutor — Starting at w = 0, what does w -= 0.1 * g produce when g = −10?
>
> Learner — 1.
>
> Tutor — Placement complete · provisional only. Q1 pass · Q2 pass · Q3 pass
>
> Tutor — After one update the weight is 1. With inputs [1, 2] and targets [2, 4], what is the mean squared error for predictions wx?
>
> Learner — 2.5.
>
> Tutor — Which step makes your result follow? Add it in Reasoning, or pause to work silently.
>
> Learner — 2.5. The two squared errors are 1 and 4. Their mean is 2.5.
>
> Tutor — Reference matched. The residuals are −1 and −2. The mean of their squares is 2.5.

The first two placement replies produced no public grades. The guided answer without reasoning received a partial verdict. The explanation completed the same problem. One family cannot establish independent proficiency.

**Correct result, flawed rule.** Repeated the same diagnostic with one change to the learner's reasoning.

> Learner — −10. The majority vote decides the sign.
>
> Learner — 10. [Second placement answer]
>
> Learner — 1. [Third placement answer]
>
> Tutor — What is the sum of −8, −18 and +32?
>
> Learner — 6.
>
> Tutor — Which way does the weight move when you subtract a positive mean gradient? Answer increase or decrease.
>
> Learner — decrease.
>
> Tutor — If gradients cancel, must every individual error be zero? Answer yes or no.
>
> Learner — no.
>
> Tutor — Reference matched. Opposite gradients can cancel away from individual optima. Stationarity alone does not establish global optimality.

The first diagnostic was partial. All three repair responses remained provisional. The contradiction isolates a specific mistake. The rule recognizes selected expressions of majority voting. It cannot verify arbitrary prose, and a yes/no reply alone gives little evidence about why cancellation is possible.

See [placement and reasoning checks](../../plugins/research-learning/tests/integration.test.ts) and the [delayed gradient journey](../../plugins/research-learning/tests/journeys.test.ts).

## Practice · repeated variables

**Independent attempt.** Sent `practice` on `autodiff`, then alternated `answer` and `practice`.

> Tutor — A graph sets a = x*x and b = a*x. What is db/dx at x = 2?
>
> Learner — 12. 4 from the last x, plus 8 from the path through a.
>
> Tutor — Reference matched. The path through a contributes 8. The final direct edge contributes 4.
>
> Tutor — A node u = x² feeds both sides of z = u − u. At x = 3, what gradient reaches x?
>
> Learner — 0.
>
> Tutor — Reference matched. The sensitivities +1 and −1 cancel at u, leaving zero at x.
>
> Tutor — A sensor reading x is squared once. Two consumers multiply that result by 3 and 2 and add their outputs. At x = 2, what sensitivity reaches the sensor?

Both attempts used zero help. The next question allowed help level 1, down from 2. The two immediate successes still lacked a delayed check and a transfer demonstration.

**Missing a path.** On the first problem, the learner requested `hint` and answered with 95% confidence. On the cancellation problem they requested `tell`.

> Tutor — Count the uses of x including the last multiplication.
>
> Learner — 8.
>
> Tutor — This result differs from the reference. The path through a contributes 8. The final direct edge contributes 4.
>
> Learner — [Just tell me]
>
> Tutor — 0 · The sensitivities +1 and −1 cancel at u, leaving zero at x.

The first attempt recorded failure with help 2. The second recorded disclosure with help 4 and an ungraded verdict. The next question returned to help 2. Feedback identifies the missing path, though it does not require the learner to reconstruct that path before moving on.

See the [hint, confidence and fallback journeys](../../plugins/research-learning/tests/journeys.test.ts).

## Build · independent plan and artifact

**Checkable implementation.** Sent `build` for `loss`, attempted `critique`, then sent `commit` and `critique` with the same draft. The source was the scalar regression specimen in [references.ts](../../tools/research-runner/references.ts).

> Brief — Implement scalar regression with mean squared error. Compare the analytic gradient to central differences at three weights, then log SGD trajectories at stable and unstable step sizes.
>
> Learner — Check the gradient with central differences on the same batch, then update w.
>
> Engine — Commit this revision first.
>
> Learner — [Committed the reference source and plan]
>
> Engine — Check the averaging convention, signed magnitudes, finite-difference tolerance and strict stability boundary. Control the targets and starting weight.
>
> Engine — Which counterexample would expose a silent error?

The revision retained its pre-critique help flag. Subsequent work on this project was marked assisted. The host checker accepted a set of five output vectors calculated independently from the fixture inputs using the reference algorithm.

**Constant-output mutation.** Repeated the same actions with the [runner test's mutation](../../tools/research-runner/runner.test.ts) that overrides the solution to return zero.

> Learner — Always return a zero loss.
>
> Engine — Commit this revision first.
>
> Learner — [Committed the mutation]
>
> Engine — Check the averaging convention, signed magnitudes, finite-difference tolerance and strict stability boundary. Control the targets and starting weight.
>
> Engine — Which counterexample would expose a silent error?

The [external checker](../../tools/research-runner/exercises.ts) rejected five scalar zeros. The rubric prompt was identical in both cases. It can encourage a test strategy but cannot distinguish a working algorithm from this mutation. Saving either source produced no proficiency evidence.

**Execution boundary.** This replay treated Python as text. It called `verify("loss", outputs)` on data in the host. The passing vectors used mean squared error, the analytic slope, a centered difference with step 0.00001 and full-batch updates. It did not execute Python, launch containers or record simulated runner passes. See the separate [isolated execution suite](../../tools/research-runner/runner.test.ts) for actual program execution.

## Discover · an unexpected change of units

Both branches used the built-in [controlled experiment](../../plugins/research-learning/src/lab.ts). The sequence was `scale` before a prediction, then `propose`, `scale` with eight updates, and `result`. The intervention multiplied both inputs by ten with fixed targets and a zero starting weight. The alternative mechanism was that only the optimum moved. Convergence at the original rate on the scaled data would weaken the instability prediction.

**Supported prediction.**

> Brief — A sensor starts reporting numbers ten times larger. Targets stay fixed. Which constant update sizes will still let a one-parameter fit settle?
>
> Engine — Commit a prediction first.
>
> Learner — The old rate diverges. A 100× smaller rate recovers the original trace. [70% confidence]
>
> Learner — Two shrinking traces agree. The middle run diverges.
>
> Comparison — Compare trajectories at two step sizes on either side of the observed stability boundary. Measure how the slope of the gradient changes when the sensor units change. Compare the fitted predictions in the original units and record overflow as divergence.

The comparison was empty before the result. The original and adjusted runs both ended at loss 0.000152587890625. Keeping the original rate after scaling produced a loss of approximately 1.10443 × 10²⁸. This supports the prediction on this fixture. It does not establish a general scaling law.

**Contradictory interpretation.**

> Learner — A tenfold change never matters. [99% confidence]
>
> Learner — All three runs converged.
>
> Learner — [Dated correction] The unadjusted scaled run diverged.

The engine accepted the contradictory first report and kept the correction as a second result. The frozen prediction survived. Only one ungraded design event was recorded. The journal preserves disagreement for review, but free-text reporting still needs a reader to catch the mismatch.

See [scaling checks](../../plugins/research-learning/tests/lab.test.ts) and the [alternative-design journey](../../plugins/research-learning/tests/journeys.test.ts).

## Assess · a held-out unit exam

Both branches used the first `attention` exam with help 0. Sent `exam`, `hint`, `draft`, a JSON round trip, `next`, `submit`, duplicate `submit`, and `grade`. Brackets summarize private content. The correct responses came from the test harness. No solution was requested from a provider.

**Two passing items.**

> Learner — [Requested a hint]
>
> Engine — Submit or leave before requesting help.
>
> Learner — [Saved the first answer, reopened it, continued and submitted the second answer]
>
> Engine — Submitted. Retry grading. [Second submission refused]
>
> Grade — [Derivation passed. Transfer passed.]

No evidence appeared before grading. The two passes shared a single exam attempt. Each dimension had only one successful family, so the confirmed skill level remained unknown.

**Confident transfer error.**

> Learner — [Restored the same first answer, then submitted a wrong second answer with 95% confidence]
>
> Engine — Submitted. Retry grading. [Second submission refused]
>
> Grade — [Derivation passed. Transfer failed.]

Only transfer entered the immediate repair queue. The recorded confidence can be compared with the outcome. A numeric answer alone cannot reveal whether a wrong response came from calculation, interpretation or guessing.

See the [unit and mixed-final journeys](../../plugins/research-learning/tests/journeys.test.ts), [submission timing checks](../../plugins/research-learning/tests/integration.test.ts) and [reviewed teach-backs](../../plugins/research-learning/tests/teach.test.ts).

## Reproduction and limits

From the repository root, run the companion fixtures with Node 26.

```sh
cd plugins/research-learning
node --test tests/{journeys,integration,lab,graduate,teach}.test.ts
```

The companion run during this review passed 27 tests and skipped the opt-in live runner graduation test. The files exercise related behavior and do not snapshot these exact words. These transcripts cover local engine behavior. Browser rendering, durable file recovery, container isolation and live-provider behavior each require their own verification.
