import "server-only";
import { contactWarmth } from "@jhc/core/game";
import { getCurrentUser } from "@/lib/auth";
import { fetchAll } from "@/lib/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { companyKey } from "../companies/group";
import { isFollowUpDue } from "../outreach/rules";
import { activeRun, ensureProfile, type Db } from "./game-db";
import type { ApplyRow, Deck, FollowRow, GameStateDto, OutreachRowDto } from "./types";

export const utcToday = () => new Date().toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000));
export const startOfUtcDay = () => `${utcToday()}T00:00:00.000Z`;

export async function outreachPlayedToday(db: Db): Promise<number> {
  const { count } = await db.from("game_rewards").select("id", { count: "exact", head: true }).eq("kind", "outreach").gte("created_at", startOfUtcDay());
  return count ?? 0;
}

/** The real records the three cards play from: only items that haven't paid out yet. */
export async function loadDeck(db: Db, today: string): Promise<Deck> {
  const rewarded = new Set((await fetchAll<{ action_key: string }>((a, b) => db.from("game_rewards").select("action_key").order("id").range(a, b))).map((r) => r.action_key));

  const { data: leads, error: leadErr } = await db
    .from("leads")
    .select("id, company_name, role_title, location, remote_type, track, source, posted_at, score, priority_band, why, comp_range, experience_req, visa_note, apply_url")
    .eq("status", "not_applied")
    .order("score", { ascending: false, nullsFirst: false })
    .limit(150);
  if (leadErr) throw new Error("Couldn't load your leads.");
  const apply: ApplyRow[] = (leads ?? [])
    .filter((l) => !rewarded.has(`apply:${l.id}`))
    .map((l) => ({
      id: l.id, ckey: companyKey(l.company_name), company: l.company_name, role: l.role_title, location: l.location, remote: l.remote_type, track: l.track, source: l.source,
      posted: l.posted_at, score: l.score == null ? null : Number(l.score), band: l.priority_band, why: l.why, comp: l.comp_range,
      experience: l.experience_req, visa: l.visa_note, url: l.apply_url,
    }));

  const outreachRows = await fetchAll<{ id: string; contact_id: string; lead_id: string | null; role_title: string | null; channel: string; status: string; connection_note: string | null; follow_up_message: string | null; email_subject: string | null; email_body: string | null; date_sent: string | null; follow_up_due: string | null; notes: string | null }>((a, b) =>
    db.from("outreach").select("id, contact_id, lead_id, role_title, channel, status, connection_note, follow_up_message, email_subject, email_body, date_sent, follow_up_due, notes").in("status", ["drafted", "ready_to_send", "sent", "follow_up_due"]).order("created_at", { ascending: false }).range(a, b),
  );
  const contactIds = [...new Set(outreachRows.map((o) => o.contact_id))];
  const contactsRes = contactIds.length ? await db.from("contacts").select("id, name, title, company_name, contact_type, confirmed_at, source, linkedin_url, email").in("id", contactIds) : { data: [], error: null };
  if (contactsRes.error) throw new Error("Couldn't load your contacts.");
  const contacts = contactsRes.data ?? [];
  const byId = new Map(contacts.map((c) => [c.id as string, c]));

  const outreach: OutreachRowDto[] = [];
  const followup: FollowRow[] = [];
  for (const o of outreachRows) {
    const c = byId.get(o.contact_id);
    if (!c) continue;
    const company = (c.company_name as string | null) ?? "Unknown company";
    if (o.status === "drafted" || o.status === "ready_to_send") {
      if (rewarded.has(`outreach:${o.id}`)) continue;
      const w = contactWarmth(c.contact_type);
      outreach.push({ id: o.id, contact: c.name, title: c.title, company, contactType: c.contact_type, warmth: w.label, channel: o.channel, role: o.role_title, status: o.status, confirmed: !(c.source === "ai" && !c.confirmed_at), note: o.connection_note, notes: o.notes, linkedin: c.linkedin_url, email: c.email, followMsg: o.follow_up_message, subject: o.email_subject, body: o.email_body });
    } else if (isFollowUpDue(o, today)) {
      followup.push({ id: o.id, contact: c.name, company, role: o.role_title, channel: o.channel, sent: o.date_sent, quietDays: o.date_sent ? daysBetween(o.date_sent, today) : 0, due: o.follow_up_due, notes: o.notes, linkedin: c.linkedin_url, email: c.email, followMsg: o.follow_up_message });
    }
  }
  return { apply, outreach, followup };
}

export async function loadGame(): Promise<GameStateDto> {
  const user = await getCurrentUser();
  const db = await createClient();
  const today = utcToday();
  const [profile, run, deck, outreachToday] = await Promise.all([ensureProfile(db, user.id), activeRun(db), loadDeck(db, today), outreachPlayedToday(db)]);
  return { profile, run, deck, outreachToday, today };
}

