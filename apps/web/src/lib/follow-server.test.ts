import { describe, expect, it } from "vitest";
import { followServer } from "./follow-server";

describe("followServer", () => {
  it("takes new values for untouched fields and keeps edited ones", () => {
    const clean = { name: "a", school: "b", list: ["x"] };
    const draft = { ...clean, name: "typed" };
    expect(followServer(draft, clean, { name: "new", school: "new", list: ["x", "y"] })).toEqual({ name: "typed", school: "new", list: ["x", "y"] });
  });

  it("keeps an edited single value and replaces an untouched one", () => {
    expect(followServer("typed", "old", "new")).toBe("typed");
    expect(followServer("old", "old", "new")).toBe("new");
    expect(followServer([1], [1], [2])).toEqual([2]);
  });
});
