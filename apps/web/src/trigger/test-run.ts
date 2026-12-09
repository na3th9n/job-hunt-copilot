import { task, wait } from "@trigger.dev/sdk";
import { createSupabaseRunStore, executeTestRun } from "@jhc/core";
import type { TestRunPayload } from "@jhc/shared";
import { createAdminClient } from "../lib/supabase/admin";

/** M1 plumbing check: walks a few pretend steps and records progress in `runs`. */
export const testRun = task({
  id: "test-run",
  maxDuration: 300,
  retry: { maxAttempts: 2 },
  run: async (payload: TestRunPayload) =>
    executeTestRun(payload, {
      store: createSupabaseRunStore(createAdminClient()),
      sleep: async (seconds) => {
        if (seconds > 0) await wait.for({ seconds });
      },
    }),
});
