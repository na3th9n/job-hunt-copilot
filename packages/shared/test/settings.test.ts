import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, ProfileInput, SearchSettings, defaultSearchSettings } from "../src/settings";

describe("search settings", () => {
  it("an empty search gets sensible defaults", () => {
    const s = SearchSettings.parse({});
    expect(s.sources.length).toBeGreaterThan(0);
    expect(s.weights).toEqual(DEFAULT_WEIGHTS);
    expect(s.expiryDays).toBe(30);
    expect(s.excludedIndustries).toContain("Defense");
    expect(s.bands.band1).toBeGreaterThan(s.bands.band2);
  });

  it("defaults come from the profile", () => {
    const s = defaultSearchSettings({ tracks: ["Full-stack"], targetLocations: ["New York", "Toronto"], minComp: 90000 });
    expect(s.tracks).toEqual(["Full-stack"]);
    expect(s.locations).toEqual(["New York", "Toronto"]);
    expect(s.minComp).toBe(90000);
  });

  it.each([
    [{ sources: [] }, "at least one source"],
    [{ weights: { ...DEFAULT_WEIGHTS, location: 11 } }, ""],
    [{ weights: { ...DEFAULT_WEIGHTS, location: -1 } }, ""],
    [{ bands: { band1: 40, band2: 60 } }, "Band 1"],
    [{ schedule: { frequency: "daily", time: "25:00" } }, "HH:MM"],
    [{ atsBoards: ["workday/acme"] }, "greenhouse"],
    [{ maxYearsExperience: 20 }, ""],
    [{ unknownSetting: true }, ""],
  ])("rejects %j", (bad, msg) => {
    const r = SearchSettings.safeParse(bad);
    expect(r.success).toBe(false);
    if (msg) expect(JSON.stringify(r.error?.issues)).toContain(msg);
  });

  it("cleans up board names", () => {
    expect(SearchSettings.parse({ atsBoards: [" Greenhouse/Stripe "] }).atsBoards).toEqual(["greenhouse/stripe"]);
  });
});

describe("profile", () => {
  const ok = {
    name: "Test",
    school: null,
    gradDate: "2026-05-01",
    visaNotes: null,
    tracks: ["Full-stack"],
    strengths: [],
    stack: [],
    proofPoints: [{ name: "App", oneLiner: "Built it", whenToUse: "" }],
    targetLocations: [],
    excludedIndustries: [],
    excludedCompanies: [],
    minComp: null,
    startDateConstraints: null,
    outreachStyle: null,
  };
  it("accepts a normal profile", () => expect(ProfileInput.safeParse(ok).success).toBe(true));
  it("rejects a bad date and negative pay", () => {
    expect(ProfileInput.safeParse({ ...ok, gradDate: "May 2026" }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...ok, minComp: -5 }).success).toBe(false);
  });
  it("rejects a proof point with no text", () => expect(ProfileInput.safeParse({ ...ok, proofPoints: [{ name: "x", oneLiner: "" }] }).success).toBe(false));
});
