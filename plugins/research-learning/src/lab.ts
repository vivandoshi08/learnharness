// Fixed CPU experiment. The learner runs no code here. Inputs change, targets stay fixed.
export function experiment(steps: number) {
  if (!Number.isInteger(steps) || steps < 2 || steps > 200) throw Error("Use between 2 and 200 updates.");
  return [
    [1, 0.1],
    [10, 0.1],
    [10, 0.001],
  ].map((pair) => {
    const scale = pair[0]!,
      rate = pair[1]!;
    const loss = (w: number) => ((scale * w - 2) ** 2 + (2 * scale * w - 4) ** 2) / 2;
    const slope = (w: number) => scale * (scale * w - 2) + 2 * scale * (2 * scale * w - 4);
    const curvature = 5 * scale * scale;
    const initialLoss = loss(0),
      gradient = slope(0),
      weight = -rate * gradient;
    let w = 0;
    const trace = [initialLoss];
    for (let i = 0; i < steps; i++) {
      w -= rate * slope(w);
      if (!Number.isFinite(loss(w))) break;
      trace.push(loss(w));
    }
    return {
      scale,
      rate,
      steps,
      initialLoss,
      gradient,
      first: { weight, loss: loss(weight) },
      curvature,
      limit: 2 / curvature,
      optimum: 2 / scale,
      trace,
      trend: trace.length <= steps ? "overflow" : trace.at(-1)! < initialLoss ? "converging" : "diverging",
    };
  });
}
