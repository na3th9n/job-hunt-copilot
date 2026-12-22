/** M5: pasted job links wait in the queue; get_queue hands each one out once, only to its owner. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, makeUser, must, sql, type KeyUser } from "./connector-helpers";

let a: KeyUser, b: KeyUser;
beforeAll(async () => {
  a = await makeUser({ prefix: "queue" });
  b = await makeUser({ prefix: "queue" });
  for (let i = 0; i < 5; i++) {
    await sql`insert into public.queue_items (user_id, kind, payload) values (${a.id}, 'job_link', ${sql.json({ url: `https://jobs.example.com/${i}` })})`;
  }
  await sql`insert into public.queue_items (user_id, kind, payload) values (${b.id}, 'job_link', ${sql.json({ url: "https://jobs.example.com/b" })})`;
});
afterAll(cleanup);

type Q = { items: Array<{ id: string; kind: string; payload: { url: string } }> };

describe("job links in the queue", () => {
  it("each link is handed out once, never more than the limit, only to its owner", async () => {
    const first = await must<Q>(a, "get_queue", { kinds: ["job_link"], limit: 2 });
    expect(first.items).toHaveLength(2);
    const second = await must<Q>(a, "get_queue", { kinds: ["job_link"], limit: 10 });
    expect(second.items).toHaveLength(3);
    const ids = [...first.items, ...second.items].map((i) => i.id);
    expect(new Set(ids).size).toBe(5);
    expect([...first.items, ...second.items].every((i) => i.payload.url.startsWith("https://jobs.example.com/") && !i.payload.url.endsWith("/b"))).toBe(true);
    expect((await must<Q>(a, "get_queue", { kinds: ["job_link"] })).items).toHaveLength(0);
  });

  it("a finished link shows its result; one never finished comes back after a day", async () => {
    const [done, stuck] = (await sql`select id from public.queue_items where user_id = ${a.id} order by created_at limit 2`).map((r) => r.id as string) as [string, string];
    await must(a, "finish_queue_item", { id: done, status: "failed", note: "Page not found" });
    const [row] = await sql`select status, result_note from public.queue_items where id = ${done}`;
    expect(row).toEqual({ status: "failed", result_note: "Page not found" });
    await sql`update public.queue_items set claimed_at = now() - interval '25 hours' where id = ${stuck}`;
    expect((await must<Q>(a, "get_queue", { kinds: ["job_link"] })).items.map((i) => i.id)).toEqual([stuck]);
  });

  it("b sees only b's link and can't finish a's", async () => {
    const r = await must<Q>(b, "get_queue", {});
    expect(r.items.map((i) => i.payload.url)).toEqual(["https://jobs.example.com/b"]);
    const [aItem] = await sql`select id from public.queue_items where user_id = ${a.id} limit 1`;
    await expect(must(b, "finish_queue_item", { id: aItem!.id, status: "done" })).rejects.toThrow(/not found/);
  });
});
