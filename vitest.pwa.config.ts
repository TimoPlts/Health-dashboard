import { defineConfig, mergeConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import base from "./vitest.config";

/**
 * Windows ↔ PWA parity: Baseline's integration tests, unchanged, against SQLite WASM through the PWA's database
 * client (pwa/engine/db-client.ts) instead of better-sqlite3. `npx vitest run -c vitest.pwa.config.ts`
 * Excluded: tests of Windows-only plumbing (drizzle's file migrator, file backups, runtime folder).
 */
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default mergeConfig(base, defineConfig({
  resolve: { alias: [
    { find: /^@\/server\/db\/client$/, replacement: r("./pwa/engine/db-client.ts") },
    { find: /^\.\.?\/db\/client$/, replacement: r("./pwa/engine/db-client.ts") },
    { find: "#migrations", replacement: r("./pwa/engine/migrations-node.ts") },
  ] },
  test: {
    env: { BASELINE_PWA_PARITY: "1" },
    setupFiles: ["pwa/engine/test-setup.ts"],
    // file-based backup/export/retention/delete and the Windows → iPhone export (it opens a database file)
    exclude: ["**/node_modules/**", "tests/integration/data-protection.test.ts", "tests/integration/iphone-export.test.ts"],
  },
}));
