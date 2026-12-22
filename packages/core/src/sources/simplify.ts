/**
 * SimplifyJobs New-Grad list (D19): a README of HTML tables, one per category.
 * We read the open-roles table of "Software Engineering" and "Data Science,
 * AI & Machine Learning". "↳" means "same company as the row above"; rows with
 * no Apply link (🔒) are closed and skipped.
 */
import { cleanUrl, getText, type FetchFn, type SourcePosting } from "./types";

export const SIMPLIFY_URL = "https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/README.md";

const CATEGORIES: Array<[RegExp, string]> = [
  [/software engineering/i, "Software Engineering"],
  [/data science|machine learning/i, "Data Science, AI & ML"],
];

const DAY = 86_400_000;

/** "2d" / "3w" / "1mo" / "1y" / "5h" → the date that long before now (null if unreadable). */
export function ageToDate(age: string, now: Date): Date | null {
  const m = age.trim().match(/^(\d+)\s*(h|d|w|mo|y)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const days = { h: n / 24, d: n, w: n * 7, mo: n * 30, y: n * 365 }[m[2]!.toLowerCase() as "h" | "d" | "w" | "mo" | "y"];
  return new Date(now.getTime() - days * DAY);
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");

const text = (html: string) =>
  decode(html.replace(/<\/br>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+/g, " ")
    .trim();

const FLAGS = /🛂|🇺🇸|🔒|🔥|🎓/gu;

export function parseSimplify(markdown: string, now: Date): SourcePosting[] {
  const out: SourcePosting[] = [];
  // Split into "## " sections; keep the ones we want.
  const sections = markdown.split(/^## /m).slice(1);
  for (const section of sections) {
    const heading = section.slice(0, section.indexOf("\n"));
    const category = CATEGORIES.find(([re]) => re.test(heading))?.[1];
    if (!category) continue;
    // The first table is open roles; the one inside <details> is inactive roles.
    const table = section.match(/<table[\s\S]*?<\/table>/i)?.[0];
    if (!table) continue;
    let lastCompany: { name: string; faang: boolean } | null = null;
    for (const row of table.match(/<tr>[\s\S]*?<\/tr>/gi) ?? []) {
      const cells = row.match(/<td[^>]*>[\s\S]*?<\/td>/gi);
      if (!cells || cells.length < 5) continue;
      const [companyCell, roleCell, locationCell, appCell, ageCell] = cells as [string, string, string, string, string];

      const companyText = text(companyCell);
      let company: { name: string; faang: boolean };
      if (companyText === "↳") {
        if (!lastCompany) continue;
        company = lastCompany;
      } else {
        company = { name: companyText.replace(FLAGS, "").trim(), faang: companyText.includes("🔥") };
        lastCompany = company;
      }
      if (!company.name) continue;

      const links = [...appCell.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      const apply = links.find((l) => /alt="Apply"/i.test(l[2]!) || !/simplify\.jobs\/p\//.test(l[1]!));
      if (!apply || appCell.includes("🔒")) continue; // closed
      const simplifyLink = links.find((l) => /simplify\.jobs\/p\//.test(l[1]!))?.[1];
      const url = cleanUrl(decode(apply[1]!));
      if (!/^https?:\/\//i.test(url)) continue; // only web links from a third-party list

      const roleText = text(roleCell);
      const title = roleText.replace(FLAGS, "").replace(/\s+/g, " ").trim();
      const locBody = locationCell.replace(/<summary>[\s\S]*?<\/summary>/i, "");
      const locations = text(locBody)
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const age = text(ageCell);
      const simplifyId = simplifyLink?.match(/simplify\.jobs\/p\/([0-9a-f-]+)/i)?.[1];

      out.push({
        source: "simplify",
        externalId: simplifyId ?? url,
        company: company.name,
        title,
        location: locations.join("; ") || null,
        url,
        postedAt: ageToDate(age, now),
        details: {
          category,
          locations,
          age,
          citizenshipRequired: roleText.includes("🇺🇸"),
          noSponsorship: roleText.includes("🛂"),
          advancedDegree: roleText.includes("🎓"),
          faang: company.faang,
          ...(simplifyLink ? { simplifyUrl: cleanUrl(decode(simplifyLink)) } : {}),
        },
      });
    }
  }
  return out;
}

export async function fetchSimplify(fetchImpl: FetchFn, now: Date): Promise<SourcePosting[]> {
  const md = await getText(fetchImpl, SIMPLIFY_URL);
  const rows = parseSimplify(md, now);
  if (!rows.length) throw new Error("SimplifyJobs list had no readable rows (the page layout may have changed)");
  return rows;
}
