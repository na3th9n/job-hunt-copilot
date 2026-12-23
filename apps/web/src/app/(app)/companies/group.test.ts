import { describe, expect, it } from "vitest";
import { companyKey, effectiveTier, groupCompanies, type GroupInput } from "./group";

const empty: GroupInput = { leads: [], applications: [], contacts: [], outreach: [], prefs: [] };

describe("companyKey", () => {
  it("treats spelling, case, punctuation and legal suffixes as the same company", () => {
    for (const n of ["Acme", "ACME", " acme ", "Acme, Inc.", "Acme Inc", "Acme LLC", "Ácme"]) expect(companyKey(n)).toBe("acme");
  });
  it("keeps different companies apart", () => {
    expect(companyKey("Acme Labs")).not.toBe(companyKey("Acme"));
  });
  it("never strips a name down to nothing", () => {
    expect(companyKey("Co")).toBe("co");
    expect(companyKey("Inc")).toBe("inc");
  });
  it("is empty for blank names", () => {
    expect(companyKey(null)).toBe("");
    expect(companyKey("  ")).toBe("");
  });
});

describe("groupCompanies", () => {
  const input: GroupInput = {
    leads: [
      { company_name: "Acme", status: "not_applied", priority_band: 2, created_at: "2026-12-01" },
      { company_name: "Acme Inc.", status: "pending", priority_band: 1, created_at: "2026-12-05" },
      { company_name: "ACME", status: "skipped", priority_band: 1, created_at: "2026-11-01" },
      { company_name: "Globex", status: "applied", priority_band: 3, created_at: "2026-10-01" },
      { company_name: "", status: "not_applied", priority_band: 1 },
    ],
    applications: [
      { company_name: "acme", status: "rejected", date_applied: "2026-09-01" },
      { company_name: "Acme", status: "interview", date_applied: "2026-12-10" },
      { company_name: "Initech", status: "applied", date_applied: "2026-12-02" },
    ],
    contacts: [
      { id: "c1", company_name: "Acme" },
      { id: "c2", company_name: "Globex Corp" },
      { id: "c3", company_name: null },
    ],
    outreach: [
      { contact_id: "c1", status: "sent" },
      { contact_id: "c1", status: "drafted" },
      { contact_id: "c2", status: "drafted" },
      { contact_id: "c3", status: "drafted" },
    ],
    prefs: [
      { tier_override: 1, location_exempt: true, notes: "Great team", companies: { name: "Initech", tier: 2 } },
      { tier_override: null, location_exempt: false, notes: null, companies: { name: "Hooli", tier: 3 } },
    ],
  };
  const out = groupCompanies(input);
  const by = (key: string) => out.find((c) => c.key === key)!;

  it("groups every kind of row under one company", () => {
    expect(out.map((c) => c.key).sort()).toEqual(["acme", "globex", "hooli", "initech"]);
    const acme = by("acme");
    expect(acme).toMatchObject({ leads: 3, openLeads: 2, bestBand: 1, applications: 2, contacts: 1, outreach: 2, watched: false });
  });

  it("uses the most common spelling as the name", () => {
    expect(by("acme").name).toBe("Acme");
    expect(by("globex").name).toBe("Globex");
  });

  it("only counts open leads for the best band", () => {
    expect(by("globex").bestBand).toBeNull();
    expect(by("globex").openLeads).toBe(0);
  });

  it("shows the most recent application's status", () => {
    expect(by("acme").latestAppStatus).toBe("interview");
  });

  it("counts outreach through the contact's company", () => {
    expect(by("globex").outreach).toBe(1);
  });

  it("marks watch-list companies and their settings, even with no other rows", () => {
    expect(by("initech")).toMatchObject({ watched: true, tier: 2, tierOverride: 1, locationExempt: true, hasNotes: true, applications: 1 });
    expect(by("hooli")).toMatchObject({ watched: true, leads: 0, tier: 3 });
    expect(effectiveTier(by("initech"))).toBe(1);
    expect(effectiveTier(by("hooli"))).toBe(3);
  });

  it("lists watched companies first, then the busiest", () => {
    expect(out.map((c) => c.key)).toEqual(["initech", "hooli", "acme", "globex"]);
  });

  it("handles no data", () => {
    expect(groupCompanies(empty)).toEqual([]);
  });
});
