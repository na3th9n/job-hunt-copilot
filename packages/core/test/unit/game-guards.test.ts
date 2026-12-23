/** M10 hard rules: the game adds no send/apply tool to the connector and makes no AI or network call. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TOOLS } from "../../src/connector/registry";

const root = path.resolve(__dirname, "../../../..");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}
const gameFiles = [...files(path.join(root, "packages/core/src/game")), ...files(path.join(root, "apps/web/src/app/(app)/play"))].filter((f) => /\.(ts|tsx)$/.test(f));

describe("Office Tower guards", () => {
  it("the connector has no send, apply or game tool", () => {
    const bad = TOOLS.map((t) => t.name).filter((n) => /send|apply|game|play/i.test(n));
    expect(bad).toEqual([]);
  });
  it("game code never calls an AI API, the network or an email service", () => {
    expect(gameFiles.length).toBeGreaterThan(5);
    for (const f of gameFiles) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/anthropic|openai|gemini|resend|\bfetch\(|XMLHttpRequest|api[_-]?key/i);
    }
  });
  it("only the sprites module draws art (rules never import it)", () => {
    for (const f of files(path.join(root, "packages/core/src/game"))) expect(readFileSync(f, "utf8")).not.toMatch(/sprites/);
  });
});
