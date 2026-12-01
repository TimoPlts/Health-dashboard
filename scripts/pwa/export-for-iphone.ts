/**
 * Encrypted migration file for the Baseline PWA on iPhone (feasibility): npm run pwa:export-iphone [-- --full]
 * Reads your Baseline database (BASELINE_HOME, never the repo), writes
 * <BASELINE_HOME>\exports\baseline-iphone-<date>.baseline-backup. The passphrase is typed into a hidden prompt (never an
 * argument). Move the file to the iPhone yourself (cable, AirDrop, USB stick), not through a cloud service, and open
 * it in the PWA: card 9 → Restore a backup. Details: src/server/data/iphone-export.ts.
 */
import path from "node:path";
import { writeFileSync } from "node:fs";
import { ensureSafeDir, runtimePaths } from "../../src/server/runtime-home";
import { buildIphoneExport } from "../../src/server/data/iphone-export";
import { MIN_PASSPHRASE } from "../../src/lib/backup-crypto";

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error("Run this in an interactive terminal (PowerShell)."));
    process.stdout.write(question);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") { stdin.setRawMode(false); stdin.pause(); stdin.off("data", onData); process.stdout.write("\n"); return resolve(value); }
        if (ch === "\u0003") { process.stdout.write("\n"); process.exit(130); }
        if (ch === "\u0008" || ch === "\u007f") { value = value.slice(0, -1); continue; }
        if (ch >= " ") value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const p = runtimePaths();
const full = process.argv.includes("--full");
let pass = "";
for (;;) {
  pass = await promptHidden(`Passphrase for the migration file (min ${MIN_PASSPHRASE} characters, hidden): `);
  if (pass.length < MIN_PASSPHRASE) { console.log("Too short."); continue; }
  if ((await promptHidden("Repeat: ")) !== pass) { console.log("Did not match."); continue; }
  break;
}
const work = ensureSafeDir(path.join(p.home, "tmp"));
const out = ensureSafeDir(p.exports);
const r = await buildIphoneExport(p.database, work, pass, { full });
const file = path.join(out, `baseline-iphone-${new Date().toISOString().slice(0, 10)}.baseline-backup`);
writeFileSync(file, r.file, { mode: 0o600 });
console.log(`Written ${file} (${(r.file.length / 1e6).toFixed(1)} MB encrypted; ${r.tables} tables${full ? "" : "; Google raw data and heart-rate samples left out, they can be synced again"}).`);
console.log(Object.entries(r.rows).map(([k, v]) => `  ${k}: ${v}`).join("\n"));
