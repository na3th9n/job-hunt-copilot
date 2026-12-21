import { Suspense } from "react";
import { PROMPTS, PROMPT_VERSION } from "@jhc/core/prompts";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { KeysView, type ImportKey } from "./keys-view";
import { loadPromptContext } from "./prompt-data";
import { PromptsView, type BuiltPrompt } from "./prompts-view";
import { SetupSteps } from "./setup-steps";

export const metadata = { title: "Connect your AI · Job Hunt Copilot" };

export default function ConnectAiPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ConnectAiContent />
    </Suspense>
  );
}

async function ConnectAiContent() {
  await getCurrentUser();
  const db = await createClient();
  // Only safe columns: the key's hash can't be read from here (column grants).
  const [{ data }, ctx] = await Promise.all([
    db.from("import_keys").select("id, name, prefix, created_at, last_used_at, revoked_at").order("created_at", { ascending: false }),
    loadPromptContext(),
  ]);
  const prompts: BuiltPrompt[] = PROMPTS.map((p) => {
    let text: string;
    try {
      text = p.build(ctx);
    } catch (e) {
      console.error(`[prompts] ${p.id} failed to build`, e);
      text = `This prompt couldn't be built (${p.id}). Please report it.`;
    }
    return { id: p.id, title: p.title, summary: p.summary, text };
  });
  return (
    <div className="space-y-5">
      <KeysView keys={(data ?? []) as ImportKey[]} />
      <SetupSteps appUrl={ctx.appUrl} />
      <PromptsView prompts={prompts} version={PROMPT_VERSION} />
    </div>
  );
}
