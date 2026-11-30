/** Prints row counts per table of a SQLite file (structure only, no values). Usage: tsx scripts/perf/table-counts.ts <db> */
import Database from "better-sqlite3";

const db = new Database(process.argv[2]!, { readonly: true, fileMustExist: true });
const tables = (db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name").all() as { name: string }[]).map((r) => r.name);
for (const t of tables) console.log(`${t}\t${(db.prepare(`select count(*) as n from "${t}"`).get() as { n: number }).n}`);
