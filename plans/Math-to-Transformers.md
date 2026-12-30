# From a house price to a transformer

**Goal** — Build a predictor, explain how it learns, then find a problem it cannot solve. Repeat until you can design, implement and challenge a causal transformer yourself.

## Start here in T3

Say **“Continue my math-to-transformers lesson”** in this project. Resume the last unanswered question. If you're starting fresh, take a blank page and allow about 15 minutes for five diagnostic questions, one at a time. Think aloud. Mark any guess and optionally give your confidence from 0 to 100. No notes, hints or grading until the diagnostic ends. Gaps are useful.

### Diagnostic 1 of 5

You have historical house sales. Each row contains square footage, number of bedrooms, age in years and the actual selling price. For a new house, the three inputs are **[2000, 3, 15]**, in that order. You have mathematics and no machine learning libraries.

**What mathematical function would you use to turn those three numbers into a predicted selling price, and why would you choose it?**

---

## After the diagnostic

Show the starting skill map, including what remains unassessed. Pick the first gap that stops you explaining your prediction. Move quickly through anything you can reconstruct unaided. Spend the whole block on one confusing step if needed.

Follow [Jane Street’s Socratic Tutor](https://github.com/janestreet/agent_skills/blob/45a7e47ad18b692e0df94df5619bc38b482f3d51/socratic-tutor/SKILL.md). Start with a concrete case. Predict, justify, derive, then implement and compare. If the reasoning fails, try a counterexample. After two or three unsuccessful attempts, explain the missing step briefly and test it in a different setting. Preserve unconventional solutions when they survive the checks.

Use **harder**, **easier**, **just tell me**, **show progress** or **save state** as needed. A direct answer counts as assistance. During an independent assessment, submit or leave before asking for help.

### A flexible first evening

| Time budget | Work | What to keep |
| --- | --- | --- |
| 15 min | Diagnostic | A starting map with uncertainties |
| 40 min | Geometry and matrix operations | A sketch and a dimension check for several houses |
| 10 min | Break | |
| 50 min | Prediction, uncertainty and loss | A small dataset on which two plausible choices disagree |
| 45 min | Dinner | |
| 50 min | Gradients and learning | A hand calculation and a prediction about the next update |
| 10 min | Break | |
| 40 min | Implement a tiny predictor | A working test or the smallest case that still fails |
| 15 min | Closed-book recall | Reconstruct today's method on a new example and name the first unexplained step |

With **only 30 minutes**, do the diagnostic, spend ten minutes on the first gap and reserve five for recall. Move unfinished work to the next session. Begin that session with a fresh problem before reopening notes.

## Four phases

Each row names something to demonstrate. The eight LearnHarness units below provide focused checks along the way. The 22 topics also include open-ended work in T3. The app's unit placement questions are separate from the opening diagnostic.

### I · Mathematical foundations

| # | Topic | Demonstration |
| --- | --- | --- |
| 1 | Vectors and geometry | Sketch two observations. Defend a measure of similarity after changing units. |
| 2 | Matrix multiplication | Draw a transformation, track shapes and verify a batch calculation by hand. |
| 3 | Probability and statistics | Count outcomes in a frequency tree, reverse a conditional and explain the change. |
| 4 | Calculus | Predict the effect of a small perturbation, derive it and check it numerically. |

**Checkpoint** — Try **Conditional probability** (`probability`). Transfer the same reasoning to a new population. For the geometry work, switch from houses to a different set of measurements without losing track of units.

### II · How machines learn

| # | Topic | Demonstration |
| --- | --- | --- |
| 5 | Linear models | Defend the assumptions of your house predictor and give a case that breaks them. |
| 6 | Loss functions | Construct two ways to score mistakes. Find data where they prefer different predictors. |
| 7 | Gradient descent | Derive an update and predict the effect of changing feature scale or step size. |
| 8 | Neural networks | Construct a dataset that motivates a hidden layer and test whether it helps. |
| 9 | Backpropagation | Trace a shared parameter through multiple paths and check against finite differences. |
| 10 | Generalization | Compare training and held-out results. Investigate a misleadingly good score. |

**Checkpoint** — Use **Loss and optimization** (`loss`), **Chain rule and autodiff** (`autodiff`) and **Neural networks** (`mlp`). In Discover, freeze a prediction before trying the feature-scaling experiment. For the first major project, train a small NumPy network from random initialization, reproduce one failed run and isolate the cause.

### III · How machines learn language

| # | Topic | Demonstration |
| --- | --- | --- |
| 11 | Language modeling | Specify what a predictor knows at each position and how to score a sequence. |
| 12 | Tokenization | Encode and decode a short corpus. Investigate a previously unseen string. |
| 13 | Embeddings | Trace which vectors change after one training example and explain why. |
| 14 | Logits and softmax | Convert scores to probabilities and stress-test extreme inputs. |
| 15 | Cross-entropy | Derive the training objective from likelihood and check the units of the result. |
| 16 | Training and inference | Design a test separating the effect of changing the prompt from changing the parameters. |

**Checkpoint** — Use **Language modeling** (`bigram`). Build a tiny next-token model, compare it with a simpler baseline on unseen text, then identify two contexts the model cannot distinguish. Explain every operation without the source open.

### IV · Attention and transformers

| # | Topic | Demonstration |
| --- | --- | --- |
| 17 | Contextual representations | Construct two uses of the same token that require different information. |
| 18 | Queries, keys and values | Invent a retrieval rule, sketch it and trace one token's information flow. |
| 19 | Scaled dot-product attention | Derive the computation, annotate every shape and justify the scale as dimension changes. |
| 20 | Causal masking | Write a test that detects access to future information. |
| 21 | Multiple heads | Propose two distinct retrieval tasks and test whether extra heads help at fixed capacity. |
| 22 | Transformer architecture | Assemble a decoder with positions, residual connections, normalization and an MLP. Trace a gradient back from the loss. |

**Checkpoint** — Use **Attention** (`attention`), **Transformer** (`decoder`) and **Research** (`research`). Implement causal attention with a slow loop and a vectorized NumPy version. Predict each result before removing scaling, removing masking, duplicating a key, changing the last token or zeroing a query. Calculate a tiny example by hand before using an interactive attention lab. Compare a decoder against the earlier model with the same data split and tokenizer. Change one factor, repeat across matched seeds and state what the results cannot establish.

## When a picture or a reading would help

Choose **one** resource after a first attempt. Pause at the missing step, predict what comes next, then close it and reconstruct the argument on a different example.

| If you're stuck on… | Use just this part |
| --- | --- |
| How a matrix moves a vector | 3Blue1Brown's [linear transformations](https://www.3blue1brown.com/lessons/linear-transformations/) or [dot products](https://www.3blue1brown.com/lessons/dot-products/) |
| How small changes compose | 3Blue1Brown's [chain rule animation](https://www.3blue1brown.com/lessons/chain-rule-and-product-rule/) |
| Separating predictions from scoring | Stanford CS231n's [linear classification notes](https://cs231n.github.io/linear-classify/), sections on scores and loss |
| The geometry of an update | 3Blue1Brown's [gradient descent](https://www.3blue1brown.com/lessons/gradient-descent/) |
| Why a gradient check failed | Karpathy's [building micrograd](https://www.youtube.com/watch?v=VMj-3S1tku0), the computation graph walkthrough |
| Designing a next-token baseline | Karpathy's [building makemore](https://www.youtube.com/watch?v=PaCmpygFfXo), the first counting model |
| Following information between positions | 3Blue1Brown's [attention walkthrough](https://www.3blue1brown.com/lessons/attention/) |
| Connecting a head to the full architecture | Jay Alammar's [Illustrated Transformer](https://jalammar.github.io/illustrated-transformer/) and §3 of [Attention Is All You Need](https://arxiv.org/abs/1706.03762). Mark which parts belong to the original encoder–decoder design. |

## Record what you can do unaided

Track intuition, derivation and implementation separately. Use **unassessed** until there is evidence. For reflection, use 0 for unfamiliar, 1 for recognition, 2 for an intuitive explanation, 3 for a derivation, 4 for independent application or implementation and 5 for teaching the idea and defending an edge case.

Require two independent checks in different settings before raising a level, including one unaided recall after at least 24 hours. Log partial reasoning and assistance. A failed recall reopens that skill for repair. Revisit earlier ideas at roughly 1, 3, 7, 14 and 30 days, adjusting to actual performance. Keep app grades separate from self-ratings and chat observations. A completed video, a tutor explanation or a copied implementation earns no independent credit.

Use **Learn** for guided reasoning, **Practice** for fresh variants, **Build** for code, **Discover** for experiments and **Assess** for independent checks. The [Build verifier](../tools/research-runner/README.md) runs standard-library Python in Docker. Keep NumPy projects separate and use an isolated environment with NumPy available. Never treat unexecuted code as a passing test.

Finish with closed-book checks across all four phases and a new integrated problem. Keep a private checkpoint of the last attempt, assistance received, open uncertainty and next recall. Start the next session from that checkpoint.
