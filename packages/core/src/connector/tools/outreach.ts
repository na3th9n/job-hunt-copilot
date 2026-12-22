/**
 * Outreach tools (M8, D20): the user's AI saves contacts it found on public
 * pages (each with its source link) and draft messages. Drafts are only text
 * the user copies; nothing here reaches anyone. Status is always "drafted";
 * only the user marks a draft as sent, in the app.
 */
import { z } from "zod";
import { dedupeKey, normalize } from "../../import/parse";
import { DEFAULT_FOLLOW_UP_BUSINESS_DAYS, OUTREACH_LIMITS, OUTREACH_STRATEGY, wantsTnReminder, type OutreachSettings } from "../../prompts/outreach";
import { bumpRunCounts } from "../runs";
import { ToolError, defineTool } from "../types";

const ContactType = z.enum(["founder", "engineer", "alum_engineer", "hiring_manager", "recruiter", "friend", "other"]);
const Channel = z.enum(["linkedin", "email", "event", "intro"]);

const httpUrl = z
  .url({ protocol: /^https?$/, error: "must be an http(s) link" })
  .max(1000);

/** A text field with a hard limit whose error says how long the text is. */
function limited(field: string, max: number) {
  return z
    .string()
    .trim()
    .superRefine((s, ctx) => {
      if (s.length > max)
        ctx.addIssue({ code: "custom", message: `${field} is ${s.length} characters; the limit is ${max}. Shorten it and save again.` });
    });
}

const ContactIn = z.object({
  company: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(120),
  title: z.string().trim().max(200).optional(),
  contactType: ContactType.default("other"),
  linkedinUrl: httpUrl.optional(),
  email: z.email().max(320).optional(),
  /** The public page that shows this person (D20). Required: never guess names. */
  sourceUrl: httpUrl,
  notes: limited("notes", OUTREACH_LIMITS.contactNotes).optional(),
  leadId: z.uuid().optional(),
});

const DraftIn = z
  .object({
    contactId: z.uuid(),
    leadId: z.uuid().optional(),
    applicationId: z.uuid().optional(),
    channel: Channel,
    connectionNote: limited("connectionNote", OUTREACH_LIMITS.connectionNote).optional(),
    followUpMessage: limited("followUpMessage", OUTREACH_LIMITS.followUpMessage).optional(),
    emailSubject: limited("emailSubject", OUTREACH_LIMITS.emailSubject).optional(),
    emailBody: limited("emailBody", OUTREACH_LIMITS.emailBody).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((d) => d.connectionNote || d.followUpMessage || d.emailBody, {
    message: "Give at least one of connectionNote, followUpMessage or emailBody.",
  })
  .refine((d) => d.channel !== "email" || (d.emailSubject && d.emailBody), {
    message: "An email draft needs emailSubject and emailBody.",
  });

/** Same key the Sheet importer uses for contacts, so imported people aren't added twice. */
export const contactDedupeKey = (company: string, name: string) => dedupeKey(company, name);

/**
 * Statuses the AI may rewrite. "ready_to_send" means the user edited or approved it in the app,
 * and anything later means they sent it: the AI never overwrites those.
 */
const EDITABLE = new Set(["to_find", "drafted"]);

/** The follow-up gap in business days: the user's setting if it's 1–30, else the default. Same rule as the app's "I sent it". */
function followUpDays(n: unknown) {
  const v = Number(n);
  return Number.isFinite(v) && v >= 1 && v <= 30 ? v : DEFAULT_FOLLOW_UP_BUSINESS_DAYS;
}

/** Company name for matching: normalized, without suffixes like Inc / LLC / Ltd. */
const companyMatchKey = (s: string | null | undefined) =>
  normalize(s).replace(/\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|gmbh|plc)\b/g, " ").replace(/\s+/g, " ").trim();

export const outreachTools = [
  defineTool({
    name: "get_outreach_context",
    title: "Get outreach context",
    description:
      "For a lead (leadId) or a company (company, for networking): the lead's facts, what the app knows about the company, contacts the user already has there (with their outreach so far), the user's proof points, outreach style, the company-size strategy, and whether to mention TN eligibility.",
    readOnly: true,
    input: z
      .object({ leadId: z.uuid().optional(), company: z.string().trim().min(1).max(200).optional() })
      .refine((i) => i.leadId || i.company, { message: "Give leadId or company." }),
    async handler({ tx }, { leadId, company }) {
      let lead = null as null | Record<string, unknown>;
      let companyName = company ?? "";
      let companyId: string | null = null;
      if (leadId) {
        const [l] = await tx`
          select id, company_id, company_name, role_title, location, apply_url, source_url, notes, notes_raw, why, track
          from public.leads where id = ${leadId}`;
        if (!l) throw new ToolError("Lead not found.");
        companyName = l.company_name as string;
        companyId = (l.company_id as string | null) ?? null;
        lead = {
          id: l.id,
          company: l.company_name,
          role: l.role_title,
          location: l.location,
          url: l.apply_url ?? l.source_url,
          track: l.track,
          why: l.why,
          notes: l.notes ?? l.notes_raw,
        };
      }
      const [co] = companyId
        ? await tx`select name, domain, careers_url, size_bucket, headcount, stage, funding, is_yc, yc_batch from public.companies where id = ${companyId}`
        : await tx`select name, domain, careers_url, size_bucket, headcount, stage, funding, is_yc, yc_batch from public.companies where lower(name) = lower(${companyName}) limit 1`;

      const norm = companyMatchKey(companyName);
      const candidates = await tx`
        select id, company_name, name, title, contact_type, linkedin_url, source_url, notes, confirmed_at, source
        from public.contacts where company_name ilike ${"%" + (norm.split(" ")[0] ?? "").replace(/[%_\\]/g, "\\$&") + "%"}`;
      const contacts = candidates.filter((c) => companyMatchKey(c.company_name as string) === norm);
      const outreach = contacts.length
        ? await tx`select contact_id, channel, status, date_sent, role_title from public.outreach where contact_id = any(${contacts.map((c) => c.id as string)}::uuid[])`
        : [];

      const [p] = await tx`select school, visa_notes, proof_points, outreach_strategy from public.profiles`;
      const settings = (p?.outreach_strategy ?? {}) as OutreachSettings;
      return {
        lead,
        company: co
          ? {
              name: co.name,
              domain: co.domain,
              careersUrl: co.careers_url,
              size: co.size_bucket ?? (co.headcount ? `${co.headcount} people` : null),
              stage: co.stage,
              funding: co.funding,
              yc: co.is_yc ? (co.yc_batch ?? true) : false,
            }
          : { name: companyName, note: "Nothing saved about this company yet. Check its size on public pages." },
        knownContacts: contacts.map((c) => ({
          id: c.id,
          name: c.name,
          title: c.title,
          contactType: c.contact_type,
          linkedinUrl: c.linkedin_url,
          sourceUrl: c.source_url,
          confirmed: Boolean(c.confirmed_at) || c.source !== "ai",
          outreach: outreach
            .filter((o) => o.contact_id === c.id)
            .map((o) => ({ channel: o.channel, status: o.status, dateSent: o.date_sent, role: o.role_title })),
        })),
        user: {
          school: p?.school ?? null,
          proofPoints: p?.proof_points ?? [],
          outreachStyle: settings.style ?? null,
          mentionTnEligibility: wantsTnReminder(p?.visa_notes as string | null, settings),
        },
        strategy: OUTREACH_STRATEGY,
        limits: OUTREACH_LIMITS,
        followUpBusinessDays: followUpDays(settings.followUpBusinessDays),
      };
    },
  }),
  defineTool({
    name: "save_contacts",
    title: "Save contacts",
    description:
      "Saves people found on public pages: company, name, title, contactType, linkedinUrl, email and sourceUrl (required: the public page that shows the person; never guess names). Notes are facts from sources only. A person already saved at the same company is updated, not duplicated. New contacts wait for the user to confirm them. Returns each contact's id for save_outreach_drafts.",
    input: z.object({ contacts: z.array(ContactIn).min(1).max(50), runId: z.uuid().optional() }),
    async handler({ tx, userId }, { contacts, runId }) {
      const leadIds = [...new Set(contacts.map((c) => c.leadId).filter(Boolean))] as string[];
      const leads = leadIds.length ? await tx`select id, company_id from public.leads where id = any(${leadIds}::uuid[])` : [];
      const leadCompany = new Map(leads.map((l) => [l.id as string, (l.company_id as string | null) ?? null]));
      for (const id of leadIds) if (!leadCompany.has(id)) throw new ToolError(`Lead ${id} not found.`);

      const out: Array<{ id: string; company: string; name: string; created: boolean }> = [];
      let created = 0;
      for (const c of contacts) {
        const key = contactDedupeKey(c.company, c.name);
        const companyId = c.leadId ? leadCompany.get(c.leadId) : null;
        const [row] = await tx`
          insert into public.contacts (user_id, company_id, company_name, name, title, contact_type, linkedin_url, email, source, source_url, notes, dedupe_key)
          values (${userId}, ${companyId ?? null}, ${c.company}, ${c.name}, ${c.title ?? null}, ${c.contactType}, ${c.linkedinUrl ?? null},
                  ${c.email ?? null}, 'ai', ${c.sourceUrl}, ${c.notes ?? null}, ${key})
          on conflict (user_id, dedupe_key) do update set
            title = coalesce(public.contacts.title, excluded.title),
            linkedin_url = coalesce(public.contacts.linkedin_url, excluded.linkedin_url),
            email = coalesce(public.contacts.email, excluded.email),
            source_url = coalesce(public.contacts.source_url, excluded.source_url),
            company_id = coalesce(public.contacts.company_id, excluded.company_id),
            notes = coalesce(public.contacts.notes, excluded.notes),
            contact_type = case when public.contacts.contact_type = 'other' then excluded.contact_type else public.contacts.contact_type end
          returning id, (xmax = 0) as inserted`;
        if (row!.inserted) created++;
        out.push({ id: row!.id as string, company: c.company, name: c.name, created: Boolean(row!.inserted) });
      }
      await bumpRunCounts(tx, runId, { contactsAdded: created });
      return { contacts: out, added: created, alreadyKnown: contacts.length - created };
    },
  }),
  defineTool({
    name: "save_outreach_drafts",
    title: "Save outreach drafts",
    description: `Saves draft messages for contacts (contactId from save_contacts or get_outreach_context): connectionNote (LinkedIn, at most ${OUTREACH_LIMITS.connectionNote} characters), followUpMessage (after they accept), emailSubject + emailBody (cold email). Drafts only: the user copies each one out and decides what to do with it. Saving again for the same contact, channel and role replaces the draft, unless the user already edited or approved it in the app.`,
    input: z.object({ drafts: z.array(DraftIn).min(1).max(50), runId: z.uuid().optional() }),
    async handler({ tx, userId }, { drafts, runId }) {
      const out: Array<{ id: string; contactId: string; result: "added" | "updated" | "unchanged_already_sent" | "unchanged_user_edited"; contactConfirmed: boolean }> = [];
      for (const d of drafts) {
        const [c] = await tx`select id, company_name, name, confirmed_at, source from public.contacts where id = ${d.contactId}`;
        if (!c) throw new ToolError(`Contact ${d.contactId} not found. Save it with save_contacts first.`);
        let role: string | null = null;
        if (d.leadId) {
          const [l] = await tx`select role_title from public.leads where id = ${d.leadId}`;
          if (!l) throw new ToolError(`Lead ${d.leadId} not found.`);
          role = l.role_title as string;
        }
        if (d.applicationId) {
          const [a] = await tx`select position from public.applications where id = ${d.applicationId}`;
          if (!a) throw new ToolError(`Application ${d.applicationId} not found.`);
          role ??= a.position as string;
        }
        const key = dedupeKey(c.company_name as string, c.name as string, d.channel, role);
        const [existing] = await tx`select id, status from public.outreach where dedupe_key = ${key}`;
        const confirmed = Boolean(c.confirmed_at) || c.source !== "ai";
        if (existing && !EDITABLE.has(existing.status as string)) {
          const result = existing.status === "ready_to_send" ? "unchanged_user_edited" : "unchanged_already_sent";
          out.push({ id: existing.id as string, contactId: d.contactId, result, contactConfirmed: confirmed });
          continue;
        }
        const v = {
          connection_note: d.connectionNote ?? null,
          follow_up_message: d.followUpMessage ?? null,
          email_subject: d.emailSubject ?? null,
          email_body: d.emailBody ?? null,
          notes: d.notes ?? null,
        };
        if (existing) {
          await tx`
            update public.outreach set connection_note = ${v.connection_note}, follow_up_message = ${v.follow_up_message},
              email_subject = ${v.email_subject}, email_body = ${v.email_body}, notes = coalesce(${v.notes}, notes),
              lead_id = coalesce(${d.leadId ?? null}, lead_id), application_id = coalesce(${d.applicationId ?? null}, application_id),
              status = 'drafted'
            where id = ${existing.id}`;
          out.push({ id: existing.id as string, contactId: d.contactId, result: "updated", contactConfirmed: confirmed });
        } else {
          const [row] = await tx`
            insert into public.outreach (user_id, contact_id, lead_id, application_id, role_title, channel, connection_note, follow_up_message,
                                         email_subject, email_body, notes, status, dedupe_key)
            values (${userId}, ${d.contactId}, ${d.leadId ?? null}, ${d.applicationId ?? null}, ${role}, ${d.channel}, ${v.connection_note},
                    ${v.follow_up_message}, ${v.email_subject}, ${v.email_body}, ${v.notes}, 'drafted', ${key})
            returning id`;
          out.push({ id: row!.id as string, contactId: d.contactId, result: "added", contactConfirmed: confirmed });
        }
      }
      await bumpRunCounts(tx, runId, { draftsSaved: out.filter((o) => o.result === "added" || o.result === "updated").length });
      return {
        drafts: out,
        reminder: "Saved as drafts. The user reviews, confirms the contact, and sends each one themselves.",
      };
    },
  }),
];
