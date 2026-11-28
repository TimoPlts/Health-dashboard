import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Native-app readiness (NATIVE_MIGRATION.md): everything under src/lib is shared with the future iPhone app, so it must
 * stay free of Node APIs, the database driver, server modules, React/Next and network calls. This test fails if a
 * change would make the shared core unportable.
 */
const LIB = path.join(process.cwd(), "src/lib");
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
});
const FORBIDDEN: [RegExp, string][] = [
  [/from\s+["']node:/, "Node built-in"], [/from\s+["'](fs|path|os|crypto|zlib|events|child_process)["']/, "Node built-in"],
  [/better-sqlite3|drizzle-orm/, "database driver"], [/from\s+["']@\/server|from\s+["']\.\.\/\.\.\/server/, "server module"],
  [/from\s+["'](react|next)(\/|["'])/, "UI framework"], [/\bfetch\(/, "network call"], [/process\.env/, "process environment"],
];

describe("shared core portability (src/lib)", () => {
  const list = files(LIB);
  it("has modules to check", () => expect(list.length).toBeGreaterThan(20));
  for (const f of list) {
    it(path.relative(process.cwd(), f).replace(/\\/g, "/"), () => {
      const src = readFileSync(f, "utf8");
      expect(FORBIDDEN.filter(([re]) => re.test(src)).map(([, why]) => why)).toEqual([]);
    });
  }
});
