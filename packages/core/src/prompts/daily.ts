/**
 * The Daily run prompt (Milestone 7, spec §3.1–3.3, D16): one prompt the
 * user's AI runs every morning. Part A (application tracking), then Part B
 * (job search), then Part C (queued work), all under one HARD_RULES block.
 * Parts A and B are the Tracking and Job search prompts, composed at runtime
 * so their wording lives in one place.
 */
import { HARD_RULES, connectionSection, joinSections, profileSection, type PromptContext, type PromptDef } from "./common";
import { jobSearchPrompts } from "./jobSearch";
import { outreachHowTo } from "./outreach";
import { trackingPrompts } from "./tracking";

/**
 * Takes a full prompt and turns it into one part of the daily prompt: removes
 * the blocks the daily prompt already has once (hard rules, how to connect,
 * about the user) and pushes headings two levels down (under "## Part …").
 */
export function asPart(full: string, ctx: PromptContext): string {
  let text = full;
  for (const block of [HARD_RULES, connectionSection(ctx.appUrl), profileSection(ctx.profile)]) {
    text = text.split(block).join("");
  }
  // Any other copy of the hard-rules heading (e.g. reworded) is dropped with its list.
  text = text.replace(/^#{1,3} Hard rules[^\n]*\n(?:\n?- [^\n]*\n?)*/gm, "");
  text = text.replace(/^(#{1,4}) /gm, "##$1 ");
  return text.replace(/\n{3,}/g, "\n\n").trim();
}

const TRACKING_FALLBACK = `Check the user's email for replies about job applications since your last run (confirmations, rejections, online assessments, interviews, offers) and record each with the tracking tools the connector lists. Send only the message id and a one-line summary (at most 300 characters), never the email body. If the connector has no tracking tools yet, skip this part and say so in the run summary.`;

const JOB_SEARCH_FALLBACK = `Call \`get_search_settings\` and search for new postings that match each search that's switched on. Save good matches with the lead tools the connector lists (with a link to the posting and one line on why it fits), and log anything you skipped with the reason. If the connector has no lead tools yet, skip this part and say so in the run summary.`;

function buildDaily(ctx: PromptContext): string {
  const tracking = trackingPrompts[0]?.build(ctx);
  const jobSearch = jobSearchPrompts[0]?.build(ctx);
  const searchNames = ctx.searches.length ? ctx.searches.map((s) => `"${s.name}"`).join(", ") : "none switched on yet";

  return joinSections(
    `# Job Hunt Copilot: daily run (${ctx.today})

You are the user's job-hunt assistant. Run this once each morning. Do the three parts below **in order**: A (track applications), B (find new jobs), C (finish queued work). If one part fails, note why and carry on with the next. Where a part says "stop" or "at the end, tell the user", that ends **that part** only: go on to the next part, and give one summary at the very end. Work quietly: don't ask the user questions unless something is truly blocked. When you finish, give the user a short summary (what changed, anything that needs them).

The user's searches: ${searchNames}.`,
    HARD_RULES,
    connectionSection(ctx.appUrl),
    profileSection(ctx.profile),
    `## How runs are recorded

1. **First**, call \`start_run\` with kind \`daily\` and keep that runId (the "daily runId").
2. Each part below also records its own run (\`start_run\` with its own kind, then \`finish_run\`), so the user sees every part on the app's Runs page. A run with an error still gets \`finish_run\` with status \`failed\` and the reason.
3. **Last**, after Part C, call \`finish_run\` with the daily runId and a short summary of the whole run. This tells the app the daily run is done; the app then emails the user their own summary if anything changed. Don't skip it, even if a part failed.`,
    `## Part A: Track applications

${tracking ? asPart(tracking, ctx) : TRACKING_FALLBACK}`,
    `## Part B: Find new jobs

${jobSearch ? asPart(jobSearch, ctx) : JOB_SEARCH_FALLBACK}`,
    `## Part C: Finish queued work

1. Call \`get_queue\` to get work the user queued for you (pasted job links, outreach requests, companies to research).
2. Do each item using the matching steps above (a job link: read the posting and save it as a lead; research: facts with sources only). Outreach items: save **drafts only**; never send anything.
3. Finish every item with \`finish_queue_item\` (done, or failed with a one-line reason).
4. If the queue is empty, you're done.

### Outreach and research_company items

For each one: \`get_outreach_context\` (leadId, or company for research_company), find contacts, save them with \`save_contacts\`, then save drafts with \`save_outreach_drafts\`.

${outreachHowTo(ctx).replace(/^## /gm, "#### ")}`,
    `## At the end

Call \`finish_run\` with the daily runId (see "How runs are recorded"). Then tell the user in a few lines: new applications or status changes, new top-priority leads, items that need a reply, and anything that failed. Don't repeat the full lists; the app's Today page and summary email have them.`,
  );
}

export const dailyPrompts: PromptDef[] = [
  {
    id: "daily",
    title: "Daily run",
    summary: "One prompt for every morning: track applications, find new jobs, then finish queued work. Schedule it in your AI.",
    build: buildDaily,
  },
];

/** Steps for scheduling the Daily run prompt, shown next to it in the app (markdown). */
export function dailySetupSteps(appUrl: string): { claudeDesktop: string; otherAi: string } {
  return {
    claudeDesktop: `### Schedule it in Claude Desktop

1. Connect Job Hunt Copilot first (Settings → Connect your AI → Set up Claude Desktop): it's added through Claude Desktop's config file with your import key. For Part A, also connect Gmail in Claude.
2. In the Claude Desktop app, click **Scheduled** in the left sidebar.
3. Click **New task**, then **Set up manually**.
4. **Task name:** "Job Hunt daily run". **Prompt:** paste the Daily run prompt from this page (press Copy).
5. **Frequency:** Daily, at the time you want your summary email: the app emails you right after the run finishes (only when something changed).
6. Make it run **on this computer** (the connector lives in this computer's Claude Desktop config, so a cloud run can't reach it). Claude Desktop must be open and the computer awake at that time.
7. Click **Save**. Then press **Run now** once from the Scheduled page and watch the run appear on the app's Runs page (${appUrl}/runs).
8. If a run stops to ask permission for a connector tool, allow the Job Hunt Copilot tools for that task. Keep any tool that could send email or messages off or on "Always ask": the prompt never needs to send.

Scheduled tasks need a paid Claude plan. Each run starts fresh, so the prompt includes everything it needs. If the prompt changes here (for example after you edit your profile), paste the new copy into the task.`,
    otherAi: `### Other AIs (ChatGPT, Gemini, …)

1. Connect the app: add ${appUrl}/api/mcp as a connector (MCP) with your import key if your AI supports it. If not, the prompt tells it to use the import link (${appUrl}/api/import) or to write a file you upload on the Import page.
2. Create a daily scheduled task or routine in your AI (most call it "scheduled tasks", "tasks" or "routines"), and paste the Daily run prompt as its instructions.
3. Run it once by hand, then check the Runs page.
4. If your AI can't run on a schedule, paste the prompt each morning yourself. The app warns you on the Today page and in the morning email if no run arrived for a day.`,
  };
}
