import type { Reference } from "./reference.ts";

// One synthetic dataset carries the same residuals through differentiation,
// implementation and inference. Add a third point to motivate a nonlinear model.
export const mlNotes: Record<string, Reference> = {
  "Prediction errors": {
    definition: String.raw`A signed error compares a prediction $\hat y$ with its target $y$. With the convention $e=\hat y-y$, positive means too high and negative means too low.`,
    intuition:
      "Two mistakes in opposite directions can cancel in an average. Squaring each error before averaging keeps both mistakes visible.",
    sections: [
      {
        title: "Two predictions, two misses",
        text: String.raw`Take $\hat y=wx$ with $w=2$. The first prediction falls short by two units. The second overshoots by two.`,
        diagram:
          "input   target   prediction   error   squared\n    1        4            2      −2         4\n    2        2            4      +2         4",
      },
      {
        title: "From error to loss",
        text: String.raw`The mean signed error is zero, yet the mean squared error across $n$ examples is $$L(w)=\frac{1}{n}\sum_{i=1}^n (wx_i-y_i)^2,\qquad L(2)=\frac{4+4}{2}=4.$$Squaring makes a miss twice as large cost four times as much. The sign still matters when differentiating the loss.`,
      },
    ],
    recall: ["If the mean squared error is zero, what must be true of every prediction? Why?"],
  },
  "Batch gradients": {
    definition:
      "A batch gradient is the derivative of the average loss over a group of examples, evaluated at one shared set of parameter values.",
    intuition: String.raw`Changing $w$ by $0.1$ moves $wx$ by $0.1x$. An example with a larger input can exert more influence even when two errors have the same magnitude.`,
    sections: [
      {
        title: "Follow the effect of the weight",
        text: String.raw`For $e_i=wx_i-y_i$, the derivative of the square with respect to the error is $2e_i$. The derivative of the error with respect to the weight is $x_i$. The chain rule multiplies these effects.$$\frac{d}{dw}e_i^2=2e_i x_i,\qquad L'(w)=\frac{2}{n}\sum_{i=1}^n e_i x_i.$$`,
        diagram:
          "weight  →  prediction  →  error  →  squared error\n        × input        × 1       × (2 × error)",
      },
      {
        title: "Why a tie still moves the weight",
        text: String.raw`At $w=2$, the pairs $(1,4)$ and $(2,2)$ give errors $-2$ and $+2$. Their gradient contributions are $-4$ and $+8$. The average is $+2$, so a small decrease in $w$ lowers the loss.`,
      },
    ],
    recall: [
      "If an example has input zero and a huge error, how much does it move the weight in this model?",
    ],
  },
  "Learning rate": {
    definition: String.raw`The learning rate $\alpha$ scales the gradient descent step. For one weight, $$w_{\text{next}}=w-\alpha L'(w).$$`,
    intuition:
      "The slope tells you how fast loss changes nearby. The distance to the minimum also depends on how quickly that slope changes.",
    sections: [
      {
        title: "How far should a slope of two take us?",
        text: String.raw`For the pairs $(1,4)$ and $(2,2)$, $$L(w)=\tfrac12\big((w-4)^2+(2w-2)^2\big).$$The derivative is $L'(w)=5w-8$. At $w=2$, the slope is $2$. Setting the slope to zero puts the minimum at $1.6$. A rate of $0.1$ moves halfway there. A rate of $1$ jumps to zero and raises the loss from $4$ to $10$.`,
        diagram:
          "rate     start     next     distance to minimum\n0.1        2       1.8              0.2\n0.2        2       1.6              0.0\n1.0        2       0.0              1.6",
      },
      {
        title: "When the step overshoots",
        text: String.raw`Subtract the optimum from both sides of the update.$$w_{\text{next}}-1.6=(1-5\alpha)(w-1.6).$$The sign of the multiplier determines whether we cross the minimum. Its magnitude determines whether we get closer. Here $\alpha=0.3$ crosses the minimum and halves the distance.`,
      },
    ],
    recall: [String.raw`What happens over many steps at $\alpha=0.4$? What would the loss curve hide?`],
  },
  "Implementing an epoch": {
    definition:
      "An epoch is one pass through the training data. Full-batch gradient descent uses that entire pass to compute one update.",
    intuition:
      "Every example must evaluate the same candidate weight. Updating inside the loop lets later examples judge a different candidate.",
    sections: [
      {
        title: "Accumulate, average, update",
        text: String.raw`For a nonempty list of $(x,y)$ pairs, accumulate the derivative $2(wx-y)x$ of each squared error. Divide by the number of examples once.`,
        code: `def epoch(data, w, rate):
    total = 0.0
    for x, y in data:
        error = w * x - y
        total += 2 * error * x
    return w - rate * total / len(data)`,
      },
      {
        title: "Trace the return value",
        text: String.raw`At $w=2$ the contributions are $-4$ and $8$. Their mean is $2$, so the step returns $2-0.1(2)=1.8$. Python floats are immutable. Assign the returned value to carry the update into the next epoch.`,
        code: `data = [(1, 4), (2, 2)]
w = 2.0
w = epoch(data, w, 0.1)
assert abs(w - 1.8) < 1e-12`,
      },
    ],
    recall: [
      "Would reversing the list change the mathematical update? What if each example immediately changed the weight?",
    ],
  },
  "Training loop": {
    definition:
      "A training loop repeatedly updates a model and measures the result. Each epoch begins with the parameters returned by the preceding one.",
    intuition:
      "Running the same first step a hundred times leaves you one step from the start. Passing the result forward creates a sequence of improving predictions when the step size is appropriate.",
    sections: [
      {
        title: "Carry state across epochs",
        text: String.raw`For $\hat y=wx$ with mean squared error, the full-batch gradient is the average of $2(wx-y)x$. This loop records loss after each update.`,
        code: `data = [(1, 4), (2, 2)]
w, rate = 2.0, 0.1
for step in range(1, 4):
    grad = sum(2 * (w*x - y) * x for x, y in data)
    w -= rate * grad / len(data)
    loss = sum((w*x - y)**2 for x, y in data) / len(data)
    print(step, w, loss)`,
      },
      {
        title: "Read a training trace",
        text: String.raw`Here the distance to $w=1.6$ halves each epoch. A positive loss remains because no single $w$ fits both observations exactly.`,
        diagram:
          "epoch     weight     mean squared error\n    0       2.00                  4.00000\n    1       1.80                  3.70000\n    2       1.70                  3.62500\n    3       1.65                  3.60625",
      },
    ],
    recall: ["How could a log accidentally pair a new weight with the previous epoch’s loss?"],
  },
  "Learned parameters": {
    definition: String.raw`A parameter is a value fitted during training. In $\hat y=wx+b$, the weight $w$ controls slope and the bias $b$ controls the prediction at $x=0$.`,
    intuition:
      "Training uses labeled examples to choose a function. Inference evaluates the chosen function on an input. Keeping the parameters fixed gives repeatable predictions for this model.",
    sections: [
      {
        title: "What must survive training?",
        text: String.raw`Fitting $\hat y=wx$ to $(1,4)$ and $(2,2)$ by least squares yields $w=1.6$. To make a prediction later, keep that number and the rule for using it. With $x=3$ the prediction is $4.8$.`,
        diagram:
          "examples + starting weight → training → fitted weight\nnew input + fitted weight  → inference → prediction",
      },
      {
        title: "Match the return value to the model",
        text: String.raw`The same data fit $\hat y=wx+b$ exactly with $w=-2$ and $b=6$. This version must preserve both parameters. A scalar return value from the first version cannot be unpacked into a pair.`,
        code: `def predict(x, params):
    w, b = params
    return w * x + b

params = (-2.0, 6.0)
assert predict(3, params) == 0.0`,
      },
    ],
    recall: [
      "The two models disagree on a new input. What additional evidence would help choose between them?",
    ],
  },
  "Loss and optimization": {
    definition:
      "A loss function measures how badly a model fits examples. Optimization searches the allowed parameters for a lower loss. The model family limits which predictions are possible.",
    intuition: "Even a perfect search can leave error if every allowed function misses some of the data.",
    sections: [
      {
        title: "A minimum above zero",
        text: String.raw`The model $\hat y=wx$ needs $w=4$ to fit $(1,4)$ and $w=1$ to fit $(2,2)$. Completing the square makes the trade-off explicit.$$\begin{aligned}L(w)&=\tfrac12((w-4)^2+(2w-2)^2)\\&=2.5(w-1.6)^2+3.6.\end{aligned}$$The first term vanishes at the optimum. The remaining $3.6$ is the best possible mean squared error for this family.`,
      },
      {
        title: "What adding a bias buys",
        text: String.raw`Allow an intercept and $\hat y=-2x+6$ fits both points. Add a third point $(3,6)$. The slopes between neighbors are $-2$ and $4$. No single straight line can have both slopes. This establishes a limitation of the family. It does not establish that the data are noisy.`,
      },
    ],
    recall: [
      "If training loss plateaus above zero, how could you check whether a better choice of parameters exists?",
    ],
  },
  "Stacked linear layers": {
    definition: String.raw`Stacking affine layers without a nonlinear activation still gives one affine map. Substituting $h=ax+c$ into $\hat y=bh+d$ gives $$\hat y=(ba)x+(bc+d).$$`,
    intuition:
      "Multiplying two trainable weights changes the slope. The input still appears only once. The same straight line can now be represented by many different weights.",
    sections: [
      {
        title: "Why the two gradients depend on each other",
        text: String.raw`Drop the biases and take $e=abx-y$ with $L=e^2$. By the chain rule, $$\frac{\partial L}{\partial a}=2exb,\qquad \frac{\partial L}{\partial b}=2exa.$$At $a=0$ and $b=1$, the first gradient can be nonzero even though the first weight is zero.`,
      },
      {
        title: "A saddle point at zero",
        text: String.raw`For $(x,y)=(1,4)$, both gradients vanish at $a=b=0$. Arbitrarily small steps along $b=a$ reduce the loss, while steps along $b=-a$ increase it.`,
        diagram:
          "a       b       prediction    squared error\n0       0          0             16\n0.1     0.1        0.01          15.9201\n0.1    −0.1       −0.01          16.0801",
      },
      {
        title: "An exact symmetry",
        text: String.raw`If $b=-a$, the two gradients are opposites. Simultaneous gradient descent with the same rate preserves $b=-a$, so the prediction at $x=1$ remains $-a^2\leq 0$.`,
      },
    ],
    recall: [
      "Can two pairs of weights make the same prediction but receive different gradients? Give an example.",
    ],
  },
  "Activation functions": {
    definition: String.raw`An activation function transforms a layer’s output. The rectified linear unit, $\operatorname{ReLU}(z)=\max(0,z)$, passes positive values through and maps the rest to zero.`,
    intuition: String.raw`Think of $\operatorname{ReLU}(x-t)$ as a hinge at $t$. To its left the feature is flat. To its right the feature increases one unit for each extra unit of input.`,
    sections: [
      {
        title: "Build a change of slope",
        text: String.raw`Start with a line of slope $-2$. Add a feature that switches on at $x=2$ with output weight $6$.$$f(x)=6-2x+6\operatorname{ReLU}(x-2).$$For $x\lt 2$ the slope stays $-2$. For $x\gt 2$ it becomes $-2+6=4$. The two pieces meet at the hinge, where the derivative is undefined.`,
        diagram:
          "x          1       2       3\nbase       4       2       0\nadded      0       0       6\noutput     4       2       6",
      },
      {
        title: "Separate position from strength",
        text: String.raw`In $c\operatorname{ReLU}(x-t)$, $t$ determines where the feature activates and $c$ determines how much it changes the slope. This extra bend fits the three points that defeated a single line.`,
      },
    ],
    recall: ["If the output weight changes sign, what happens to the bend and its location?"],
  },
};
