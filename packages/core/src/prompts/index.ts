import { dailyPrompts } from "./daily";
import { jobSearchPrompts } from "./jobSearch";
import { outreachPrompts } from "./outreach";
import { trackingPrompts } from "./tracking";
import type { PromptDef } from "./common";

export * from "./common";

/** Shown on Settings → Connect your AI, in this order. */
export const PROMPTS: PromptDef[] = [...dailyPrompts, ...jobSearchPrompts, ...trackingPrompts, ...outreachPrompts];
