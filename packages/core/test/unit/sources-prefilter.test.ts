/** The cheap pre-filter: obvious misfits never reach the user's AI. */
import { SearchSettings, type SearchSettingsInput } from "@jhc/shared";
import { describe, expect, it } from "vitest";
import { locationMatches, prefilter, type SourcePosting } from "../../src/sources";

const NOW = new Date("2026-12-20T12:00:00Z");
const DAY = 86_400_000;
const settings = (s: SearchSettingsInput = {}) => SearchSettings.parse(s);
const posting = (p: Partial<SourcePosting> = {}): SourcePosting => ({
  source: "greenhouse",
  externalId: "x:1",
  company: "Acme",
  title: "Software Engineer, New Grad",
  location: "Toronto, ON",
  url: "https://example.com/1",
  postedAt: new Date(NOW.getTime() - DAY),
  details: {},
  ...p,
});
const run = (p: Partial<SourcePosting>, s: SearchSettingsInput = {}, o: { skipCitizenshipRequired?: boolean; excludedCompanies?: string[] } = {}) =>
  prefilter(posting(p), settings(s), { now: NOW, ...o });

describe("prefilter", () => {
  it("keeps a plain new-grad engineering role", () => {
    expect(run({})).toBeNull();
  });
  it("drops excluded companies (search or profile), ignoring case and punctuation", () => {
    expect(run({ company: "ACME" }, { excludedCompanies: ["acme"] })).toBe("excluded_company");
    expect(run({ company: "Big-Co" }, {}, { excludedCompanies: ["Big Co"] })).toBe("excluded_company");
  });
  it("drops skip keywords and seniority words, whole words only", () => {
    expect(run({ title: "Senior Software Engineer" })).toBe("excluded_keyword");
    expect(run({ title: "Software Engineer II" })).toBe("seniority");
    expect(run({ title: "Staff Engineer" }, { excludeKeywords: [] })).toBe("seniority");
    expect(run({ title: "Internal Tools Engineer" })).toBeNull();
    expect(run({ title: "Founding Engineer" })).toBe("seniority");
    expect(run({ title: "Founding Engineer" }, { seniority: ["new_grad", "founding"] })).toBeNull();
  });
  it("drops intern and co-op roles unless the search asks for them", () => {
    expect(run({ title: "Software Engineering Internship" })).toBe("intern");
    expect(run({ title: "Software Developer Co-op" })).toBe("intern");
    expect(run({ title: "Software Developer Co-op" }, { includeKeywords: ["co-op"], excludeKeywords: [] })).toBeNull();
  });
  it("title must include one of the search's words, or an engineering-ish word by default", () => {
    expect(run({ title: "Account Executive" })).toBe("not_a_match");
    expect(run({ title: "Backend Developer" }, { includeKeywords: ["frontend"] })).toBe("not_a_match");
    expect(run({ title: "Frontend Developer" }, { includeKeywords: ["frontend"] })).toBeNull();
  });
  it("drops postings older than the look-back; keeps ones with no date", () => {
    expect(run({ postedAt: new Date(NOW.getTime() - 8 * DAY) })).toBe("too_old");
    expect(run({ postedAt: new Date(NOW.getTime() - 8 * DAY) }, { lookbackDays: 10 })).toBeNull();
    expect(run({ postedAt: null })).toBeNull();
  });
  it("U.S.-citizenship-required postings are kept by default (only skipped when asked)", () => {
    expect(run({ details: { citizenshipRequired: true } })).toBeNull();
    expect(run({ details: { citizenshipRequired: true } }, {}, { skipCitizenshipRequired: true })).toBe("citizenship");
  });
  it("locations: loose match, remote passes unless on-site only", () => {
    expect(run({ location: "Toronto, ON, Canada" }, { locations: ["Toronto"] })).toBeNull();
    expect(run({ location: "Seattle, WA" }, { locations: ["Toronto"] })).toBe("location");
    expect(run({ location: "Remote in USA" }, { locations: ["Toronto"] })).toBeNull();
    expect(run({ location: "Remote in USA" }, { locations: ["Toronto"], remote: "onsite_or_hybrid" })).toBe("location");
    expect(run({ location: "Toronto, ON" }, { remote: "remote_only" })).toBe("location");
    expect(run({ location: null }, { locations: ["Toronto"] })).toBeNull();
  });
  it("locationMatches knows a few aliases and countries", () => {
    expect(locationMatches("SF; NYC", "San Francisco, CA")).toBe(true);
    expect(locationMatches("New York, NY", "NYC")).toBe(true);
    expect(locationMatches("Palo Alto, CA", "Bay Area")).toBe(true);
    expect(locationMatches("Austin, TX", "United States")).toBe(true);
    expect(locationMatches("Vancouver, BC", "Canada")).toBe(true);
    expect(locationMatches("London, UK", "Canada")).toBe(false);
    expect(locationMatches("Remote (US)", "Remote in USA")).toBe(true);
  });
});
