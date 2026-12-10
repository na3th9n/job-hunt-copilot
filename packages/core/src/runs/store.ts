import type { SupabaseClient } from "@supabase/supabase-js";
import type { RunError, RunStatus, RunStep } from "@jhc/shared";

/** Where a background job records its progress. Swappable for tests. */
export interface RunStore {
  update(
    runId: string,
    patch: Partial<{
      status: RunStatus;
      steps: RunStep[];
      started_at: string;
      finished_at: string;
      summary: string;
      errors: RunError[];
      trigger_run_id: string;
    }>,
  ): Promise<void>;
}

/**
 * RunStore backed by Supabase. Must be given a server client created with the
 * secret key (the job runs on the server, outside any user's session).
 */
export function createSupabaseRunStore(admin: SupabaseClient): RunStore {
  return {
    async update(runId, patch) {
      const { data, error } = await admin.from("runs").update(patch).eq("id", runId).select("id");
      if (error) throw new Error(`Failed to update run ${runId}: ${error.message}`);
      if (!data?.length) throw new Error(`Run ${runId} not found`);
    },
  };
}

/** In-memory RunStore for unit tests. */
export function createMemoryRunStore() {
  const history: Array<{ runId: string; patch: Record<string, unknown> }> = [];
  const state: Record<string, Record<string, unknown>> = {};
  const store: RunStore = {
    async update(runId, patch) {
      history.push({ runId, patch: structuredClone(patch) });
      state[runId] = { ...state[runId], ...structuredClone(patch) };
    },
  };
  return { store, history, state };
}
