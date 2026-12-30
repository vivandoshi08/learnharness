// Backend only. Never serialize a Unit to the browser. Present public prompts one at a time.
import type { Item, Unit } from "./contracts.ts"

export const course = { id: "transformers", version: 1, title: "From gradients to transformer research" }

// One scalar only. Never grade free prose by extracting the first number it contains.
const scalar = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
export function matches(item:Item, input:string):boolean {
  if (typeof input !== "string" || input.length > 128) return false
  const text = input.trim().replaceAll("−","-")
  if (!text) return false
  if (item.aliases?.includes(text)) return true
  if (!scalar.test(item.answer)) return text.replace(/[.!]$/, "").toLowerCase() === item.answer.toLowerCase()
  const percent = text.endsWith("%")
  const parts = (percent ? text.slice(0,-1) : text).split("/").map(s=>s.trim())
  if (parts.length>2 || parts.some(s=>!scalar.test(s) || !Number.isFinite(Number(s)))) return false
  const n = Number(parts[0])/Number(parts[1] ?? 1)/(percent ? 100 : 1)
  return Number.isFinite(n) && Math.abs(n-Number(item.answer)) <= (item.tolerance ?? 1e-6)
}

// Each authored question has its own family. Future numerical variants must reuse that family.
function bank(unit:string) {
  return (family:string, dimension:"derive"|"transfer", representation:Item["representation"],
    question:string, answer:number, hint:string, explanation:string, edge=false):Item => ({
    id: unit+"-"+family+"-v1", family: unit+"-"+family, question, answer:String(answer),
    representation, dimension, hint, explanation, edge, tolerance:1e-6,
  })
}
const loss = bank("loss"), ad = bank("autodiff"), nn = bank("mlp"), lm = bank("bigram")
const att = bank("attention"), dec = bank("decoder"), exp = bank("research"), prob = bank("probability")

export const units:Unit[] = [
  {
    id:"loss", title:"Loss and optimization", prerequisites:[], required:["derive","transfer"],
    objective:"Derive a mean squared error gradient and predict when a constant step converges.",
    explanation:"For prediction wx and residual r = wx − y, changing w changes r at rate x. The derivative of r² is 2rx. Average these signed terms across examples. For a quadratic with curvature H > 0, each update multiplies distance to the optimum by 1 − ηH. Convergence requires its magnitude to stay below one.",
    diagnostic:[
      loss("mse-slope","derive","math","For predictions wx, inputs [1, 2], targets [2, 4] and w = 0, what is the derivative of mean squared error with respect to w, without a factor of ½?",-10,"Differentiate each squared error before averaging.","The terms 2(wx − y)x are −4 and −16. Their mean is −10."),
      loss("residuals","derive","verbal","A sensor predicts zero for targets 2 and 4. What is its mean squared error?",10,"Square each error separately.","The squared errors are 4 and 16, averaging to 10."),
      loss("step","transfer","code","Starting at w = 0, what does w -= 0.1 * g produce when g = −10?",1,"Track both minus signs.","Subtracting −1 moves the parameter to 1."),
    ],
    practice:[
      loss("post-step","derive","math","After one update the weight is 1. With inputs [1, 2] and targets [2, 4], what is the mean squared error for predictions wx?",2.5,"First write the two predictions.","The residuals are −1 and −2. The mean of their squares is 2.5."),
      loss("curvature","derive","math","For predictions wx on inputs 1 and 2, what is the second derivative of mean squared error with respect to w?",5,"Differentiate each gradient contribution again.","The average of 2x² is (2 + 8)/2 = 5. Targets drop out."),
      loss("scaling","transfer","empirical","A one-weight quadratic fit has curvature 5. All inputs are multiplied by 10 with targets fixed. What is the exclusive upper bound on a positive constant learning rate for convergence from a nonoptimal start?",.004,"How many times does an input enter the second derivative?","Curvature becomes 500. The error multiplier must lie strictly between −1 and 1, so 0 < η < 2/500. The optimum also rescales.",true),
      loss("vote","transfer","verbal","Three examples have gradients −8, −18 and +32. What is the derivative of their equally weighted mean loss?",2,"Compare the magnitude of the positive term with both negative terms together.","The sum is +6, so the mean is +2. Subtracting a positive step decreases the weight even though two terms are negative."),
    ],
    exam:[
      loss("weighted","derive","math","A calibration screw sets w. The cost is [3(2w − 3)² + (w − 4)²]/4. At w = 1, what is the instantaneous rate of cost change per turn?",-4.5,"Track the inner rate of each term.","The numerator changes at 12(2w − 3) + 2(w − 4), which is −18 at 1. Divide by 4."),
      loss("penalty","derive","math","A controller minimizes (w + 2)² + 3w². What is the slope at w = 2?",20,"Account for the cost of large settings.","The data term contributes 8 and the penalty contributes 12."),
      loss("central","derive","empirical","A gauge reads 3.025 at setting 0.9 and 2.025 at 1.1. What slope does the secant across those settings imply?",-5,"Measure the full horizontal span.","The change is −1 over a span of 0.2, giving −5."),
      loss("overshoot","transfer","visual","A bowl has curvature 6. Start one unit to the right of its minimum and descend with step size 0.25. What signed displacement remains after one step?",-.5,"Treat the minimum as the origin.","At displacement 1 the slope is 6. Moving left by 1.5 leaves −0.5."),
      loss("endpoint","transfer","math","For cost 2z², start at z = 3 and subtract 0.5 times the derivative twice. What is z now?",3,"Evaluate the second move using the new sign.","Each step negates z. The magnitude stays constant at this boundary.",true),
      loss("units","transfer","verbal","A through-origin line y = 2x fits a nonzero input perfectly. You record each input as 10x without changing y. What coefficient now fits perfectly?",.2,"Preserve the original product.","The coefficient must satisfy 10w = 2. Its new value is 0.2."),
    ],
    final:[
      loss("noise","derive","empirical","A batch sampler chooses one of two gradients, −2 and 4, with equal probability. What is the expected squared gradient?",10,"Square before taking the expectation.","The possible squared values are 4 and 16. Their mean is 10, whereas squaring the mean gives 1."),
      loss("shrinkage","transfer","math","An instrument uses the same setting w for targets 1 and 5. It pays their mean squared error plus 0.5w². What is the total slope at the origin?",-6,"Separate the data and regularization contributions.","The mean data slope is (−2 − 10)/2. The penalty has zero slope at the origin."),
    ],
    teachBack:[
      {question:"How can a batch have zero gradient even though every prediction is wrong?",rubric:"Derive signed contributions for two opposing errors and show their sum vanishes while squared loss stays positive. Reject claims that stationarity alone proves a global minimum."},
      {question:"How would you explain an update that keeps crossing a quadratic minimum without ever getting closer?",rubric:"Give a positive-curvature example, derive a signed distance multiplier of −1 and contrast it with a contracting step. Reject an explanation based only on the direction of motion."},
    ],
    transfer:loss("trajectory","transfer","code","A loop starts with w = 0 and executes w -= 0.1 * (5*w − 10) three times. What weight does it return?",1.75,"Track the distance to the fixed point.","The distance to 2 halves each time, giving 1, 1.5 and 1.75."),
    project:"Implement scalar regression with mean squared error. Compare the analytic gradient to central differences at three weights, then log SGD trajectories at stable and unstable step sizes.",
    discovery:"A sensor starts reporting numbers ten times larger. Targets stay fixed. Which constant update sizes will still let a one-parameter fit settle?",
    reference:"Compare trajectories at two step sizes on either side of the observed stability boundary. Measure how the slope of the gradient changes when the sensor units change. Compare the fitted predictions in the original units and record overflow as divergence.",
    rubric:"Check the averaging convention, signed magnitudes, finite-difference tolerance and strict stability boundary. Control the targets and starting weight.",
  },
  {
    id:"autodiff", title:"Chain rule and autodiff", prerequisites:["loss"], required:["derive","transfer"],
    objective:"Accumulate every path from a reused input to one scalar loss.",
    explanation:"A local derivative converts a small change on one edge into a change downstream. Multiply along a path and sum contributions across paths. In reverse mode, start the output sensitivity at one and visit each node after its consumers. A repeated operand contributes once per edge.",
    diagnostic:[
      ad("square","derive","math","What is the slope of x² at x = 3?",6,"Imagine changing both factors slightly.","Each factor contributes 3, giving 6."),
      ad("nested","derive","math","What is the derivative of (2x + 1)² at x = 1?",12,"Identify the inner slope.","At x = 1 the outer slope is 6 and the inner slope is 2."),
      ad("bypass","transfer","code","If y = x*x + x, what is dy/dx at x = 2?",5,"Trace the direct route too.","The square contributes 4 and the direct route contributes 1."),
    ],
    practice:[
      ad("cube","derive","code","A graph sets a = x*x and b = a*x. What is db/dx at x = 2?",12,"Count the uses of x including the last multiplication.","The path through a contributes 8. The final direct edge contributes 4."),
      ad("cancel","derive","visual","A node u = x² feeds both sides of z = u − u. At x = 3, what gradient reaches x?",0,"Keep the sign on each incoming signal.","The sensitivities +1 and −1 cancel at u, leaving zero at x.",true),
      ad("fanout","transfer","visual","A sensor reading x is squared once. Two consumers multiply that result by 3 and 2 and add their outputs. At x = 2, what sensitivity reaches the sensor?",20,"Combine both consumer contributions before crossing the square.","The square receives 3 + 2 = 5. Its local derivative is 4."),
      ad("sweeps","transfer","verbal","For 128 independent inputs and one scalar output, how many single-direction forward sweeps recover every gradient component without sparsity?",128,"Count independent input directions.","Each forward sweep supplies one directional derivative. A single reverse sweep after evaluation can recover all 128 components."),
    ],
    exam:[
      ad("quartic","derive","math","At x = −2, what is the derivative of (x² + 1)²?",-40,"Work from the outer square inward.","The product of slopes is 2(4 + 1) times −4, giving −40."),
      ad("product","derive","math","What is the local slope of x(1 − x) at x = 0.75?",-.5,"Allow both factors to move.","The two terms are 0.25 and −0.75, giving −0.5."),
      ad("unequal","derive","math","For f(x) = x² + x³, what is f′(−1)?",1,"Check the sign of each power separately.","At −1 the derivative is −2 + 3 = 1."),
      ad("replay","transfer","code","Run a = x+x, b = a*a, c = b+3*x. At x = 1, what is dc/dx?",11,"Preserve both edges of each repeated operand.","The b branch contributes 2a × 2 = 8 and the last branch contributes 3."),
      ad("zero","transfer","empirical","A device reports the product of two readings, both equal to x − 2. What is the local output slope at x = 2?",0,"Evaluate the unchanged factor in each product-rule term.","Each term contains a zero factor. Both inputs can change while the first-order response vanishes.",true),
      ad("gating","transfer","verbal","A valve passes flow x at pressure x² + 1. Power equals flow times pressure. At flow 3, what is the rate of change of power with flow?",28,"Both flow and pressure vary.","Pressure contributes 3 × 6 and the direct flow change contributes 10."),
    ],
    final:[
      ad("reciprocal","derive","math","For a normalized response r = 1/(1 + x²), what is dr/dx at x = 1?",-.5,"Differentiate the reciprocal as an outer operation.","The derivative is −2x/(1 + x²)², giving −2/4."),
      ad("exponential","transfer","code","A gate computes y = exp(3*x + 1). At x = −1/3, what sensitivity reaches x from an output sensitivity of one?",3,"Track the scale inside the exponential.","The exponential is 1 at this point. Multiplication by the inner slope gives 3."),
    ],
    teachBack:[
      {question:"Why can visiting a shared node once still give a wrong derivative if you visit it too early?",rubric:"Show a fan-out graph, sum gradients from all children before propagation and identify the lost term in an early visit. Reject a traversal order without a dependency argument."},
      {question:"How would you detect a gradient engine that silently drops one of two identical operand edges?",rubric:"Use an operation with one input repeated, predict the faulty output derivative and test away from accidental zeros. Reject tests relying only on forward values."},
    ],
    transfer:ad("multihead","transfer","code","Two heads output 3x − 1 and x + 2. What is the slope of the sum of their squares at x = 1?",18,"Backpropagate each head separately.","The contributions are 2 × 2 × 3 and 2 × 3 × 1."),
    project:"Implement scalar addition and multiplication on a reverse-mode graph. Check a repeated operand, a shared subgraph and a cancellation against numerical derivatives.",
    discovery:"A formula with hundreds of inputs gives one reading. How could you estimate all input sensitivities without redoing the entire calculation for each input?",
    reference:"Forward propagation follows one chosen input direction. Reverse accumulation stores intermediate values and passes one output sensitivity backward. Count edge traversals and peak storage while varying both input and output counts.",
    rubric:"Preserve repeated edges, accumulate before propagation, reset between passes and quantify the time versus memory trade-off.",
  },
  {
    id:"mlp", title:"Neural networks", prerequisites:["autodiff"], required:["derive","transfer"],
    objective:"Trace an MLP update and distinguish a silent hidden layer from an unstable step.",
    explanation:"Each dense layer forms weighted sums plus biases. ReLU keeps positive inputs and returns zero otherwise. Its derivative blocks the gradient at strictly negative inputs. Measure preactivations and update magnitudes separately to locate a training failure.",
    diagnostic:[
      nn("relu","derive","math","What is ReLU(−3)?",0,"Locate −3 relative to the bend.","ReLU takes the larger of its input and zero."),
      nn("dense","derive","visual","Two inputs connect to three neurons, each with a bias. How many trainable scalars are there?",9,"Count edges and bias terms.","Six edges plus three biases give nine."),
      nn("dead","transfer","math","What is the local derivative of ReLU at −2?",0,"Imagine a very small input change.","The unit is flat throughout a neighborhood of −2."),
    ],
    practice:[
      nn("forward","derive","code","With h = ReLU(2*x − 4) and y = −3*h + 1, what is y for x = 3?",-5,"Evaluate the hidden unit first.","The hidden value is 2 and the readout is −6 + 1."),
      nn("hidden","derive","math","For loss (ReLU(2w) − 1)², what is its slope at w = 2?",12,"Check which branch is active.","The residual is 3 and its derivative is 2. The slope is 2 × 3 × 2."),
      nn("budget","transfer","visual","A fully connected 4 → 3 → 1 network includes a bias on every non-input neuron. How many trainable scalars must fit in memory?",19,"Budget for each layer separately.","The hidden layer uses 15 scalars and the output uses 4."),
      nn("oscillate","transfer","empirical","On a scalar quadratic of curvature 3 with step size 1, by what factor does absolute distance from the minimum change per update?",2,"Track one update from displacement one.","The signed multiplier is −2, so the distance doubles.",true),
    ],
    exam:[
      nn("offset","derive","math","What is the derivative of [3 ReLU(2 + b) − 1]² with respect to b at zero?",30,"Account for the readout gain.","The residual is 5 and its slope is 3, so the derivative is 30."),
      nn("shape","derive","code","A network stores W with shape 2×3, b of length 3, V with shape 3×2 and c of length 2. How many independent trainable entries does this make?",17,"Use the product of each matrix’s dimensions.","There are 6 + 3 + 6 + 2 entries."),
      nn("branches","derive","math","At x = 0 what is the slope of ReLU(2x − 3) − ReLU(1 − x)?",1,"Which branch is positive at zero?","Only the second branch is active. Its slope −1 is negated."),
      nn("activity","transfer","empirical","A batch gives hidden preactivations [−4, −1, 0, 2]. What fraction yield strictly positive outputs after ReLU?",.25,"Count outputs above zero.","Only the last of four inputs passes the threshold."),
      nn("variance","transfer","verbal","A hidden signal with variance 4 passes through a readout that triples it and adds a constant. What is the new variance?",36,"Measure how deviations from the mean change.","Tripling deviations multiplies squared deviations by nine."),
      nn("silent","transfer","code","What gradient reaches w through loss = ReLU(w * (−2) + 1)² at w = 1?",0,"Compute the input to the gate first.","A preactivation of −1 blocks sensitivity despite the nonzero input.",true),
    ],
    final:[
      nn("saturation","derive","math","A hidden unit produces y = 2 tanh(3x). Given tanh′(z) = 1 − tanh²(z), what is its slope at zero?",6,"Account for both gain factors.","At zero the nonlinear derivative is one. The remaining gains multiply to six."),
      nn("symmetry","transfer","verbal","A sensor sums ReLU(x) and ReLU(−x) before averaging over inputs −2 and 2. What is its mean output?",2,"Identify which unit passes each input.","The sum computes absolute value. Both inputs produce 2."),
    ],
    teachBack:[
      {question:"How can a hidden unit with nonzero weights have zero gradient on every example in a batch?",rubric:"Trace the chain rule through a strictly inactive ReLU and show which parameter gradients vanish. Reject an argument that all zero gradients imply zero training error."},
      {question:"How could two hidden units stay identical through every training step even on varied inputs?",rubric:"Construct identical incoming and outgoing parameters with deterministic symmetric updates. Explain how a perturbation would break the symmetry. Reject merely observing similar activations."},
    ],
    transfer:nn("pooling","transfer","empirical","Two samples give preactivations −2 and 2. If the gate clips negatives to zero before averaging, what is the pooled output?",1,"Order the operations carefully.","Clipping first produces 0 and 2. Averaging first would lose the signal."),
    project:"Train a tiny multilayer perceptron. Save a failed run, inspect activation and gradient statistics, change one suspected cause and rerun with the same seed.",
    discovery:"A small predictor stops improving. What observations could separate a problem present before training from one caused by the first few updates?",
    reference:"Log the fraction of active units before the first step, then update norms and loss. Cross initializations with step sizes on matched seeds. Near-zero activity at step zero and explosive changes after a step support different diagnoses.",
    rubric:"Separate forward activity from gradient flow, keep data fixed, and propose a discriminating rerun before interpreting the curves.",
  },
  {
    id:"bigram", title:"Language modeling", prerequisites:["loss"], required:["derive","transfer"],
    objective:"Estimate next-token probabilities and evaluate held-out log loss without leaking test counts.",
    explanation:"A bigram model groups predictions by the previous token. Divide each transition count by the total for that context. Adding α to each of V cells adds αV to the denominator. Log loss in bits is −log₂ p for the observed token. Average over predictions before exponentiating base two to obtain perplexity.",
    diagnostic:[
      lm("counts","derive","verbal","Of four transitions out of A, three end in B. Without smoothing, what probability is assigned to B given A?",.75,"Count transitions leaving A.","The relevant context occurs four times, with three successes."),
      lm("bits","derive","math","How many bits of surprise does probability 0.25 carry?",2,"Express the probability as a power of two.","One quarter is 2 to the power −2."),
      lm("pairs","transfer","code","How many adjacent character pairs can be counted in ababa without boundary symbols?",4,"Include overlapping windows.","Five characters give four transitions."),
    ],
    practice:[
      lm("laplace","derive","math","With vocabulary size 4, a context occurs three times and leads twice to Z. What is the add-one estimate for Z as a decimal to six places?",3/7,"Add a count to every outcome.","The estimate is (2 + 1)/(3 + 4) = 3/7."),
      lm("cross-entropy","derive","empirical","A model assigns 0.5 and 0.125 to the two observed next tokens. What is mean log loss in bits?",2,"Convert each probability before averaging.","The two surprises are 1 and 3 bits, averaging to 2."),
      lm("effective","transfer","verbal","A code uses two bits per token on average. What is its corresponding perplexity?",4,"Undo the base-two logarithm.","Two bits distinguish four equally likely options."),
      lm("collision","transfer","verbal","Two equally frequent histories end with the same token but have opposite deterministic binary continuations. What maximum accuracy can a predictor achieve using only the final token?",.5,"Consider which histories the predictor can distinguish.","Both histories look identical at prediction time. Either fixed choice succeeds half the time.",true),
    ],
    exam:[
      lm("prior","derive","math","A row contains counts [4, 2, 0]. With two pseudo-observations per cell, what probability goes to the first cell?",.5,"Normalize the adjusted row.","The row becomes [6, 4, 2]. The first share is 6/12."),
      lm("sequence","derive","math","Sequential conditional probabilities for a message are ½, ¼ and ½. What is the total information content in bits?",4,"Account for the entire message.","The message probability is 1/16, which costs four bits."),
      lm("boundaries","derive","code","Two separate documents contain eight and five tokens. How many within-document next-token examples exist without added markers?",11,"Do not join the two documents.","Each document loses its last token as a context, yielding 7 + 4 examples."),
      lm("path","transfer","verbal","A bird leaves a nest for a tree with probability 0.75. From that tree it reaches a pond with probability 0.5. What is the probability of this exact two-step route?",.375,"The second chance applies only after reaching the tree.","The joint chance along the route is 0.75 × 0.5."),
      lm("geometric","transfer","empirical","A held-out pair of events receives probabilities 0.5 and 0.125. What is the perplexity over these two events?",4,"Perplexity uses a geometric mean probability.","The geometric mean is 0.25. Its reciprocal is 4."),
      lm("unseen","transfer","code","A fresh context has no observed transitions. Under uniform add-one smoothing across five possible symbols, what probability goes to the last symbol?",.2,"Inspect the entire row after smoothing.","Every symbol starts with one count. The result is uniform.",true),
    ],
    final:[
      lm("compression","derive","math","An encoder assigns successive observed symbols probabilities ½, ½, ¼ and ⅛. What is the ideal average code length in bits per symbol?",1.75,"Find the information in the whole message first.","The message needs 1 + 1 + 2 + 3 = 7 bits for four symbols."),
      lm("saving","transfer","empirical","A model update moves perplexity from 8 to 2. How many bits per token does it save?",2,"Compare the logarithms of the two perplexities.","The average costs are 3 and 1 bits. The saving is two bits."),
    ],
    teachBack:[
      {question:"Why can the loss on a long held-out sequence become infinite from a single transition?",rubric:"Show a zero assigned probability, derive the log-loss limit and explain the cost of smoothing all outcomes. Reject silently dropping the offending transition."},
      {question:"How could two tokenizers reverse a model ranking measured in bits per token?",rubric:"Construct different token lengths for the same raw test text and compare totals per byte or character. Reject comparing per-token averages without a common unit."},
    ],
    transfer:lm("mixture","transfer","verbal","A radio selects source A with probability 0.6 and source B otherwise. Their chances of emitting a beep are 0.5 and 0.25 respectively. What is the chance of a beep?",.4,"Partition outcomes by source.","The source contributions are 0.3 and 0.1."),
    project:"Tokenize a short corpus, split before counting, train a smoothed bigram model and compare with a unigram baseline. Submit loss in nats per token and divide by ln(2) to report bits.",
    discovery:"Two messages share an ending but require different next symbols. How could you test which earlier details a predictor needs to keep?",
    reference:"Construct balanced pairs whose suffixes agree but whose first symbol determines the continuation. Compare predictors with several context lengths on held-out pairs and count indistinguishable histories.",
    rubric:"Specify tokenization, isolate held-out counts, normalize each context, state log units and exhibit a pair the fixed context cannot distinguish.",
  },
  {
    id:"attention", title:"Attention", prerequisites:["mlp","bigram"], required:["derive","transfer"],
    objective:"Compute a masked read and test whether changing a future token changes an earlier output.",
    explanation:"A query scores each visible key by a dot product divided by the square root of key width. Exponentiate the visible scores after subtracting their maximum, normalize across keys, then average the values with those weights. In a causal model a token may read itself and earlier positions only.",
    diagnostic:[
      att("tie","derive","verbal","Two equally scored entries hold 2 and 6. What is their normalized weighted average?",4,"Equal scores imply equal shares.","The weights are ½ each, so the output is 4."),
      att("dot","derive","math","What is the dot product of [2, 1] and [3, −1]?",5,"Pair coordinates in order.","The products 6 and −1 sum to 5."),
      att("first","transfer","visual","At the first position of a causal sequence with values [7, 3, 2], what value does a single normalized head return before projection?",7,"Which positions are visible?","The only permitted value receives all the weight."),
    ],
    practice:[
      att("logits","derive","math","Softmax scores before normalization are ln(3) and 0. For values 4 and 0, what is the output?",3,"Exponentiate each score.","The ratio is 3 to 1. Three quarters of 4 is 3."),
      att("scale","derive","math","A raw query-key dot product is 8 with key width 16. What is the scaled dot-product score?",2,"Recall how independent coordinate variances add.","The scale divisor is √16 = 4."),
      att("uniform","transfer","code","A query is all zeros. Three visible values are 2, 4 and 9. With no biases, what is the normalized read?",5,"Compare the three dot products.","All scores tie. The average is 15/3."),
      att("triangle","transfer","visual","With four positions and a causal mask including the diagonal, how many query-key pairs remain?",10,"Count permitted keys row by row.","The row lengths are 1, 2, 3 and 4."),
    ],
    exam:[
      att("overflow","derive","code","Two visible scores are 1000 and 1000. What should a stable softmax read return from values 3 and 11?",7,"A common offset leaves the weights unchanged.","Subtract 1000 before exponentiation. Equal shares give 7.",true),
      att("sparse","derive","math","Scores [0, ln(2), 0] weight values [0, 2, 8] through softmax. What scalar comes out?",3,"Normalize across the entire row.","The weights are [¼, ½, ¼]. The output is 1 + 2."),
      att("signed","derive","math","What scaled dot-product score connects query [3, 5, 0, 0] to key [−1, 3, 2, 7]?",6,"Use the full vector width.","The dot product is 12. Width four gives divisor two."),
      att("future","transfer","empirical","A causal reader sees values [5, 9, 100] with identical scores. What does the second position return after the final value is changed to −100?",7,"Which values can affect this position?","Only 5 and 9 participate in the average."),
      att("blocked","transfer","visual","A routing table has six senders and six receivers indexed in time. How many cells must be blocked if receivers cannot read later senders?",15,"Count entries strictly above the diagonal.","Blocked counts run from 5 down to 0, summing to 15."),
      att("dilution","transfer","verbal","A reading of 10 has relative weight one. A new reading of zero has four times its weight. What is the normalized combined reading?",2,"The total weight changes when a reading arrives.","The first reading gets one fifth of the total weight."),
    ],
    final:[
      att("odds","derive","math","Three keys have scores ln(5), 0 and 100. What is the ratio of the first softmax weight to the second?",5,"Compare weights without computing the full normalizer.","Their shared denominator cancels. The ratio is exp(ln(5) − 0) = 5."),
      att("masking","transfer","code","A row holds logits [0, ln(3), 50] and values [8, −4, 6]. The last key is forbidden. What normalized output should the row return?",-1,"Apply the visibility rule before normalization.","The permitted contributions are 8/4 and −12/4. The last key has zero weight."),
    ],
    teachBack:[
      {question:"Why is a row with no permitted keys a special case for a normalized read?",rubric:"Explain the zero denominator or undefined subtraction, specify a deliberate fallback and test it. Reject a fallback that silently assigns probability to forbidden keys."},
      {question:"How could a masked reader leak information even if its final weights on future tokens are zero?",rubric:"Construct normalization before masking or a future-dependent value transformation. Explain a prefix perturbation test that detects the leak. Reject checking only the printed mask."},
    ],
    transfer:att("expert","transfer","empirical","Two experts predict probabilities 0.3 and 0.9. A router gives the first twice the weight of the second. What is the resulting probability?",.5,"Convert a ratio into shares.","The weighted sum is (2 × 0.3 + 0.9)/3."),
    project:"Write a vectorized masked read and a slow loop. Compare outputs at several lengths, then perturb only future entries and verify prefix invariance.",
    discovery:"A sequence processor must retrieve an earlier value by what it describes, even when its location changes. How could each position select useful information while barred from reading ahead?",
    reference:"One historical design forms a query at the reader, compares it with keys at visible positions and mixes their values. A discrete dictionary or another routing rule can also work. Test distractors, duplicate descriptions and future perturbations.",
    rubric:"State the matching rule, normalize over allowed entries, explain duplicate handling and test both routing accuracy and absence of future information.",
  },
  {
    id:"decoder", title:"Transformer", prerequisites:["attention"], required:["derive","transfer"],
    objective:"Assemble a causal decoder and isolate the effect of position on an order-sensitive task.",
    explanation:"A decoder block adds a masked communication update to a residual stream, then adds a position-wise network update. Normalization stabilizes the scale. Shift targets by one token. A causal mask constrains visible content, while explicit position features let the model distinguish locations directly.",
    diagnostic:[
      dec("residual","derive","math","A residual stream contains 3 and its branch returns −5. What is the sum after the skip connection?",-2,"Preserve the original input.","The branch adds −5 to the original 3."),
      dec("head","derive","visual","A 16-channel vector splits evenly across four heads. How wide is one head?",4,"Partition the feature axis.","Each head gets 16/4 channels."),
      dec("targets","transfer","code","An unpadded seven-token sequence has no extra boundary tokens. How many predictions have a next-token target?",6,"Check the last position.","The first six positions have successors."),
    ],
    practice:[
      dec("projections","derive","math","Four bias-free projections for queries, keys, values and output each map width 8 to 8. How many weights are there?",256,"Count a full square matrix for each projection.","Each has 64 weights. Four contain 256."),
      dec("compose","derive","code","Starting at x = 3, execute x += 2*x and then x += −1. What is the final value?",8,"Update the residual stream in order.","The first sum gives 9 and the second gives 8."),
      dec("cache","transfer","visual","A layer stores a key and a value of width 8 per token. How many scalars are cached after five tokens?",80,"Count both arrays.","Two arrays of shape 5 × 8 contain 80 scalars."),
      dec("order","transfer","verbal","A classifier sees only the sum of token vectors. A balanced dataset assigns opposite labels to AB and BA. What maximum accuracy can this classifier attain?",.5,"Compare both representations.","The sums coincide. Any single decision matches half the labels.",true),
    ],
    exam:[
      dec("expansion","derive","math","A bias-free feedforward path maps 12 channels to 48 and back to 12. How many weights does it use?",1152,"Count both rectangular maps.","Two products of 12 × 48 give 1152."),
      dec("sequential","derive","code","For x = 2, the first residual branch adds 3 and the second adds twice its own input. What is the resulting x?",15,"Identify what enters the second branch.","The first result is 5. The second adds 10."),
      dec("tying","derive","math","A model shares its 10×4 embedding with the output classifier. Its only other weights form one 4×4 matrix. How many distinct trainable scalars exist?",56,"Count parameter storage once per unique matrix.","The shared table contributes 40 and the extra map 16.",true),
      dec("batch","transfer","visual","Three independent streams each retain seven tokens in one layer. Each token needs 16 key and 16 value entries. How many entries are stored in all?",672,"Separate streams from time steps.","Three streams times seven positions times 32 entries gives 672."),
      dec("ablation","transfer","empirical","A baseline gives the observed token probability ⅛. A decoder gives ½. By how many bits does the decoder reduce log loss on this token?",2,"Compute the savings in surprise.","The loss drops from three bits to one."),
      dec("permutations","transfer","verbal","A bag of three distinct symbols has a fixed sum of embeddings. How many different orderings collapse to that same sum?",6,"Choose the first symbol and then the second.","There are 3 × 2 × 1 possible orders."),
    ],
    final:[
      dec("reach","derive","visual","Each of three causal layers can read its own position and the previous three. Away from the left edge, how many distinct input positions can affect a final output?",10,"Trace the earliest reachable index backward.","Each layer extends the span by three positions. Include the output position itself for 1 + 9."),
      dec("normalization","transfer","code","Three blocks each have two independent learned gain vectors of width 12. A final normalization adds one gain and one bias vector, each of width 12. How many trainable normalization scalars are there?",96,"Separate per-block parameters from the final layer.","Six block vectors and two final vectors give 8 × 12 = 96."),
    ],
    teachBack:[
      {question:"Why might removing position embeddings have different effects at the first and third causal layers?",rubric:"Contrast an identical multiset of visible inputs at one query with context-sensitive states from prior layers. Reject a blanket claim that all causal stacks lose all order information."},
      {question:"How would you expose a decoder that appears to predict perfectly because of a one-token target error?",rubric:"Show the input-target alignment explicitly and propose a copyable random sequence as a negative control. Reject low training loss alone as evidence of correct shifting."},
    ],
    transfer:dec("bytes","transfer","code","At width 128 and length 64, how many bytes does one layer use for a single stream of keys and values at two bytes per scalar?",32768,"Convert stored entries to bytes last.","Two tables each contain 64 × 128 two-byte scalars."),
    project:"Build a tiny decoder block, overfit a single batch, check shifted labels and compare held-out loss with the bigram baseline using the same tokenizer.",
    discovery:"A predictor must distinguish two sequences containing the same symbols in different orders. Which information about location must it retain to succeed?",
    reference:"Compare matched runs with and without explicit position signals on swapped-prefix pairs sharing the same final query. A single read of an unordered prefix may collide. Deeper causal layers can convey order through different prefix contexts, so measure both.",
    rubric:"Keep depth, examples and training budget matched. Check for future leakage and distinguish training memorization from generalization to new orders.",
  },
  {
    id:"research", title:"Research", prerequisites:["decoder"], required:["derive","transfer"],
    objective:"Reproduce a baseline, isolate an intervention and quantify the limits of the evidence.",
    explanation:"Write down the expected change and a result that would weaken the claim before running. Pair runs on seed and data to isolate the changed factor. Report effects in named units, the distribution across runs and the evaluation population. Reserve a fresh evaluation after choosing a variant.",
    diagnostic:[
      exp("absolute","derive","empirical","A success rate rises from 0.70 to 0.80. What is the absolute gain as a fraction?",.1,"Keep both rates on their original scale.","The difference 0.80 − 0.70 is 0.10."),
      exp("mean","derive","math","Three seed effects are +2, −1 and +5. What is the mean effect?",2,"Retain the negative sign.","The total is 6 across three seeds."),
      exp("replication","transfer","verbal","Three conditions each need runs on the same four seeds. How many runs are required?",12,"Count the seed-condition pairs.","Each seed needs three runs."),
    ],
    practice:[
      exp("paired","derive","empirical","Baseline losses are [8, 7, 5]. Matched intervention losses are [6, 8, 2]. What is the mean reduction to six decimal places?",4/3,"Subtract within each pair.","The reductions are 2, −1 and 3. Their mean is 4/3."),
      exp("relative","derive","math","Error falls from 10 to 8. What fraction of the original error was removed?",.2,"Identify the reference quantity.","The reduction is 2 divided by the original 10."),
      exp("cost","transfer","verbal","A pilot uses nine GPU-minutes per run. How many GPU-minutes would three identical replications require?",27,"Keep resource use separate from elapsed time.","Three runs consume 27 GPU-minutes even if run concurrently."),
      exp("population","transfer","empirical","A deployment mix is 60% easy and 40% hard. Success rates are 0.9 and 0.5 respectively. What is the expected success rate?",.74,"Weight the two strata by their deployment shares.","The weighted contributions are 0.54 and 0.20."),
    ],
    exam:[
      exp("median","derive","empirical","The observed gains are 8, 4, 2 and 6. What is their sample median?",5,"Sort before locating the center.","The middle pair is 4 and 6. Their midpoint is 5."),
      exp("trend","derive","math","A treated group rises from 6 to 9 while a matched control rises from 5 to 7. What is the treated change less the control change?",1,"Account for the common trend.","Subtract the control gain of 2 from the treated gain of 3."),
      exp("precision","derive","math","For independent runs of equal variance, what fraction of the original standard error of the mean remains after multiplying the sample size by 16?",.25,"Express standard error as a function of sample size.","Standard error scales with the inverse square root, giving 1/4."),
      exp("micro","transfer","empirical","One benchmark has 90 successes in 100 cases and another has 5 in 10. What is pooled per-case accuracy to six decimals?",95/110,"Decide whether cases or datasets have equal weight.","Pool 95 successes across 110 cases, about 0.863636.",true),
      exp("factorial","transfer","verbal","Four architectures are each crossed with two data orders and three seeds. How many runs complete this design?",24,"Every combination needs a run.","Four times two times three gives 24."),
      exp("interaction","transfer","empirical","A change raises accuracy from 0.6 to 0.8 on long inputs and 0.6 to 0.7 on short inputs. What is the extra gain on long inputs as a fraction?",.1,"Compare the gains within each subgroup.","The difference of gains is 0.2 − 0.1."),
    ],
    final:[
      exp("randomization","derive","empirical","Of 16 equally likely reassignments under a null model, two effects exceed the observed value and one ties it. What is the exact upper-tail probability including ties?",.1875,"Count all outcomes at least as extreme.","The two larger effects and the tie contribute 3 of 16 outcomes."),
      exp("interval","transfer","math","An effect estimate averages 5 over 16 independent runs with sample standard deviation 4. What is the lower endpoint of a band extending two estimated standard errors either way?",3,"Use the variability of the mean.","The estimated standard error is 4/√16 = 1. Subtracting twice that gives 3."),
    ],
    teachBack:[
      {question:"How can a larger evaluation set leave the uncertainty of a measured effect almost unchanged?",rubric:"Identify correlated or repeated examples, explain the independent sampling unit and propose resampling by that unit. Reject scaling uncertainty by raw row count without independence."},
      {question:"How could a positive result on every measured run still fail to support the proposed mechanism?",rubric:"Name a concrete confound that predicts the same pattern, propose a discriminating control and state a result that would reverse the conclusion. Reject novelty or causality from repetition alone."},
    ],
    transfer:exp("outlier","transfer","verbal","A prototype saves one minute in each of three trials but costs seven extra minutes in a fourth. What is the signed mean saving in minutes?",-1,"Account for the size of the largest cost.","The total saving is −4 minutes across four trials.",true),
    project:"Reproduce a decoder comparison with a frozen split and seeds. Change one factor, publish the paired differences locally and defend a narrower claim if evidence is mixed.",
    discovery:"An improvement vanishes on longer examples. Which experiment could separate an effect of length from an effect of which examples ended up in that group?",
    reference:"Construct matched examples across lengths and content groups, then cross both factors with the intervention. Compare paired effects within cells. Check that the length manipulation preserves task difficulty before attributing the effect to length.",
    rubric:"State a falsifiable prediction, match the baseline, identify plausible confounds, disclose failed runs and specify a result that would change the conclusion.",
  },
  {
    id:"probability", title:"Conditional probability", prerequisites:[], required:["derive","transfer"],
    objective:"Choose the correct reference population and use conditional probabilities to revise a prediction.",
    explanation:"Conditioning keeps only outcomes consistent with the given event. For P(A | B), divide P(A and B) by P(B) when that denominator is positive. A tree multiplies probabilities down a path and adds disjoint paths. Reversing a condition usually changes the denominator.",
    diagnostic:[
      prob("subset","derive","verbal","Of eight red cards, three show stars. Given a uniformly drawn red card, what is the probability of a star?",.375,"Restrict the sample space first.","Three of the eight eligible cards show stars."),
      prob("joint","derive","math","If P(A and B) = 0.2 and P(B) = 0.5, what is P(A | B)?",.4,"Measure the overlap relative to B.","The overlap is 0.2/0.5 of B."),
      prob("independent","transfer","verbal","Two independent lamps fail with probabilities 0.2 and 0.3. What is the probability that both fail?",.06,"The first failure leaves the other chance unchanged.","Multiply 0.2 by 0.3 to get 0.06."),
    ],
    practice:[
      prob("precision","derive","empirical","An alarm produces twelve true alerts and four false ones. Given an alert, what is the chance of a real event?",.75,"Count all alerts.","Twelve of sixteen alerts point to real events."),
      prob("complement","derive","math","A bag has two blue balls and one red. Drawing twice without replacement, what is the probability of seeing red at least once to six decimals?",2/3,"Count the path with no red.","The chance of two blue draws is (2/3)(1/2) = 1/3. Its complement is 2/3."),
      prob("pool","transfer","empirical","Two desks flag 9 and 1 genuine defects respectively, plus 10 false alerts in total. Given a uniformly sampled alert, what is the probability of a defect?",.5,"Combine the desks before sampling.","There are 10 genuine defects among 20 alerts."),
      prob("restricted","transfer","visual","Two fair coins are tossed. Given at least one head, what is the probability of exactly one head to six decimals?",2/3,"List the ordered outcomes still possible.","HT and TH qualify out of HH, HT and TH.",true),
    ],
    exam:[
      prob("partition","derive","math","P(A) = 0.3, P(B | A) = 0.8 and P(B | outside A) = 0.2. What is P(B)?",.38,"Split B by whether A happened.","The disjoint probabilities are 0.24 and 0.14."),
      prob("inverse","derive","math","P(C) = 0.6, P(D | C) = 0.5 and P(D) = 0.4. What is P(C | D)?",.75,"Recover the intersection first.","The shared probability is 0.3. Relative to 0.4 it is 0.75."),
      prob("dependent","derive","verbal","Three of six tiles are marked. Two tiles are drawn uniformly without replacement. What is the chance both are marked?",.2,"Update both counts after the first marked draw.","The probability is (3/6)(2/5) = 0.2."),
      prob("selection","transfer","empirical","A library has 8 returned books and 18 new books on one cart, plus 40 elsewhere. Given a random book from that cart, what is the chance it is returned to six decimals?",8/26,"Which books can be selected?","Only the 26 on the cart are eligible. The share is 8/26.",true),
      prob("backup","transfer","verbal","A primary route succeeds 90% of the time. Only on failure does a backup run, succeeding in 80% of those cases. What fraction of all trips succeed via backup?",.08,"Identify the chance of reaching the backup.","The backup is reached on 0.1 of trips. Of those it handles 0.8."),
      prob("source","transfer","empirical","A farm supplies 20% of fruit, half of it ripe. Other farms supply the rest with one eighth ripe. Given ripe fruit, what is the probability it came from the first farm?",.5,"Compare contributions to the ripe pool.","Each source contributes 0.1 of all fruit as ripe, giving equal shares."),
    ],
    final:[
      prob("union","derive","math","If P(A) = 0.35, P(B) = 0.55 and P(A and B) = 0.2, what is the probability of at least one event?",.7,"Check how often the overlap was counted.","The sum counts the intersection twice, so subtract 0.2 once."),
      prob("filter","transfer","verbal","Of all messages, 10% are urgent and flagged while 30% are routine and flagged. These exhaust the flagged messages. What fraction of flagged messages are urgent?",.25,"Restrict the denominator to flagged messages.","The flagged population is 40% of all messages. Its urgent fraction is 10/40."),
    ],
    teachBack:[
      {question:"What breaks in the elementary conditional probability formula when the conditioning event has probability zero?",rubric:"Show that the numerator also vanishes, explain why division is undefined and distinguish this from an impossible outcome under a positive condition. Reject assigning zero automatically."},
      {question:"How can a detector identify nearly every rare event while most alerts are false alarms?",rubric:"Provide a coherent frequency table with a small base rate, calculate both conditional directions and explain their denominators. Reject a conclusion based solely on sensitivity."},
    ],
    transfer:prob("weather","transfer","verbal","It rains on 40% of days. A path is open on a quarter of wet days and three quarters of dry days. What is the chance it is open?",.55,"Separate wet and dry paths.","The contributions 0.1 and 0.45 sum to 0.55."),
    project:"Draw a two-stage frequency tree for a detector. Verify both conditional directions by counting cases in a synthetic population of 1,000.",
    discovery:"A detector is equally sensitive at two sites. Why might the share of real incidents among its alerts differ?",
    reference:"Vary incident prevalence while holding both sensitivity and false-positive rate fixed. Compare that mechanism with changes to the detector threshold using labeled alerts and missed events.",
    rubric:"Name the conditioning event, show its denominator, check the overlap and give a case where reversing the condition changes the answer.",
  },
]

const mixed = bank("integrative")
export const integrative:Item[] = [
  mixed("readout","derive","math","An equal-weight read mixes trainable x and fixed 5. Loss is the squared difference between the read and −3. Starting at x = 1, what is x after one gradient step of size 0.25?",-.5,"Include the derivative of the mixing operation.","The read is 3 and the residual is 6. The derivative is 2 × 6 × ½ = 6. Updating gives −0.5."),
  mixed("evaluation","transfer","empirical","Two heads predict the observed symbol with probabilities 0.125 and 0.625. A router mixes them with softmax logits 0 and ln(3). How many bits of surprise does this save relative to using only the first head?",2,"Mix probabilities before scoring.","The mixed probability is ¼ × 0.125 + ¾ × 0.625 = 0.5. Surprise falls from three bits to one."),
]

export const tracks = [
  { title:"Post-training · outline", goal:"Improve preference fit without losing a held-out capability.", prerequisites:"Decoder training and paired evaluations", project:"Fit a small reranker to synthetic preference pairs. Hold out entire prompt families.", assessment:"Compare win rates on unseen families and report a regression check." },
  { title:"Inference systems · outline", goal:"Explain when caching reduces latency.", prerequisites:"Masked reads and decoder states", project:"Compare full-prefix and cached decoding at increasing lengths on CPU.", assessment:"Match logits within tolerance and justify the measured memory slope." },
  { title:"Research methods · outline", goal:"Design a study that can distinguish mechanisms.", prerequisites:"Conditional probability and paired experiments", project:"Preregister a two-factor ablation with matched seeds and a stopping rule.", assessment:"Interpret an interaction and propose a disconfirming replication." },
  { title:"Wander agent evaluation · outline", goal:"Measure whether an agent respects changing travel constraints.", prerequisites:"Research design and held-out evaluation", project:"Write synthetic itineraries with a late disruption. Score valid replans against a deterministic constraint checker.", assessment:"Hold out cities and disruptions, inspect false passes and compare success under a fixed call budget." },
]
