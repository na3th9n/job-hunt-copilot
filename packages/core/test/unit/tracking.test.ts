/** Matching emails to applications, the status rules, and the email-body detector (Milestone 6). */
import { describe, expect, it } from "vitest";
import {
  POSITION_MATCH,
  buildAliasMap,
  companyKey,
  looksLikeEmailBody,
  matchApplication,
  nextStatus,
  normalizeCompany,
  positionSimilarity,
  positionTokens,
} from "../../src/tracking";

const aliases = buildAliasMap([
  { alias: "Twitch", company_name: "Amazon" },
  { alias: "aws", company_name: "Amazon.com, Inc." },
]);

describe("company names", () => {
  it("drops case, punctuation and legal suffixes", () => {
    expect(normalizeCompany("Acme, Inc.")).toBe("acme");
    expect(normalizeCompany("The Acme Corporation")).toBe("acme");
    expect(normalizeCompany("Stripe LLC")).toBe("stripe");
    expect(normalizeCompany("Société Générale")).toBe("societe generale");
    expect(normalizeCompany("AT&T")).toBe("at and t");
  });
  it("follows the user's aliases", () => {
    expect(companyKey("Twitch", aliases)).toBe("amazon");
    expect(companyKey("AWS", aliases)).toBe("amazon");
    expect(companyKey("Amazon", aliases)).toBe("amazon");
    expect(companyKey("Netflix", aliases)).toBe("netflix");
  });
});

describe("positions", () => {
  it("rewrites common spellings", () => {
    expect([...positionTokens("SWE New Grad 2026")].sort()).toEqual(["engineer", "newgrad", "software"]);
    expect([...positionTokens("Software Engineer, New Grad")].sort()).toEqual(["engineer", "newgrad", "software"]);
    expect([...positionTokens("Software Development Engineer I (R-12345)")].sort()).toEqual(["engineer", "i", "software"]);
  });
  it("same role, different wording", () => {
    const same: Array<[string, string]> = [
      ["Software Engineer, New Grad", "SWE New Grad 2026"],
      ["Software Engineer - New Grad (2026)", "Software Engineer, University Graduate"],
      ["SDE 1", "Software Development Engineer I"],
      ["Full Stack Engineer", "Full-Stack Software Engineer"],
      ["Software Engineer", "Software Engineer, Backend"],
      ["Backend Engineer, Early Career", "Back-end Engineer (New Grad)"],
    ];
    for (const [a, b] of same) expect(positionSimilarity(a, b), `${a} ~ ${b}`).toBeGreaterThanOrEqual(POSITION_MATCH);
  });
  it("different roles", () => {
    const different: Array<[string, string]> = [
      ["Software Engineer Intern", "Software Engineer, New Grad"],
      ["Senior Software Engineer", "Software Engineer"],
      ["Software Engineer I", "Software Engineer II"],
      ["Data Analyst", "Software Engineer"],
      ["Product Manager", "Product Designer"],
    ];
    for (const [a, b] of different) expect(positionSimilarity(a, b), `${a} vs ${b}`).toBeLessThan(POSITION_MATCH);
  });
});

describe("matchApplication", () => {
  const apps = [
    { id: "a1", company_name: "Amazon", position: "Software Development Engineer I", status: "applied" },
    { id: "a2", company_name: "Acme Inc", position: "Software Engineer, New Grad", status: "applied" },
    { id: "a3", company_name: "Acme Inc", position: "Data Engineer", status: "rejected", is_terminal: true },
    { id: "a4", company_name: "Globex", position: "Backend Engineer", status: "oa" },
    { id: "a5", company_name: "Globex", position: "Frontend Engineer", status: "applied" },
  ];
  it("matches through an alias", () => {
    const m = matchApplication({ company: "Twitch", position: "SDE I" }, apps, aliases);
    expect(m.kind === "matched" && m.app.id).toBe("a1");
  });
  it("matches a reworded position", () => {
    const m = matchApplication({ company: "ACME", position: "SWE New Grad 2026" }, apps, aliases);
    expect(m.kind === "matched" && m.app.id).toBe("a2");
  });
  it("no position: the only open application at the company", () => {
    const m = matchApplication({ company: "Acme" }, apps, aliases);
    expect(m.kind === "matched" && m.app.id).toBe("a2");
  });
  it("no position and several open applications: ambiguous", () => {
    expect(matchApplication({ company: "Globex" }, apps, aliases).kind).toBe("ambiguous");
  });
  it("unknown company or role: no match, with a reason", () => {
    const m1 = matchApplication({ company: "Initech", position: "Software Engineer" }, apps, aliases);
    expect(m1.kind).toBe("none");
    expect(m1.kind === "none" && m1.reason).toMatch(/Initech/);
    expect(matchApplication({ company: "Acme", position: "Product Manager" }, apps, aliases).kind).toBe("none");
  });
});

describe("status rules", () => {
  it("rejection closes open applications but not an offer", () => {
    expect(nextStatus("applied", "rejection")).toBe("rejected");
    expect(nextStatus("interview", "rejection")).toBe("rejected");
    expect(nextStatus("offer", "rejection")).toBeNull();
    expect(nextStatus("rejected", "rejection")).toBeNull();
  });
  it("progress only moves forward", () => {
    expect(nextStatus("applied", "oa")).toBe("oa");
    expect(nextStatus("oa", "interview")).toBe("interview");
    expect(nextStatus("interview", "oa")).toBeNull();
    expect(nextStatus("interview", "offer")).toBe("offer");
    expect(nextStatus("incomplete", "oa")).toBe("oa");
  });
  it("confirmations, replies and other emails don't change the status", () => {
    for (const k of ["confirmation", "needs_reply", "other"] as const) expect(nextStatus("applied", k)).toBeNull();
  });
  it("a closed application reopens only if the app auto-rejected it", () => {
    expect(nextStatus("rejected", "interview")).toBeNull();
    expect(nextStatus("rejected", "interview", { autoRejected: true })).toBe("interview");
    expect(nextStatus("not_pursuing", "oa")).toBeNull();
  });
});

describe("email body detector (hard rule)", () => {
  it("accepts one-line summaries", () => {
    for (const s of [
      "Rejected after the phone screen; they'll keep the resume on file.",
      "CodeSignal OA invite, due in 7 days.",
      "Recruiter asks for availability next week for a 30-min call.",
      "x".repeat(300),
    ])
      expect(looksLikeEmailBody(s), s).toBeNull();
  });
  it("refuses bodies", () => {
    const bodies = [
      "x".repeat(301),
      "Hi Sam,\nThanks for applying.\nUnfortunately we chose others.\nBest,\nAcme",
      "From: jobs@acme.test\nSubject: Your application",
      "Thanks!\n> On Monday you wrote",
      "Sounds good. On Mon, Dec 1, 2026 at 9:00 AM Jane wrote: hello",
      "---------- Forwarded message ---------- stuff",
      "Hi Sam,\nWe'd like to move forward.",
      "Your application update. Unsubscribe from these emails.",
    ];
    for (const b of bodies) expect(looksLikeEmailBody(b), b).not.toBeNull();
  });
});
