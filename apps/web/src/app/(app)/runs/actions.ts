"use server";
import { tasks } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { testRun } from "@/trigger/test-run";

/** Creates a `runs` row for the signed-in user and starts the Trigger.dev test job. */
export async function startTestRun(): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  const supabase = await createClient(); // acts as the user, so RLS applies

  const { data: run, error } = await supabase
    .from("runs")
    .insert({ user_id: user.id, type: "test" })
    .select("id")
    .single();
  if (error || !run) return { error: "Couldn't create the run." };

  try {
    const handle = await tasks.trigger<typeof testRun>("test-run", { runId: run.id });
    await supabase.from("runs").update({ trigger_run_id: handle.id }).eq("id", run.id);
  } catch (e) {
    await supabase
      .from("runs")
      .update({
        status: "failed",
        finished_at: new Date().toISOString(),
        summary: "Couldn't start the background job.",
        errors: [{ step: null, message: (e as Error).message }],
      })
      .eq("id", run.id);
    return { error: "Couldn't start the background job." };
  }
  revalidatePath("/runs");
  return {};
}
