"use server";
import { parseApplications, parseLeads } from "@jhc/core";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { compareApplications, compareLeads, daysBefore, inRange, type AppComparison, type LeadComparison, type ShadowLead } from "./compare";
import { appApplications, newLeads } from "./queries";

const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Input = z.object({
  from: Ymd,
  to: Ymd,
  leadsCsv: z.string().max(5_000_000).optional(),
  jobsCsv: z.string().max(5_000_000).optional(),
});

export type SheetComparison = {
  error?: string;
  leads?: LeadComparison & { sheetRows: number; leftOut: number; unreadable: number };
  apps?: AppComparison & { unreadable: number };
};

/** How far before `from` a Sheet lead's "Posted" date may be and still count (the old task keeps ~10–20-day-old postings). */
const POSTED_SLACK_DAYS = 20;

/**
 * Compares Sheet exports with the app, without saving anything: the Job leads
 * tab against leads the app's prompts found in the range, and the Jobs tab's
 * statuses against the app's applications.
 */
export async function compareSheet(input: unknown): Promise<SheetComparison> {
  await getCurrentUser();
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { error: "Pick a date range and at least one CSV file." };
  const { from, to, leadsCsv, jobsCsv } = parsed.data;
  if (from > to) return { error: "The start date is after the end date." };
  if (!leadsCsv && !jobsCsv) return { error: "Choose the Job leads CSV, the Jobs CSV, or both." };
  const db = await createClient();
  const out: SheetComparison = {};

  if (leadsCsv) {
    const sheet = parseLeads(leadsCsv);
    if (!sheet.rows.length && sheet.errors.length) return { error: `The Job leads file couldn't be read: ${sheet.errors[0]!.reason}.` };
    const from2 = daysBefore(from, POSTED_SLACK_DAYS);
    const old: ShadowLead[] = sheet.rows
      .filter((r) => !r.posted_at || inRange(r.posted_at, from2, to))
      .map((r) => ({ company: r.company_name, role: r.role_title, location: r.location, link: r.apply_url, at: r.posted_at }));
    const cmp = compareLeads(old, await newLeads(db, from, to));
    out.leads = { ...cmp, sheetRows: sheet.rows.length, leftOut: sheet.rows.length - old.length, unreadable: sheet.errors.length };
  }
  if (jobsCsv) {
    const sheet = parseApplications(jobsCsv);
    if (!sheet.rows.length && sheet.errors.length) return { error: `The Jobs file couldn't be read: ${sheet.errors[0]!.reason}.` };
    const cmp = compareApplications(
      sheet.rows.map((r) => ({ company: r.company_name, position: r.position, status: r.status })),
      await appApplications(db),
    );
    out.apps = { ...cmp, unreadable: sheet.errors.length };
  }
  return out;
}
