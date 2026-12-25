/** The connector lists every tool's input as JSON Schema; one unconvertible type breaks the whole list. */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { TOOLS } from "../../src/connector";

describe("connector tool inputs", () => {
  it.each(TOOLS.map((t) => [t.name, t] as const))("%s converts to JSON Schema", (_name, tool) => {
    expect(() => z.toJSONSchema(tool.input, { io: "input" })).not.toThrow();
  });
});
