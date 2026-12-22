import { describe, expect, it } from "vitest";
import { compareApplications, compareLeads, daysBefore, inRange, shadowKey, type ShadowLead } from "./compare";

const lead = (company: string, role: string, location: string | null = null): ShadowLead => ({ company, role, location, link: null, at: null });

describe("compareLeads", () => {
  it("matches by normalized company + role, ignoring location and punctuation", () => {
    const r = compareLeads(
      [lead("Acme Robotics", "Software Engineer, New Grad", "New York"), lead("Initech", "Backend Engineer")],
      [lead("acme robotics", "Software Engineer New Grad", "NYC"), lead("Globex", "Frontend Engineer")],
    );
    expect(r.both.map((l) => l.company)).toEqual(["acme robotics"]);
    expect(r.onlyOld.map((l) => l.company)).toEqual(["Initech"]);
    expect(r.onlyNew.map((l) => l.company)).toEqual(["Globex"]);
  });
  it("counts a key the app's AI re-found as found by both", () => {
    const r = compareLeads([lead("Initech", "Backend Engineer")], [], new Set([shadowKey("Initech", "Backend Engineer")]));
    expect(r.both).toHaveLength(1);
    expect(r.onlyOld).toHaveLength(0);
  });
  it("collapses duplicates on each side", () => {
    const r = compareLeads([lead("A", "R", "X"), lead("A", "R", "Y")], [lead("A", "R")]);
    expect(r.both).toHaveLength(1);
  });
});

describe("compareApplications", () => {
  it("lists status differences and counts the rest", () => {
    const r = compareApplications(
      [
        { company: "Acme", position: "SWE", status: "rejected" },
        { company: "Initech", position: "FS Eng", status: "applied" },
        { company: "Umbrella", position: "Dev", status: "applied" },
      ],
      [
        { company: "acme", position: "swe", status: "interview" },
        { company: "Initech", position: "FS Eng", status: "applied" },
        { company: "Globex", position: "Dev", status: "applied" },
      ],
    );
    expect(r.matched).toBe(2);
    expect(r.differ).toEqual([{ company: "Acme", position: "SWE", sheetStatus: "rejected", appStatus: "interview" }]);
    expect(r.onlySheet).toBe(1);
    expect(r.onlyApp).toBe(1);
  });
});

describe("dates", () => {
  it("inRange is inclusive and null-safe", () => {
    expect(inRange("2026-12-01T10:00:00Z", "2026-12-01", "2026-12-07")).toBe(true);
    expect(inRange("2026-12-08", "2026-12-01", "2026-12-07")).toBe(false);
    expect(inRange(null, "2026-12-01", "2026-12-07")).toBe(false);
  });
  it("daysBefore crosses months", () => {
    expect(daysBefore("2026-12-03", 5)).toBe("2026-11-28");
  });
});
