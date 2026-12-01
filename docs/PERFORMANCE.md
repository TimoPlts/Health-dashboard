# Performance (v0.9.2)

_2026-11-30. All measurements on FICTIONAL stress databases, never on real health data. "Before" = v0.9.1 code
(commit 61e4246, which only adds the measuring tools), "after" = v0.9.2. Same machine, same databases, runs one at a
time on an otherwise idle PC (Windows 11, Node 22). Tools and how to rerun: [TESTING](TESTING.md#performance-tools-092)._

## Method
- **Data.** `SEED_STRESS=1` extends the demo generator: health, sleep, training, weight, journal and nutrition
  for the whole span, heart rate every **3 s** (denser than a typical wearable, on purpose), 1,512 foods.

  | Database | Heart-rate samples | Observations | Daily values | Diary entries | File |
  |---|---|---|---|---|---|
  | 30 days | 0.87 M | 35 k | 635 | 208 | 60 MB |
  | 90 days | 2.6 M | 105 k | 1,903 | 630 | 180 MB |
  | 1 year | 10.7 M | 427 k | 7,718 | 2,575 | 733 MB |
  | 3 years | 32.2 M | 1.28 M | 23,152 | 7,747 | 2.2 GB |

- **Server:** the production build (`next start`) on a copy of the database, isolated temporary home, throwaway
  secrets, scheduler off, **all outbound connections refused** (Open Food Facts and Google are never contacted).
- **Read models:** every page's data function called directly, 5 warm runs (median), SQL statements counted.
- **HTTP:** 29 pages, 7 runs each (median), plus food search, barcode lookup and diary logging.
- **Browser:** Chromium with an iPhone 15 Pro profile and 4× CPU throttling: page load, tab switches, chart scrubbing.
- **Identity:** every optimisation was checked to return exactly the same data (below).

## Results

### Page render on the server (HTTP, warm median, ms)

| Page | 30 d | 90 d | 1 year | 3 years |
|---|---|---|---|---|
| Today | 49 → 52 | 73 → 59 | 98 → 66 | **180 → 83** |
| Health | 52 → 36 | 123 → 43 | 126 → 44 | **167 → 45** |
| Sleep | 38 → 38 | 48 → 41 | 68 → 40 | **140 → 41** |
| Timeline | 58 → 65 | 59 → 59 | 145 → 92 | 254 → 166 |
| Training | 52 → 53 | 53 → 55 | 66 → 56 | 73 → 57 |
| Nutrition diary | 16 → 16 | 18 → 18 | 23 → 23 | 36 → 30 |
| Progress / Weight / History | 25 / 14 / 10 → 23 / 12 / 9 | ≈ same | ≈ same | 41 / 19 / 19 → 39 / 21 / 20 |
| **All 29 pages, sum** | 785 → 755 | 979 → 910 | 1,346 → 1,130 | **1,897 → 1,402 (−26 %)** |

Differences of a few ms are noise. The gains grow with history: before, Today, Health and Sleep scaled with the
amount of data; after, they are flat from 90 days to 3 years.

### Read models (warm median, ms; SQL statements)

| Read model | 90 d | 3 years | Statements |
|---|---|---|---|
| Today | 49 → 39 | 139 → 57 | 116 |
| Sleep | 23 → 18 | 95 → 15 | 38 |
| Health index | 116 → 23 | 98 → 24 | 458–488 → **104** |
| Health monitor | 10 → 6 | 11 → 6 | 103–133 → **14** |
| All read models, sum | 534 → 448 | 890 → 626 | |

Cold (first request after start), all models: 1,018 → 712 ms at 3 years.

### Sync and background work

| | Before | After |
|---|---|---|
| Writing heart rate (576 k rows, one day per batch) | 54 s, memory 148 MB → **3.3 GB** | **2.9 s**, 146 → 218 MB |
| Writing heart rate (30 days at 15 s, 173 k rows) | 17 s, → 1.1 GB | 0.8 s, → 182 MB |
| "Which days need derived values" after each sync, 1 year | 1.4 s | 2 ms |
| same, 3 years | 4.6 s (server blocked) | 4 ms |
| same, nothing derived yet (backfill), 3 years | 4.9 s | 28 ms |
| Generating the 1-year stress database | did not finish (60 GB committed memory) | 108 s |

The write path was the most important finding. Drizzle prepares a new SQLite statement for every insert, and each
one keeps native memory until V8 collects its small JavaScript wrapper, which rarely happens. A long Google
heart-rate backfill could therefore grow the server's memory by gigabytes. It now reuses one prepared statement
per row shape.

### Unchanged (measured, no action needed)
- **Startup:** 1.4–1.7 s to the first answer at every size. **Server memory** after the run: 290–400 MB.
- **Food search, barcode lookup (library), diary quick-log:** 5–8 ms at every size. Search does not slow down
  with 1,500 custom foods or 3 years of diary.
- **Client JavaScript:** 518.3 → 518.5 KB gzip in total, about 190–225 KB per page. The barcode decoder (ZXing)
  is already loaded only when the scanner opens.
- **Charts:** scrubbing the 1-year HRV, all-time weight and timeline charts stays at 16.6 ms per frame (60 fps) on
  the throttled iPhone profile, at every size.
- **Browser page load** (throttled): 170–470 ms. **Tab switch:** 0.4–0.6 s. These are single samples and vary
  by ±30 %; no consistent difference between before and after.

## What changed (each with proof of identical results)

| Change | Proof |
|---|---|
| Sync upserts reuse prepared statements (heart rate, observations, daily values) | `tests/integration/store-upsert.test.ts`: identical tables vs. the previous Drizzle upserts, incl. omitted fields, NULL and JSON; a deliberate semantic change makes it fail |
| Post-sync derive check uses the index instead of scanning all heart rate | `tests/integration/derive-dates.test.ts` (midnight, DST, foreign and missing offsets); `scripts/perf/derive-dates-check.ts`: identical at all 4 sizes |
| Health index: latest value from 14 days, 90-day query only if none | snapshot identity |
| Sleep-time vitals: one query instead of one per night | snapshot identity |
| Sleep nights loaded once per page render (React `cache`) | snapshot identity; rendered HTML identical |
| Earliest-date lookup uses the indexes | `tests/integration/derive-dates.test.ts` |

**Snapshot identity:** `scripts/perf/snapshot.ts` writes the complete output of all 27 read models; before and
after are identical on the 30-day, 90-day, 1-year and 3-year databases. The only difference is the Health index's
`days` field, which nothing used and which was removed. The rendered HTML of nine pages on the demo database is
also identical, apart from the intended Journal links on Today.

## Food search (0.9.3)

`scripts/perf/search-bench.ts` on a fictional 1-year database (1,512 personal foods, 2,575 diary entries, plus the
359 generic foods), heap capped at 2 GB, 15 runs per query, each query in its own process. Server-side time of the
whole local search (usage, library, generic foods, ranking):

| Query | Median | p95 | Results |
|---|---|---|---|
| `kip` | 14 ms | 21 ms | 14 |
| `kipfilet gebakken` | 24 ms | 31 ms | 1 |
| `chicken breast` (English) | 20 ms | 27 ms | 5 |
| `filet de poulet` (French) | 25 ms | 30 ms | 5 |
| `rijst gekookt` | 24 ms | 30 ms | 6 |
| `brocolli` (typo) | 24 ms | 33 ms | 3 |
| `yoghurt` · `oat` · `fictional apple` | 19 · 14 · 23 ms | 27 · 21 · 31 ms | 30 each |
| `havermout` · `skyr` | 19 · 24 ms | 26 · 33 ms | 2 each |
| barcode | 0.6 ms | 1.5 ms | — |

Peak memory 385 MB (whole process). The typing debounce is 180 ms, so search never holds up typing. **Measurement
note:** this PC slows a busy background process 5–7× after about 3 seconds, which a plain arithmetic loop reproduces;
one long run therefore showed about 110 ms for later queries. That is the machine, not the search, hence one process
per query. While investigating, the per-candidate cache was rekeyed by text: it was keyed by object and never hit.

## Known limits (not changed in this release)
- **Timeline** still grows with history (166 ms at 3 years): its interval query bounds the index on one side only.
  An exact fix needs a new index on `(data_type, end_ms)`, i.e. a migration and extra write cost on every sync.
  Not worth it for a secondary page at this size. Revisit if real data shows it.
- **Nutrition trends** read every diary entry: about 40 ms at 3 years. Fine for now.
- The 3-second heart-rate density is a deliberate worst case. Real data is lighter.
- Measured on a desktop PC. The iPhone profile throttles the CPU but is not a real device.
