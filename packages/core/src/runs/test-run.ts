import { TestRunPayload, type RunError, type RunStep } from "@jhc/shared";
import type { RunStore } from "./store";

/** The pretend steps of the M1 "Test run" job. Real pipelines replace these later. */
export const TEST_RUN_STEPS = ["Start", "Fetch (pretend)", "Score (pretend)", "Save (pretend)"] as const;

export type TestRunDeps = {
  store: RunStore;
  /** Waits between steps. Trigger.dev's wait.for in production, a no-op in tests. */
  sleep: (seconds: number) => Promise<void>;
  now?: () => Date;
};

/**
 * Runs the test job for an existing `runs` row: marks it running, walks
 * through each step (writing progress after each one), and ends as
 * succeeded, or failed with the error saved.
 */
export async function executeTestRun(input: TestRunPayload, deps: TestRunDeps) {
  const payload = TestRunPayload.parse(input);
  const now = () => (deps.now?.() ?? new Date()).toISOString();
  const steps: RunStep[] = TEST_RUN_STEPS.map((name) => ({ name, status: "pending", at: null }));

  await deps.store.update(payload.runId, { status: "running", started_at: now(), steps });

  for (const step of steps) {
    step.status = "running";
    step.at = now();
    await deps.store.update(payload.runId, { steps });
    try {
      await deps.sleep(payload.stepSeconds);
      if (payload.failAtStep === step.name) throw new Error(`Forced failure at "${step.name}"`);
    } catch (e) {
      step.status = "failed";
      const errors: RunError[] = [{ step: step.name, message: (e as Error).message }];
      await deps.store.update(payload.runId, {
        status: "failed",
        steps,
        errors,
        finished_at: now(),
        summary: `Failed at step "${step.name}".`,
      });
      return { status: "failed" as const, errors };
    }
    step.status = "done";
  }

  await deps.store.update(payload.runId, {
    status: "succeeded",
    steps,
    finished_at: now(),
    summary: `Test run finished: ${steps.length} steps done.`,
  });
  return { status: "succeeded" as const, errors: [] };
}
