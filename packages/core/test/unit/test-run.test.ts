import { describe, expect, it } from "vitest";
import { TEST_RUN_STEPS, createMemoryRunStore, executeTestRun } from "../../src";

const runId = "00000000-0000-4000-8000-000000000001";
const sleep = async () => {};

describe("executeTestRun", () => {
  it("walks through every step and ends as succeeded", async () => {
    const { store, state, history } = createMemoryRunStore();
    const result = await executeTestRun({ runId, stepSeconds: 0 }, { store, sleep });
    expect(result.status).toBe("succeeded");
    const run = state[runId]!;
    expect(run.status).toBe("succeeded");
    expect(run.finished_at).toBeTruthy();
    expect((run.steps as { status: string }[]).every((s) => s.status === "done")).toBe(true);
    // Progress is written as each step starts (live updates), not only at the end.
    expect(history.length).toBe(TEST_RUN_STEPS.length + 2);
  });

  it("ends as failed with the error saved when a step fails", async () => {
    const { store, state } = createMemoryRunStore();
    const result = await executeTestRun({ runId, stepSeconds: 0, failAtStep: "Score (pretend)" }, { store, sleep });
    expect(result.status).toBe("failed");
    const run = state[runId]!;
    expect(run.status).toBe("failed");
    expect(run.errors).toEqual([{ step: "Score (pretend)", message: 'Forced failure at "Score (pretend)"' }]);
    const steps = run.steps as { name: string; status: string }[];
    expect(steps.map((s) => s.status)).toEqual(["done", "done", "failed", "pending"]);
  });

  it("rejects a payload without a valid run id", async () => {
    const { store } = createMemoryRunStore();
    await expect(executeTestRun({ runId: "nope" }, { store, sleep })).rejects.toThrow();
  });
});
