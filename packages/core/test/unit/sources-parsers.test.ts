/** The job-source parsers (D19) against made-up copies of each source's real answer. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ageToDate, cleanUrl, fetchAtsBoard, fetchSimplify, parseAshby, parseGreenhouse, parseLever, parseSimplify } from "../../src/sources";

const fx = (name: string) => readFileSync(join(__dirname, "../fixtures/sources", name), "utf8");
const NOW = new Date("2026-12-20T12:00:00Z");
const DAY = 86_400_000;

describe("SimplifyJobs README", () => {
  const rows = parseSimplify(fx("simplify-readme.md"), NOW);

  it("reads only the open-roles tables of Software Engineering and Data Science", () => {
    expect(rows.map((r) => r.company)).toEqual(["Acme Widgets", "Acme Widgets", "Bigco", "Maple Systems", "Data Labs"]);
    expect(rows.map((r) => r.details.category)).toEqual([
      "Software Engineering",
      "Software Engineering",
      "Software Engineering",
      "Software Engineering",
      "Data Science, AI & ML",
    ]);
  });
  it("↳ means the company above; closed (🔒) rows are skipped", () => {
    expect(rows[1]!.title).toBe("Frontend Engineer – Early Career");
    expect(rows.find((r) => r.company === "Closed Corp")).toBeUndefined();
    expect(rows.find((r) => r.company === "Old Co")).toBeUndefined();
  });
  it("keeps the flags as fields and strips them from names", () => {
    const big = rows.find((r) => r.company === "Bigco")!;
    expect(big.title).toBe("Software Development Engineer New Grad");
    expect(big.details).toMatchObject({ citizenshipRequired: true, faang: true, noSponsorship: false });
    const maple = rows.find((r) => r.company === "Maple Systems")!;
    expect(maple.details).toMatchObject({ citizenshipRequired: false, noSponsorship: true, advancedDegree: true });
  });
  it("apply link without tracking, Simplify id as the external id, several locations", () => {
    expect(rows[0]!.url).toBe("https://acme.example.com/careers/job/1001");
    expect(rows[0]!.externalId).toBe("00000000-0000-4000-8000-000000000001");
    expect(rows[1]!.location).toBe("SF; NYC; Remote in USA");
    // no Simplify link → the apply URL is the id
    expect(rows.find((r) => r.company === "Maple Systems")!.externalId).toBe("https://boards.greenhouse.io/maple/jobs/3003");
  });
  it("age → posted date", () => {
    expect(rows[0]!.postedAt!.getTime()).toBe(NOW.getTime() - 2 * DAY);
    expect(rows[1]!.postedAt!.getTime()).toBe(NOW.getTime() - 30 * DAY);
    expect(ageToDate("0d", NOW)!.getTime()).toBe(NOW.getTime());
    expect(ageToDate("2w", NOW)!.getTime()).toBe(NOW.getTime() - 14 * DAY);
    expect(ageToDate("soon", NOW)).toBeNull();
  });
  it("a page with no readable rows is an error, not zero postings", async () => {
    const f = vi.fn(async () => new Response("# nothing here"));
    await expect(fetchSimplify(f as unknown as typeof fetch, NOW)).rejects.toThrow(/no readable rows/);
  });
});

describe("Greenhouse", () => {
  const rows = parseGreenhouse("examplepay", JSON.parse(fx("greenhouse-board.json")));
  it("normalizes each job", () => {
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      source: "greenhouse",
      externalId: "examplepay:9000001",
      company: "ExamplePay",
      title: "Software Engineer, New Grad",
      location: "San Francisco, CA",
      url: "https://boards.greenhouse.io/examplepay/jobs/9000001",
    });
    expect(rows[0]!.postedAt!.toISOString()).toBe("2026-12-17T14:00:00.000Z");
    expect(rows[2]!.postedAt!.toISOString()).toBe("2026-12-19T15:00:00.000Z"); // falls back to updated_at
  });
  it("a wrong shape is an error", () => {
    expect(() => parseGreenhouse("x", { error: "nope" })).toThrow(/unexpected/);
  });
});

describe("Ashby", () => {
  const rows = parseAshby("examplelinear", JSON.parse(fx("ashby-board.json")));
  it("normalizes listed jobs and skips unlisted ones", () => {
    expect(rows.map((r) => r.title)).toEqual(["Software Engineer, Early Career", "Internal Tools Engineer"]);
    expect(rows[0]).toMatchObject({
      source: "ashby",
      externalId: "examplelinear:11111111-aaaa-4bbb-8ccc-000000000001",
      company: "Examplelinear",
      location: "New York, NY; Remote (US)",
      url: "https://jobs.ashbyhq.com/examplelinear/11111111-aaaa-4bbb-8ccc-000000000001",
    });
    expect(rows[1]!.details.remote).toBe(true);
  });
});

describe("Lever", () => {
  const rows = parseLever("examplelever", JSON.parse(fx("lever-board.json")));
  it("normalizes each posting", () => {
    expect(rows[0]).toMatchObject({
      source: "lever",
      externalId: "examplelever:22222222-bbbb-4ccc-8ddd-000000000001",
      company: "Examplelever",
      title: "Software Engineer, Entry Level",
      location: "Denver, CO; Palo Alto, CA",
    });
    expect(rows[0]!.postedAt!.toISOString()).toBe("2026-12-18T13:20:00.000Z");
  });
  it("Lever's 'not found' answer is an error", () => {
    expect(() => parseLever("gone", { ok: false, error: "Document not found" })).toThrow(/Document not found/);
  });
});

describe("fetching", () => {
  it("routes each board to its API and reports HTTP errors", async () => {
    const urls: string[] = [];
    const f = vi.fn(async (url: string) => {
      urls.push(url);
      if (url.includes("lever")) return new Response("", { status: 404 });
      return new Response(url.includes("greenhouse") ? fx("greenhouse-board.json") : fx("ashby-board.json"));
    });
    const ff = f as unknown as typeof fetch;
    expect(await fetchAtsBoard(ff, "greenhouse/examplepay")).toHaveLength(3);
    expect(await fetchAtsBoard(ff, "ashby/examplelinear")).toHaveLength(2);
    await expect(fetchAtsBoard(ff, "lever/gone")).rejects.toThrow(/404/);
    expect(urls).toEqual([
      "https://boards-api.greenhouse.io/v1/boards/examplepay/jobs?content=false",
      "https://api.ashbyhq.com/posting-api/job-board/examplelinear",
      "https://api.lever.co/v0/postings/gone?mode=json",
    ]);
  });
  it("cleanUrl drops tracking parameters only", () => {
    expect(cleanUrl("https://x.example/j/1?utm_source=Simplify&ref=Simplify&gh_jid=5")).toBe("https://x.example/j/1?gh_jid=5");
  });
});
