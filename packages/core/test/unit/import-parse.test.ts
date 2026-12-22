import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  detectKind,
  parseApplications,
  parseLeadNotes,
  parseLeads,
  parseOutreach,
  parseSheetDate,
  splitOutreachNotes,
} from "../../src/import/parse";

const fixture = (name: string) =>
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures", name), "utf8");

describe("safeWebUrl", () => {
  it("keeps web links, adds https to bare domains, drops everything else", async () => {
    const { safeWebUrl } = await import("../../src/import/parse");
    expect(safeWebUrl("https://example.com/job/1")).toBe("https://example.com/job/1");
    expect(safeWebUrl("http://example.com")).toBe("http://example.com");
    expect(safeWebUrl("www.linkedin.com/in/someone")).toBe("https://www.linkedin.com/in/someone");
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "file:///etc/passwd", "ftp://x.com", "not a link", "mailto:a@b.co", "", null]) {
      expect(safeWebUrl(bad as string | null), String(bad)).toBeNull();
    }
  });
});

describe("parseSheetDate", () => {
  it.each([
    ["1/15/2026", "2026-01-15"],
    ["12/31/2025", "2025-12-31"],
    ["3/2/26", "2026-03-02"],
    ["2026-03-02", "2026-03-02"],
    [" 1/5/2026 ", "2026-01-05"],
    ["", null],
    ["13/45/2026", "invalid"],
    ["2/30/2026", "invalid"],
    ["yesterday", "invalid"],
  ])("%s → %s", (raw, expected) => expect(parseSheetDate(raw)).toBe(expected));
});

describe("detectKind", () => {
  it("recognises each tab from its headers", () => {
    expect(detectKind(fixture("jobs.csv"))).toBe("applications");
    expect(detectKind(fixture("leads.csv"))).toBe("leads");
    expect(detectKind(fixture("outreach.csv"))).toBe("outreach");
    expect(detectKind("foo,bar\n1,2")).toBeNull();
  });
});

describe("Jobs → applications", () => {
  const r = parseApplications(fixture("jobs.csv"));

  it("reads good rows, trims spaces and the 'Referred ' status", () => {
    const byCompany = Object.fromEntries(r.rows.map((x) => [x.company_name, x]));
    expect(byCompany["Acme Robotics"]).toMatchObject({ position: "Software Engineer New Grad", date_applied: "2026-01-15", status: "applied" });
    expect(byCompany["Initech"]!.status).toBe("referred");
    expect(byCompany["Globex"]).toMatchObject({ position: "Backend Engineer I", date_applied: "2025-12-31", status: "rejected", notes: null });
    expect(byCompany["Vandelay"]!.status).toBe("interview");
  });

  it("uses the owner-named column as the status, and defaults an empty status to Applied", () => {
    expect(r.rows.find((x) => x.company_name === "Soylent")).toMatchObject({ status: "applied", date_applied: null });
  });

  it("lists unreadable rows with a reason and their line number", () => {
    expect(r.errors).toEqual([
      expect.objectContaining({ line: 6, reason: expect.stringContaining("13/45/2026") }),
      expect.objectContaining({ line: 7, reason: "No position" }),
      expect.objectContaining({ line: 10, reason: 'Unknown status "Mystery status"' }),
    ]);
  });

  it("skips blank rows and repeats within the file", () => {
    expect(r.blank).toBe(1);
    expect(r.duplicatesInFile).toBe(1);
    expect(r.rows).toHaveLength(5);
  });

  it("every row counts somewhere: rows + errors + blank + repeats = data lines", () => {
    expect(r.rows.length + r.errors.length + r.blank + r.duplicatesInFile).toBe(10);
  });
});

describe("Job leads → leads", () => {
  const r = parseLeads(fixture("leads.csv"));

  it("splits WHAT / SIZE / OUTREACH notes and keeps the raw text", () => {
    const acme = r.rows.find((x) => x.role_title === "Software Engineer New Grad")!;
    expect(acme.notes).toEqual({ what: "robots for warehouses", size: "200 people", outreach: "founder is active on LinkedIn" });
    expect(acme.notes_raw).toContain("WHAT: robots");
    expect(acme).toMatchObject({ priority_band: 1, status: "not_applied", posted_at: "2026-01-10T12:00:00Z", track: "Full-stack" });
  });

  it("treats ↳ as 'same company as above' and keeps free-text Posted values in the notes", () => {
    const fe = r.rows.find((x) => x.role_title === "Frontend Engineer")!;
    expect(fe).toMatchObject({ company_name: "Acme Robotics", status: "skipped", posted_at: null });
    expect(fe.notes.posted).toBe("2d");
  });

  it("keeps unlabelled notes only as raw text; maps Pending; accepts 'P1'; empty status = Not applied", () => {
    expect(r.rows.find((x) => x.company_name === "Initech")).toMatchObject({ notes: {}, notes_raw: "Just a plain note", status: "pending" });
    expect(r.rows.find((x) => x.company_name === "Globex")).toMatchObject({ priority_band: 1, status: "not_applied" });
  });

  it("rejects bad priorities and unknown statuses, and drops repeats", () => {
    expect(r.errors.map((e) => e.reason)).toEqual(['Priority "5" isn\'t 1, 2 or 3', 'Unknown status "Archived"']);
    expect(r.duplicatesInFile).toBe(1);
    expect(r.blank).toBe(0); // empty rows at the end of the file aren't counted
  });

  it("builds the dedupe key from company + role + location", () => {
    expect(r.rows[0]!.dedupe_key).toBe("acme robotics|software engineer new grad|new york");
  });
});

describe("parseLeadNotes", () => {
  it("handles text before the first label, lower-case labels and caveats", () => {
    expect(parseLeadNotes("Fintech. size: 50 | caveat: needs 2 yrs")).toEqual({ what: "Fintech.", size: "50", caveats: "needs 2 yrs" });
  });
});

describe("Outreach → contacts + outreach", () => {
  const r = parseOutreach(fixture("outreach.csv"));

  it("splits NOTE || AFTER ACCEPT notes and keeps the raw text", () => {
    const j = r.rows.find((x) => x.contact.name === "Jordan Example")!;
    expect(j).toMatchObject({
      connection_note: "Hi Jordan",
      follow_up_message: "Thanks for connecting",
      channel: "linkedin",
      status: "sent",
      date_sent: "2026-01-12",
      follow_up_due: "2026-01-19",
    });
    expect(j.notes).toContain("||");
    expect(j.contact).toMatchObject({ contact_type: "founder", linkedin_url: "https://www.linkedin.com/in/jordan-example", email: null });
  });

  it("reads emails, alum contacts and a missing channel/status", () => {
    expect(r.rows.find((x) => x.contact.name === "Sam Sample")).toMatchObject({ channel: "email", status: "replied", role_title: null });
    expect(r.rows.find((x) => x.contact.name === "Sam Sample")!.contact.email).toBe("sam@example.com");
    expect(r.rows.find((x) => x.contact.name === "Riley Test")).toMatchObject({ channel: "linkedin", status: "drafted", connection_note: "Draft only" });
    expect(r.rows.find((x) => x.contact.name === "Riley Test")!.contact.contact_type).toBe("alum_engineer");
  });

  it("lists unknown channels and bad dates", () => {
    expect(r.errors.map((e) => e.reason)).toEqual(['Unknown channel "Carrier pigeon"', 'Can\'t read the date sent "1/40/2026"']);
  });
});

describe("splitOutreachNotes", () => {
  it("works without labels", () => {
    expect(splitOutreachNotes("first || second")).toEqual({ connectionNote: "first", followUp: "second" });
    expect(splitOutreachNotes("")).toEqual({ connectionNote: null, followUp: null });
  });
});

describe("file quirks", () => {
  it("ignores a byte-order mark and treats non-breaking spaces as spaces", () => {
    const r = parseApplications("﻿Company,Position,Date Applied,Status,Notes\nAcme ,SWE ,1/2/2026,Applied,\n");
    expect(r.rows).toEqual([expect.objectContaining({ company_name: "Acme", position: "SWE", date_applied: "2026-01-02" })]);
  });

  it("reports a file that isn't one of the Sheet tabs", () => {
    expect(parseLeads("foo,bar\n1,2").errors[0]!.reason).toMatch(/Company and Role/);
  });
});
