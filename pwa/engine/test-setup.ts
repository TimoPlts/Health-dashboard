// Parity tests: initialise SQLite WASM before any test opens a database (vitest.pwa.config.ts).
import { initSqlite } from "./db-client";
await initSqlite();
