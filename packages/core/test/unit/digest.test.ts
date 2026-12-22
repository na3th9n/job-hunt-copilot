/** The morning digest email: rendering, the Resend sender, dates. No database, no real email. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { appUrl, localDate, renderDigest, resendSender, type DigestItem } from "../../src/maintenance/digest";

const item = (over: Partial<DigestItem> = {}): DigestItem => ({
  kind: "new_leads",
  title: "2 new top-priority leads",
  body: "Acme: Software Engineer (Toronto)\n  Why: React + Node stack",
  link: "/leads",
  createdAt: new Date("2026-12-21T11:00:00Z"),
  ...over,
});

describe("renderDigest", () => {
  const opts = { to: "user@test.local", date: "2026-12-21", appUrl: "https://app.example.test", key: "k1" };

  it("lists every item with absolute links, in HTML and text", () => {
    const e = renderDigest([item(), item({ kind: "no_run", title: "No run arrived", body: null, link: "/runs" })], opts);
    expect(e.to).toBe("user@test.local");
    expect(e.subject).toBe("Job Hunt: 2 updates for 2026-12-21");
    for (const part of [e.text, e.html]) {
      expect(part).toContain("2 new top-priority leads");
      expect(part).toContain("No run arrived");
      expect(part).toContain("https://app.example.test/leads");
      expect(part).toContain("https://app.example.test/runs");
    }
    expect(e.text).toContain("Why: React + Node stack");
    expect(e.idempotencyKey).toBe("k1");
  });

  it("uses the item's title as the subject when there's only one", () => {
    expect(renderDigest([item({ title: "Follow up with Sam at Acme" })], opts).subject).toBe("Job Hunt: Follow up with Sam at Acme");
  });

  it("keeps a one-item subject on one line", () => {
    expect(renderDigest([item({ title: "Follow up\nwith Sam" })], opts).subject).toBe("Job Hunt: Follow up with Sam");
  });

  it("escapes HTML in titles and bodies", () => {
    const e = renderDigest([item({ title: "<script>x</script>", body: "a & b" })], opts);
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
    expect(e.html).toContain("a &amp; b");
  });

  it("keeps outside links as they are", () => {
    expect(renderDigest([item({ link: "https://jobs.example.com/1" })], opts).text).toContain("https://jobs.example.com/1");
  });
});

describe("resendSender", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is null when Resend isn't configured", () => {
    expect(resendSender({})).toBeNull();
    expect(resendSender({ RESEND_API_KEY: "re_x" })).toBeNull();
  });

  it("posts to Resend with the key, sender and an idempotency key", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const send = resendSender({ RESEND_API_KEY: "re_test", DIGEST_FROM: "Job Hunt <digest@example.test>" })!;
    const res = await send({ to: "u@test.local", subject: "s", html: "<p>h</p>", text: "t", idempotencyKey: "idem" });
    expect(res).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test");
    expect(headers["Idempotency-Key"]).toBe("idem");
    expect(JSON.parse(init.body as string)).toMatchObject({ from: "Job Hunt <digest@example.test>", to: ["u@test.local"], subject: "s" });
  });

  it("reports a failure instead of throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad", { status: 422 })));
    const send = resendSender({ RESEND_API_KEY: "re_test", DIGEST_FROM: "a@b.test" })!;
    const res = await send({ to: "u@test.local", subject: "s", html: "", text: "", idempotencyKey: "i" });
    expect(res.ok).toBe(false);
  });
});

describe("helpers", () => {
  it("localDate uses the time zone", () => {
    // 03:00 UTC on the 22nd is still the 21st in Toronto.
    expect(localDate(new Date("2026-12-22T03:00:00Z"), "America/Toronto")).toBe("2026-12-21");
    expect(localDate(new Date("2026-12-22T03:00:00Z"), "UTC")).toBe("2026-12-22");
  });
  it("appUrl defaults to the live app and drops a trailing slash", () => {
    expect(appUrl({})).toBe("https://job-hunt-copilot-theta.vercel.app");
    expect(appUrl({ NEXT_PUBLIC_APP_URL: "http://localhost:3000/" })).toBe("http://localhost:3000");
  });
});
