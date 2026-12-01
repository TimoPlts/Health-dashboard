// Node (tests): Baseline's migrations read from disk. The browser build uses the generated migrations.gen.ts.
import { readFileSync } from "node:fs";
import path from "node:path";
const DIR = path.resolve("src/server/db/migrations");
export const MIGRATIONS = (JSON.parse(readFileSync(path.join(DIR, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] }).entries
  .map((e) => ({ tag: e.tag, sql: readFileSync(path.join(DIR, `${e.tag}.sql`), "utf8") }));
