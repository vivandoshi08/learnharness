// Run from the plugin directory with Node 26. No calls or account reads by
// default. Live mode requires a configured host profile and an exact model pin.
import { mkdtempSync, rmSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { register } from "tsx/esm/api";
import { coach, coachPreview } from "../src/coach.ts";
import { act, fresh } from "../src/engine.ts";

const state = fresh();
state.support.loss = 3;
act(state, { op: "practice" }, "2026-01-01T00:00:00.000Z");
const preview = coachPreview(state);
if (!preview) throw Error("The authored smoke item is missing.");
console.log(preview);
const pin = process.env.LH_LIVE_COACH_MODEL;
if (!pin || process.env.LH_LIVE_COACH_BUDGET !== "1") {
  console.log(
    "\nDry run. No provider calls. An authorized live test may incur cost. To allow one SDK call (64 output tokens), set LH_DATA_DIR to the absolute directory of the configured LearnHarness profile, LH_LIVE_COACH_MODEL to its exact Cheap provider/model-id, and LH_LIVE_COACH_BUDGET=1.",
  );
} else {
  if (!process.env.LH_DATA_DIR || !isAbsolute(process.env.LH_DATA_DIR))
    throw Error("Specify a configured profile via absolute LH_DATA_DIR.");
  const scratch = mkdtempSync(join(tmpdir(), "lh-coach-smoke-"));
  const loader = register({
    namespace: "lh-coach-smoke",
    tsconfig: resolve(import.meta.dirname, "../../../tsconfig.json"),
  });
  const controller = new AbortController();
  try {
    // This is a host-side integration test. The shipped plugin only receives ctx.inference.
    const { createPluginInference } = await loader.import(
      "../../../src/server/plugin-inference.ts",
      import.meta.url,
    );
    const { inference } = createPluginInference({ signal: controller.signal, dataDirectory: scratch });
    let attempts = 0;
    const result = await coach({
      signal: controller.signal,
      inference: {
        catalog: () => inference.catalog(),
        complete(request) {
          if (attempts || request.model.provider + "/" + request.model.id !== pin)
            throw Error("Check the configured Cheap slot against the explicit pin.");
          attempts++;
          return inference.complete(request);
        },
      },
    })(state, { op: "coach", preview, budget: 1 }, controller.signal);
    if (result.status !== "selected" || attempts !== 1)
      throw Error(
        "No validated model selection. Check the slot, authorization, pin and provider support for raw inference. SDK calls attempted: " +
          attempts,
      );
    console.log("Validated one model selection from synthetic data.\n" + result.question);
  } finally {
    controller.abort();
    await loader.unregister();
    rmSync(scratch, { force: true, recursive: true });
  }
}
