import Link from "next/link";
import { PageHeader } from "@/components/page-header";

// The demo is all browser data; skip Next's instant-navigation check (dev only).
export const instant = false;

export const metadata = { title: "How it works (demo) · Job Hunt Copilot" };
// The demo draws its pages in the browser only, so skip Next.js\'s dev-only instant-navigation check.
export const instant = false;

const STEPS: Array<{ title: string; text: string; links: Array<[string, string]> }> = [
  {
    title: "Say what you're looking for",
    text: "You fill in a profile (what you've built, where you want to work, what to avoid) and one or more searches. The app turns these into ready-made instructions (prompts) for an AI.",
    links: [
      ["/demo/settings", "Profile"],
      ["/demo/settings/searches", "Searches"],
    ],
  },
  {
    title: "Connect your own AI",
    text: "The app has no AI of its own. You use one you already have (Claude, ChatGPT, Gemini…). It connects with a personal key, or you upload its results as a file.",
    links: [["/demo/settings/ai", "Connect your AI"]],
  },
  {
    title: "Your AI finds jobs; you sort them",
    text: "New postings arrive as leads with a score and a reason. Skip, hold or mark them applied with one key. What the AI ruled out is listed too, with why.",
    links: [
      ["/demo/leads", "Leads"],
      ["/demo/leads/filtered", "Filtered out"],
      ["/demo/companies", "Companies"],
    ],
  },
  {
    title: "Applications keep themselves up to date",
    text: "Your AI reads your email and sends back only short summaries, so each application shows its latest status. Messages waiting on a reply collect in the Inbox.",
    links: [
      ["/demo/applications", "Applications"],
      ["/demo/inbox", "Inbox"],
    ],
  },
  {
    title: "Reach out to people",
    text: "Ask for outreach on a lead and your AI looks for people on public pages, with a link to where it found them, and drafts the messages. You check them and send them yourself.",
    links: [["/demo/outreach", "Outreach"]],
  },
  {
    title: "Check in once a day",
    text: "Today shows what changed and whether your AI's run arrived. Runs lists everything it has sent. You can also bring in an old spreadsheet.",
    links: [
      ["/demo/today", "Today"],
      ["/demo/runs", "Runs"],
      ["/demo/import", "Import"],
    ],
  },
];

export default function HowItWorksPage() {
  return (
    <div className="max-w-2xl" data-testid="how-it-works">
      <PageHeader title="How it works" subtitle="Job Hunt Copilot keeps your job search in one place. This demo is filled with invented people and companies, so try anything." />
      <ol className="space-y-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="rounded-md border border-border p-4">
            <h2 className="text-base font-semibold">
              {i + 1}. {s.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
              {s.links.map(([href, label]) => (
                <Link key={href} href={href} className="text-highlight underline-offset-4 hover:underline">
                  {label} →
                </Link>
              ))}
            </p>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-sm">
        <strong className="font-semibold">It never applies or sends anything for you.</strong> It drafts and keeps track; every send is yours.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">The real app is invite-only.</p>
    </div>
  );
}
