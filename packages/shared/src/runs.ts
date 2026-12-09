import { z } from "zod";

export const RunStatus = z.enum(["queued", "running", "succeeded", "failed", "cancelled"]);
export type RunStatus = z.infer<typeof RunStatus>;

export const RunStepStatus = z.enum(["pending", "running", "done", "failed"]);
export type RunStepStatus = z.infer<typeof RunStepStatus>;

/** One entry in runs.steps: drives the live progress list on the Runs page. */
export const RunStep = z.object({
  name: z.string(),
  status: RunStepStatus,
  at: z.string().nullable(),
});
export type RunStep = z.infer<typeof RunStep>;

export const RunError = z.object({ step: z.string().nullable(), message: z.string() });
export type RunError = z.infer<typeof RunError>;

/** Payload for the "test-run" background job. */
export const TestRunPayload = z.object({
  runId: z.uuid(),
  /** Seconds to wait in each step (kept short in tests). */
  stepSeconds: z.number().min(0).max(30).default(2),
  /** Name of a step to fail on purpose, to check error handling. */
  failAtStep: z.string().optional(),
});
export type TestRunPayload = z.input<typeof TestRunPayload>;
