/** The Daily run prompt: hard rules once, Part A then B then C, and setup steps. */
import { SearchSettings } from "@jhc/shared";
import { describe, expect, it } from "vitest";
import { HARD_RULES, connectionSection, type PromptContext, type PromptDef } from "../../src/prompts";
import { asPart, dailyPrompts, dailySetupSteps } from "../../src/prompts/daily";
import { jobSearchPrompts } from "../../src/prompts/jobSearch";
import { trackingPrompts } from "../../src/prompts/tracking";

const ctx: PromptContext = {
  appUrl: "https://app.example.test",
  today: "2026-12-21",
  profile: {
    name: "Test User",
    school: "Example University",
    gradDate: "2027-05-01",
    workAuthorization: "Citizen",
    tracks: ["Full-stack"],
    strengths: ["Shipping fast"],
    stack: ["TypeScript"],
    proofPoints: [],
    targetLocations: ["Toronto"],
    excludedIndustries: [],
    excludedCompanies: [],
    minComp: null,
    outreachStyle: null,
  },
  searches: [{ id: "11111111-1111-4111-8111-111111111111", name: "Toronto full-stack", settings: SearchSettings.parse({ locations: ["Toronto"] }) }],
};

const daily = dailyPrompts[0]!;
const count = (hay: string, needle: string) => hay.split(needle).length - 1;

/** Swaps in fake Part A/B prompts for one test, then restores the real ones. */
function withParts(a: PromptDef[], b: PromptDef[], fn: () => void) {
  const oldA = trackingPrompts.splice(0, trackingPrompts.length, ...a);
  const oldB = jobSearchPrompts.splice(0, jobSearchPrompts.length, ...b);
  try {
    fn();
  } finally {
    trackingPrompts.splice(0, trackingPrompts.length, ...oldA);
    jobSearchPrompts.splice(0, jobSearchPrompts.length, ...oldB);
  }
}

const fake = (id: string, body: string): PromptDef => ({
  id,
  title: id,
  summary: id,
  build: (c) => `# ${id} prompt\n\n${HARD_RULES}\n\n${connectionSection(c.appUrl)}\n\n## Steps\n\n${body}\n`,
});

describe("Daily run prompt", () => {
  it("has the hard rules exactly once, with the real Part A and B prompts", () => {
    const text = daily.build(ctx);
    expect(count(text, HARD_RULES)).toBe(1);
    expect(count(text, "## Hard rules")).toBe(1);
    expect(count(text, "## How to send results to Job Hunt Copilot")).toBe(1);
  });

  it("puts Part A, then Part B, then the queue, with both parts' own content", () => {
    withParts([fake("Tracking", "TRACKING-BODY")], [fake("Search", "SEARCH-BODY")], () => {
      const text = daily.build(ctx);
      const a = text.indexOf("## Part A");
      const b = text.indexOf("## Part B");
      const c = text.indexOf("## Part C");
      expect(a).toBeGreaterThan(0);
      expect(b).toBeGreaterThan(a);
      expect(c).toBeGreaterThan(b);
      expect(text.indexOf("TRACKING-BODY")).toBeGreaterThan(a);
      expect(text.indexOf("TRACKING-BODY")).toBeLessThan(b);
      expect(text.indexOf("SEARCH-BODY")).toBeGreaterThan(b);
      expect(text.indexOf("SEARCH-BODY")).toBeLessThan(c);
      expect(count(text, HARD_RULES)).toBe(1);
      // The parts' own headings sit below "## Part …".
      expect(text).toContain("### Tracking prompt");
      expect(text).toContain("#### Steps");
      expect(text).toContain("get_queue");
    });
  });

  it("still works when the other prompts aren't written yet", () => {
    withParts([], [], () => {
      const text = daily.build(ctx);
      expect(count(text, HARD_RULES)).toBe(1);
      expect(text).toContain("## Part A: Track applications");
      expect(text).toContain("## Part B: Find new jobs");
      expect(text).toMatch(/never the email body/);
    });
  });

  it("asPart drops repeated shared blocks", () => {
    const part = asPart(fake("X", "body").build(ctx), ctx);
    expect(part).not.toContain("Hard rules");
    expect(part).not.toContain("How to send results");
    expect(part).toContain("body");
  });

  it("names the user's searches and today's date, and never asks to send", () => {
    const text = daily.build(ctx);
    expect(text).toContain("Toronto full-stack");
    expect(text).toContain("2026-12-21");
    expect(text).toMatch(/drafts only|Draft only/i);
  });

  it("setup steps cover Claude Desktop scheduled tasks and other AIs", () => {
    const s = dailySetupSteps("https://app.example.test");
    expect(s.claudeDesktop).toMatch(/Scheduled/);
    expect(s.claudeDesktop).toMatch(/New task/);
    expect(s.claudeDesktop).toContain("https://app.example.test/runs");
    expect(s.otherAi).toContain("https://app.example.test/api/mcp");
  });
});
