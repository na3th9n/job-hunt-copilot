/** Outreach prompt + limits (M8). No database needed. */
import { describe, expect, it } from "vitest";
import { TOOLS, findTool } from "../../src/connector";
import { HARD_RULES, PROMPTS, type PromptContext, type PromptProfile } from "../../src/prompts";
import {
  OUTREACH_LIMITS,
  addBusinessDays,
  buildLeadOutreachPrompt,
  buildNetworkingPrompt,
  buildOutreachPrompt,
  wantsTnReminder,
} from "../../src/prompts/outreach";

const profile = (over: Partial<PromptProfile> = {}): PromptProfile => ({
  name: "Test User",
  school: "Example University",
  gradDate: "2027-05-01",
  workAuthorization: "Canadian citizen",
  tracks: ["Full-stack"],
  strengths: ["shipping"],
  stack: ["TypeScript"],
  proofPoints: [{ name: "Widget CLI", oneLiner: "A dev tool with 2k users", whenToUse: "dev-tools companies" }],
  targetLocations: ["Toronto"],
  excludedIndustries: [],
  excludedCompanies: [],
  minComp: null,
  outreachStyle: null,
  ...over,
});
const ctx = (p: PromptProfile | null = profile()): PromptContext => ({ appUrl: "https://app.example", profile: p, searches: [], today: "2026-12-21" });
const lead = { id: "00000000-0000-4000-8000-000000000001", company: "Acme", role: "Software Engineer, New Grad", location: "New York, NY" };

const all = () => [buildOutreachPrompt(ctx()), buildNetworkingPrompt(ctx()), buildLeadOutreachPrompt(ctx(), lead)];

describe("outreach prompts", () => {
  it("are listed in PROMPTS", () => {
    expect(PROMPTS.map((p) => p.id)).toEqual(expect.arrayContaining(["outreach", "networking"]));
  });
  it("contain the hard rules, 'never send', the 300 limit and source links", () => {
    for (const text of all()) {
      expect(text).toContain(HARD_RULES);
      expect(text).toMatch(/never send anything/i);
      expect(text).toMatch(/never save a Gmail draft unless the user asks/i);
      expect(text).toContain("at most **300 characters**");
      expect(text).toMatch(/sourceUrl/);
      expect(text).toMatch(/never guess a name/i);
    }
  });
  it("the queue prompt reads outreach and research_company items; networking only research_company", () => {
    expect(buildOutreachPrompt(ctx())).toContain('["outreach","research_company"]');
    expect(buildNetworkingPrompt(ctx())).toContain('["research_company"]');
  });
  it("the single-lead prompt names the lead and its id, and needs no queue", () => {
    const t = buildLeadOutreachPrompt(ctx(), lead);
    expect(t).toContain("Acme");
    expect(t).toContain(lead.id);
    expect(t).not.toContain("get_queue");
  });
  it("includes the user's proof points and outreach style", () => {
    const t = buildOutreachPrompt(ctx(profile({ outreachStyle: "Short and warm." })));
    expect(t).toContain("Widget CLI");
    expect(t).toContain("Short and warm.");
  });
  it("PROMPTS' outreach entry also builds a single-lead prompt (used by Copy prompt)", () => {
    const def = PROMPTS.find((p) => p.id === "outreach") as unknown as { buildForLead: typeof buildLeadOutreachPrompt };
    expect(def.buildForLead(ctx(), lead)).toContain(lead.id);
  });
});

describe("TN reminder (configurable, not hard-coded)", () => {
  it("is off when the profile doesn't mention TN", () => {
    expect(wantsTnReminder("Canadian citizen")).toBe(false);
    expect(wantsTnReminder(null)).toBe(false);
    for (const text of all()) expect(text).not.toContain("**US roles:**");
  });
  it("is on when work authorization mentions TN", () => {
    expect(wantsTnReminder("Canadian citizen, TN-eligible for the US")).toBe(true);
    expect(buildOutreachPrompt(ctx(profile({ workAuthorization: "Canadian, TN-eligible" })))).toContain("**US roles:**");
  });
  it("an explicit setting wins either way", () => {
    expect(wantsTnReminder("TN-eligible", { tnReminder: false })).toBe(false);
    expect(wantsTnReminder("US citizen", { tnReminder: true })).toBe(true);
    expect(buildOutreachPrompt(ctx(profile({ workAuthorization: "TN-eligible" })), { tnReminder: false })).not.toContain("**US roles:**");
  });
  it("doesn't fire on words that merely contain 'tn'", () => {
    expect(wantsTnReminder("Partner visa, international student")).toBe(false);
  });
});

describe("draft limits", () => {
  const drafts = findTool("save_outreach_drafts")!;
  const base = { contactId: lead.id, channel: "linkedin" };
  it("a 300-character note passes, 301 is rejected with its length", () => {
    expect(drafts.input.safeParse({ drafts: [{ ...base, connectionNote: "x".repeat(300) }] }).success).toBe(true);
    const r = drafts.input.safeParse({ drafts: [{ ...base, connectionNote: "x".repeat(301) }] });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error)).toContain("301 characters; the limit is 300");
  });
  it("other fields have limits too", () => {
    for (const [field, max] of [
      ["followUpMessage", OUTREACH_LIMITS.followUpMessage],
      ["emailBody", OUTREACH_LIMITS.emailBody],
    ] as const) {
      expect(drafts.input.safeParse({ drafts: [{ ...base, channel: "email", emailSubject: "Hi", [field]: "y".repeat(max + 1), emailBody: field === "emailBody" ? "y".repeat(max + 1) : "ok" }] }).success).toBe(false);
    }
    expect(drafts.input.safeParse({ drafts: [{ ...base, channel: "email", emailSubject: "s".repeat(151), emailBody: "ok" }] }).success).toBe(false);
  });
  it("there is no status field: drafts can't be saved as sent", () => {
    const r = drafts.input.safeParse({ drafts: [{ ...base, connectionNote: "hi", status: "sent" }] });
    expect(r.success && JSON.stringify(r.data)).not.toContain("sent");
  });
  it("an empty draft or an email without subject/body is rejected", () => {
    expect(drafts.input.safeParse({ drafts: [base] }).success).toBe(false);
    expect(drafts.input.safeParse({ drafts: [{ ...base, channel: "email", emailBody: "hi" }] }).success).toBe(false);
  });
  it("contacts need an http(s) source link", () => {
    const contacts = findTool("save_contacts")!;
    const c = { company: "Acme", name: "Pat Example", contactType: "founder" };
    expect(contacts.input.safeParse({ contacts: [c] }).success).toBe(false);
    expect(contacts.input.safeParse({ contacts: [{ ...c, sourceUrl: "javascript:alert(1)" }] }).success).toBe(false);
    expect(contacts.input.safeParse({ contacts: [{ ...c, sourceUrl: "https://example.com/team" }] }).success).toBe(true);
  });
});

describe("outreach tools never send", () => {
  it("no outreach tool name says send, post or apply", () => {
    const names = TOOLS.filter((t) => /outreach|contact/.test(t.name)).map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["save_contacts", "save_outreach_drafts", "get_outreach_context"]));
    for (const n of names) expect(n).not.toMatch(/send|post|apply/i);
  });
});

describe("addBusinessDays", () => {
  it("skips weekends", () => {
    expect(addBusinessDays("2026-12-21", 5)).toBe("2026-12-28"); // Mon → next Mon
    expect(addBusinessDays("2026-12-25", 1)).toBe("2026-12-28"); // Fri → Mon
    expect(addBusinessDays("2026-12-26", 5)).toBe("2027-01-01"); // Sat → Fri
    expect(addBusinessDays("2026-12-21", 0)).toBe("2026-12-21");
  });
});

describe("daily run includes outreach steps", () => {
  it("Part C explains contacts with sources and drafts with the 300 limit", () => {
    const daily = PROMPTS.find((p) => p.id === "daily")!.build(ctx());
    expect(daily).toContain("save_outreach_drafts");
    expect(daily).toContain("at most **300 characters**");
    expect(daily).toMatch(/never guess a name/i);
  });
});

describe("TN setting on the profile", () => {
  it("profile.tnReminder=false turns the reminder off in every prompt", () => {
    const c = ctx(profile({ workAuthorization: "TN-eligible", tnReminder: false }));
    for (const t of [buildOutreachPrompt(c), buildNetworkingPrompt(c), buildLeadOutreachPrompt(c, lead)]) expect(t).not.toContain("**US roles:**");
  });
});
