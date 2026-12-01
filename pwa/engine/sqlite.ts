/**
 * A `better-sqlite3`-compatible facade over the official SQLite WASM build (oo1 API), so Drizzle's better-sqlite3
 * driver and Baseline's server code run unchanged in the browser's database worker. Synchronous, like the original:
 * in a worker, SQLite WASM on OPFS (opfs-sahpool) is synchronous too.
 *
 * Implemented: prepare → run / get / all / iterate / raw(), exec, pragma, transaction (deferred / immediate /
 * exclusive, nested via savepoints), close, `open`, `inTransaction`. Unsupported calls throw (nothing is silently
 * ignored). Values: numbers stay numbers (integers beyond 2^53 are not used by Baseline), blobs are Uint8Array.
 */
import type { Database as WasmDb, PreparedStatement, SqlValue, BindableValue } from "@sqlite.org/sqlite-wasm";

type Params = unknown[];
const norm = (v: unknown): BindableValue => {
  if (v === undefined) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Date) return v.getTime();
  if (typeof v === "bigint") return Number(v);
  return v as BindableValue;
};
/** better-sqlite3 accepts `run(a, b)`, `run([a, b])` and `run({ name: value })`. */
function bindArgs(args: Params): BindableValue[] | Record<string, BindableValue> | undefined {
  if (args.length === 0) return undefined;
  if (args.length === 1 && Array.isArray(args[0])) return (args[0] as unknown[]).map(norm);
  if (args.length === 1 && args[0] !== null && typeof args[0] === "object" && !(args[0] instanceof Uint8Array) && !(args[0] instanceof Date)) {
    return Object.fromEntries(Object.entries(args[0] as Record<string, unknown>).map(([k, v]) => [/^[:@$]/.test(k) ? k : `:${k}`, norm(v)]));
  }
  return args.map(norm);
}

export class Statement {
  private rawMode = false;
  private pluckMode = false;
  constructor(private readonly db: Database, readonly source: string) {}
  raw(on = true) { this.rawMode = on; return this; }
  pluck(on = true) { this.pluckMode = on; return this; }

  private withStmt<T>(args: Params, f: (s: PreparedStatement) => T): T {
    const s = this.db.cached(this.source);
    try {
      const b = bindArgs(args);
      if (b !== undefined) s.bind(b);
      return f(s);
    } finally { s.reset(true); this.db.release(this.source, s); }
  }
  private row(s: PreparedStatement): unknown {
    if (this.pluckMode) return s.get(0);
    if (this.rawMode) return s.get([]);
    return s.get({});
  }
  run(...args: Params) {
    this.withStmt(args, (s) => { s.stepReset(); });
    return { changes: this.db.wasm.changes(), lastInsertRowid: Number(this.db.wasm.selectValue("SELECT last_insert_rowid()") ?? 0) };
  }
  get(...args: Params): unknown {
    return this.withStmt(args, (s) => (s.step() ? this.row(s) : undefined));
  }
  all(...args: Params): unknown[] {
    return this.withStmt(args, (s) => { const out: unknown[] = []; while (s.step()) out.push(this.row(s)); return out; });
  }
  /** Rows one at a time (the statement stays open until the iteration ends). */
  *iterate(...args: Params): IterableIterator<unknown> {
    const s = this.db.wasm.prepare(this.source);
    try {
      const b = bindArgs(args);
      if (b !== undefined) s.bind(b);
      while (s.step()) yield this.row(s);
    } finally { s.finalize(); }
  }
}

type TxFn<A extends unknown[], R> = ((...a: A) => R) & { deferred: (...a: A) => R; immediate: (...a: A) => R; exclusive: (...a: A) => R };

export class Database {
  open = true;
  private depth = 0;
  /** Compiled statements by SQL text (bounded). A statement in use is taken out, so re-entrant use compiles anew. */
  private cache = new Map<string, PreparedStatement>();
  constructor(readonly wasm: WasmDb) {}
  cached(sql: string): PreparedStatement {
    const s = this.cache.get(sql);
    if (s) { this.cache.delete(sql); return s; }
    return this.wasm.prepare(sql);
  }
  release(sql: string, s: PreparedStatement) {
    if (this.cache.has(sql) || !this.open) { s.finalize(); return; }
    this.cache.set(sql, s);
    if (this.cache.size > 200) { const [k, old] = this.cache.entries().next().value!; this.cache.delete(k); old.finalize(); }
  }
  get inTransaction() { return this.depth > 0; }
  prepare(sql: string) { return new Statement(this, sql); }
  exec(sql: string) { this.wasm.exec(sql); return this; }
  /** `pragma("x = y")` and `pragma("x", { simple: true })`. */
  pragma(source: string, opts: { simple?: boolean } = {}): unknown {
    const rows = this.wasm.selectObjects(`PRAGMA ${source}`) as Record<string, SqlValue>[];
    if (opts.simple) { const r = rows[0]; return r ? Object.values(r)[0] : undefined; }
    return rows;
  }
  transaction<A extends unknown[], R>(fn: (...a: A) => R): TxFn<A, R> {
    const make = (begin: string) => (...a: A): R => {
      const nested = this.depth > 0;
      const sp = `bl_sp_${this.depth}`;
      this.wasm.exec(nested ? `SAVEPOINT ${sp}` : begin);
      this.depth++;
      try {
        const r = fn(...a);
        this.depth--;
        this.wasm.exec(nested ? `RELEASE ${sp}` : "COMMIT");
        return r;
      } catch (e) {
        this.depth--;
        this.wasm.exec(nested ? `ROLLBACK TO ${sp}; RELEASE ${sp}` : "ROLLBACK");
        throw e;
      }
    };
    const f = make("BEGIN") as TxFn<A, R>;
    f.deferred = make("BEGIN DEFERRED"); f.immediate = make("BEGIN IMMEDIATE"); f.exclusive = make("BEGIN EXCLUSIVE");
    return f;
  }
  backup(): never { throw new Error("backup(): use the PWA's encrypted backup (pwa/engine/backup)"); }
  close() {
    if (!this.open) return;
    for (const s of this.cache.values()) s.finalize();
    this.cache.clear();
    this.wasm.close(); this.open = false;
  }
}
