/** The Job search prompt: hard rules, every search, real tool names, judging rules. */
import { SearchSettings } from "@jhc/shared";
import { describe, expect, it } from "vitest";
import { TOOLS } from "../../src/connector";
import { postingsTools } from "../../src/connector/tools/postings";
import { HARD_RULES, PROMPTS, type PromptContext } from "../../src/prompts";
import { JOB_SEARCH_TOOLS, jobSearchPrompts, judgingRules } from "../../src/prompts/jobSearch";

const ctx = (over: Partial<PromptContext> = {}): PromptContext => ({
  appUrl: "https://app.example.test",
  today: "2026-12-21",
  profile: {
    name: "Test User",
    school: "Example University",
    gradDate: "2027-05-01",
    workAuthorization: "Canadian citizen; TN-eligible for the US",
    tracks: ["Full-stack", "Frontend"],
    strengths: ["Shipping fast"],
    stack: ["TypeScript", "React"],
    proofPoints: [],
    targetLocations: ["New York", "Toronto"],
    excludedIndustries: ["Defense"],
    excludedCompanies: [],
    minComp: null,
    outreachStyle: null,
  },
  searches: [
    { id: "11111111-1111-4111-8111-111111111111", name: "NYC full-stack", settings: SearchSettings.parse({ locations: ["New York"], sources: ["simplify", "yc"] }) },
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Toronto startups",
      settings: SearchSettings.parse({ locations: ["Toronto"], sources: ["csjobs", "web"], customInstructions: "Favor dev-tools companies." }),
    },
  ],
  ...over,
});

const prompt = jobSearchPrompts[0]!;

describe("Job search prompt", () => {
  it("is in PROMPTS", () => {
    expect(PROMPTS.map((p) => p.id)).toContain("job-search");
  });

  it("contains the hard rules", () => {
    expect(prompt.build(ctx())).toContain(HARD_RULES);
    expect(prompt.build(ctx({ searches: [], profile: null }))).toContain(HARD_RULES);
  });

  it("includes every search, with its id, settings and custom instructions", () => {
    const text = prompt.build(ctx());
    for (const s of ctx().searches) {
      expect(text).toContain(`Search "${s.name}"`);
      expect(text).toContain(s.id);
    }
    expect(text).toContain("Favor dev-tools companies.");
  });

  it("describes only the sources the searches use (plus pasted links)", () => {
    const text = prompt.build(ctx());
    expect(text).toContain("get_new_postings");
    expect(text).toContain("### Y Combinator company pages");
    expect(text).toContain("### csjobs.ca");
    expect(text).toContain("### Web search");
    expect(text).toContain('"kinds": ["job_link"]');
    const onlyWeb = prompt.build(ctx({ searches: [{ id: "33333333-3333-4333-8333-333333333333", name: "Web", settings: SearchSettings.parse({ sources: ["web"] }) }] }));
    expect(onlyWeb).not.toContain("### Y Combinator company pages");
    expect(onlyWeb).not.toContain("get_new_postings");
    expect(onlyWeb).not.toContain("### csjobs.ca");
  });

  it("says what to do with no search or no profile", () => {
    const text = prompt.build(ctx({ searches: [], profile: null }));
    expect(text).toMatch(/No search is switched on yet/);
    expect(text).toMatch(/No profile yet/);
  });

  it("every tool it names exists in the connector", () => {
    const text = prompt.build(ctx());
    const names = new Set(TOOLS.map((t) => t.name));
    const named = [...text.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]!).filter((n) => /^(get|save|log|start|finish|mark)_/.test(n));
    for (const n of named) expect(JOB_SEARCH_TOOLS as readonly string[]).toContain(n);
    // The postings tools come from another part of M4; check them once they're in.
    const postings = new Set(["get_new_postings", "mark_postings_judged"]);
    for (const n of JOB_SEARCH_TOOLS) if (!postings.has(n) || postingsTools.length) expect(names.has(n), n).toBe(true);
  });

  it("the save_leads example is accepted by the tool's lead format", async () => {
    const { LeadInput } = await import("../../src/connector/tools/jobs");
    const text = prompt.build(ctx());
    const block = text.match(/```json\n(\{\n {2}"runId"[\s\S]*?)\n```/)![1]!;
    const example = JSON.parse(block.replace(/"<runId>"/, '"44444444-4444-4444-8444-444444444444"').replace(/"<searchId>"/, '"55555555-5555-4555-8555-555555555555"'));
    const r = LeadInput.safeParse(example.leads[0]);
    expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
  });

  it("never tells the AI to send or apply", () => {
    const text = prompt.build(ctx()).replace(HARD_RULES, "");
    expect(text).not.toMatch(/\b(send (the|an?|this|each) (email|message|note|connection)|apply (to|for) (the|this|each|every) (job|role|posting)|submit (the|an?|their) application)/i);
  });
});

describe("judgingRules", () => {
  it("names the filters with the search's numbers", () => {
    const r = judgingRules({ maxYears: 1, locations: ["NYC", "SF"], excludedIndustries: ["Defense", "Gambling"], minComp: 90000 });
    expect(r).toContain("more than 1 years");
    expect(r).toContain("NYC, SF");
    expect(r).toContain("Defense, Gambling");
    expect(r).toContain("below 90000");
    for (const f of ["skill_fit", "company_tier", "location", "recency", "reachability", "experience", "comp"]) expect(r).toContain(`\`${f}\``);
  });
});
