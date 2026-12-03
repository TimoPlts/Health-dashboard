import { sql } from "drizzle-orm";
import { blob, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/*
 * Storage layers (see docs/DATA_MODEL.md):
 *   1. raw_pages        — original provider responses, gzip-compressed, never modified.
 *   2. normalized tables — typed, unit-normalized rows that reference the raw page they came from.
 *   3. calculated metrics — computed on read by versioned pure functions (src/lib/metrics).
 *
 * All instants are UTC epoch milliseconds. Where the provider supplies the wearer's UTC offset
 * we store it (seconds) so civil days are computed from the offset that applied at that moment,
 * which keeps DST changes and travel correct.
 */

export const providerConnections = sqliteTable("provider_connections", {
  provider: text("provider", { enum: ["google", "hevy"] }).primaryKey(),
  status: text("status", { enum: ["connected", "reauth_required", "error", "disconnected"] }).notNull(),
  externalUserId: text("external_user_id"),
  scopes: text("scopes"),
  encAccessToken: text("enc_access_token"),
  encRefreshToken: text("enc_refresh_token"),
  accessExpiresAt: integer("access_expires_at"),
  encApiKey: text("enc_api_key"),
  connectedAt: integer("connected_at"),
  lastError: text("last_error"),
  updatedAt: integer("updated_at").notNull(),
});

export const rawPages = sqliteTable(
  "raw_pages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    provider: text("provider").notNull(),
    resource: text("resource").notNull(), // e.g. "heart-rate:list"
    requestKey: text("request_key").notNull(), // canonical request description (no secrets)
    fetchedAt: integer("fetched_at").notNull(),
    httpStatus: integer("http_status").notNull(),
    bodySha256: text("body_sha256").notNull(),
    bodyGz: blob("body_gz", { mode: "buffer" }).notNull(),
  },
  (t) => [uniqueIndex("raw_pages_dedupe").on(t.provider, t.resource, t.bodySha256)],
);

/** Provenance of measurements: which platform/device/app produced them. */
export const sources = sqliteTable(
  "sources",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    provider: text("provider").notNull(),
    key: text("key").notNull(), // stable fingerprint of the fields below
    platform: text("platform"),
    recordingMethod: text("recording_method"),
    deviceFormFactor: text("device_form_factor"),
    deviceManufacturer: text("device_manufacturer"),
    deviceName: text("device_name"),
    appPackage: text("app_package"),
  },
  (t) => [uniqueIndex("sources_key").on(t.provider, t.key)],
);

/** Heart-rate samples — high volume, so a dedicated narrow table. */
export const heartRateSamples = sqliteTable(
  "heart_rate_samples",
  {
    sourceId: integer("source_id").notNull(),
    tMs: integer("t_ms").notNull(),
    utcOffsetS: integer("utc_offset_s"),
    bpm: integer("bpm").notNull(),
    motion: text("motion"), // ACTIVE | SEDENTARY | null
    rawPageId: integer("raw_page_id"),
  },
  (t) => [primaryKey({ columns: [t.sourceId, t.tMs] }), index("hr_t").on(t.tMs)],
);

/**
 * Generic time-series observations: interval data (steps/minute, distance, calories, active zone
 * minutes, …) and sparse samples (HRV, SpO2, weight, …). `variant` disambiguates records that share
 * an interval (e.g. activity level, heart-rate zone). Units are normalized (see docs/DATA_MODEL.md).
 */
export const observations = sqliteTable(
  "observations",
  {
    dataType: text("data_type").notNull(),
    sourceId: integer("source_id").notNull(),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(), // == startMs for point samples
    variant: text("variant").notNull().default(""),
    utcOffsetS: integer("utc_offset_s"),
    value: real("value").notNull(),
    unit: text("unit").notNull(),
    attrs: text("attrs", { mode: "json" }).$type<Record<string, unknown>>(),
    recordName: text("record_name"),
    rawPageId: integer("raw_page_id"),
  },
  (t) => [
    primaryKey({ columns: [t.dataType, t.sourceId, t.startMs, t.endMs, t.variant] }),
    index("obs_type_time").on(t.dataType, t.startMs),
  ],
);

/** Provider-computed daily values (resting HR, daily HRV, SpO2, respiratory rate, skin temp, VO2max…). */
export const dailyMetrics = sqliteTable(
  "daily_metrics",
  {
    metric: text("metric").notNull(),
    date: text("date").notNull(), // civil date YYYY-MM-DD as reported by the provider
    sourceId: integer("source_id").notNull(),
    value: real("value").notNull(),
    unit: text("unit").notNull(),
    attrs: text("attrs", { mode: "json" }).$type<Record<string, unknown>>(),
    rawPageId: integer("raw_page_id"),
  },
  (t) => [primaryKey({ columns: [t.metric, t.date, t.sourceId] })],
);

export const sleepSessions = sqliteTable(
  "sleep_sessions",
  {
    id: text("id").primaryKey(), // provider record name
    sourceId: integer("source_id").notNull(),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    startOffsetS: integer("start_offset_s"),
    endOffsetS: integer("end_offset_s"),
    sleepType: text("sleep_type"), // STAGES | CLASSIC
    isMain: integer("is_main", { mode: "boolean" }),
    isNap: integer("is_nap", { mode: "boolean" }),
    stagesStatus: text("stages_status"),
    summary: text("summary", { mode: "json" }).$type<Record<string, unknown>>(),
    updatedAt: integer("updated_at"),
    rawPageId: integer("raw_page_id"),
  },
  (t) => [index("sleep_end").on(t.endMs)],
);

export const sleepStages = sqliteTable(
  "sleep_stages",
  {
    sessionId: text("session_id").notNull(),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    stage: text("stage").notNull(), // AWAKE | LIGHT | DEEP | REM | ASLEEP | RESTLESS
    isShortAwakening: integer("is_short_awakening", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.startMs, t.isShortAwakening] })],
);

/** Exercise sessions recorded by Google Health (auto-detected or started on device). */
export const exerciseSessions = sqliteTable(
  "exercise_sessions",
  {
    id: text("id").primaryKey(),
    sourceId: integer("source_id").notNull(),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    startOffsetS: integer("start_offset_s"),
    exerciseType: text("exercise_type").notNull(),
    displayName: text("display_name"),
    activeDurationS: real("active_duration_s"),
    metrics: text("metrics", { mode: "json" }).$type<Record<string, unknown>>(),
    rawPageId: integer("raw_page_id"),
  },
  (t) => [index("exercise_start").on(t.startMs)],
);

export const hevyWorkouts = sqliteTable(
  "hevy_workouts",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    routineId: text("routine_id"),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    deletedAt: text("deleted_at"),
    rawPageId: integer("raw_page_id"),
  },
  (t) => [index("hevy_start").on(t.startMs)],
);

export const hevyExercises = sqliteTable(
  "hevy_exercises",
  {
    workoutId: text("workout_id").notNull(),
    idx: integer("idx").notNull(),
    templateId: text("template_id").notNull(),
    title: text("title").notNull(),
    notes: text("notes"),
    supersetId: integer("superset_id"),
  },
  (t) => [primaryKey({ columns: [t.workoutId, t.idx] }), index("hevy_ex_template").on(t.templateId)],
);

export const hevySets = sqliteTable(
  "hevy_sets",
  {
    workoutId: text("workout_id").notNull(),
    exerciseIdx: integer("exercise_idx").notNull(),
    idx: integer("idx").notNull(),
    setType: text("set_type").notNull(), // normal | warmup | dropset | failure
    weightKg: real("weight_kg"),
    reps: real("reps"),
    distanceM: real("distance_m"),
    durationS: real("duration_s"),
    rpe: real("rpe"),
    customMetric: real("custom_metric"),
  },
  (t) => [primaryKey({ columns: [t.workoutId, t.exerciseIdx, t.idx] })],
);

export const hevyExerciseTemplates = sqliteTable("hevy_exercise_templates", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  type: text("type"),
  primaryMuscle: text("primary_muscle"),
  secondaryMuscles: text("secondary_muscles", { mode: "json" }).$type<string[]>(),
  equipment: text("equipment"),
  isCustom: integer("is_custom", { mode: "boolean" }),
});

export const syncState = sqliteTable(
  "sync_state",
  {
    provider: text("provider").notNull(),
    stream: text("stream").notNull(),
    /** Everything strictly before this instant has been fetched at least once. */
    syncedThroughMs: integer("synced_through_ms"),
    /** Earliest instant fetched during backfill. */
    backfilledFromMs: integer("backfilled_from_ms"),
    cursor: text("cursor"),
    lastSuccessAt: integer("last_success_at"),
    lastAttemptAt: integer("last_attempt_at"),
    lastError: text("last_error"),
    rowsTotal: integer("rows_total").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.provider, t.stream] })],
);

export const syncRuns = sqliteTable("sync_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  provider: text("provider").notNull(),
  trigger: text("trigger").notNull(), // manual | scheduled | cli
  startedAt: integer("started_at").notNull(),
  finishedAt: integer("finished_at"),
  status: text("status", { enum: ["running", "success", "partial", "failed", "interrupted"] }).notNull(),
  stats: text("stats", { mode: "json" }).$type<Record<string, unknown>>(),
  error: text("error"),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
  updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
});

/**
 * Layer 3 cache: per-civil-day values computed from normalized data by versioned functions in src/lib/metrics
 * (e.g. all-day TRIMP, minutes per %HRmax zone). Recomputed after every sync for the affected days; safe to drop.
 * Raw and normalized provider data are never modified.
 */
export const derivedDaily = sqliteTable(
  "derived_daily",
  {
    metric: text("metric").notNull(),
    date: text("date").notNull(),
    value: real("value").notNull(),
    version: text("version").notNull(),
    attrs: text("attrs", { mode: "json" }).$type<Record<string, unknown>>(),
    computedAt: integer("computed_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.metric, t.date] }), index("derived_daily_date").on(t.date)],
);

/** Owner decisions to leave a provider exercise session out of Baseline's analytics. Provider data stays untouched. */
export const exerciseExclusions = sqliteTable("exercise_exclusions", {
  sessionId: text("session_id").primaryKey(),
  reason: text("reason"),
  excludedAt: integer("excluded_at").notNull(),
});

/**
 * Owner labels for workouts (name, category, effort 1–10). Keyed by provider session id like exclusions, and written
 * for every session of a grouped workout so the label survives regrouping. Provider data stays untouched.
 */
export const workoutAnnotations = sqliteTable("workout_annotations", {
  sessionId: text("session_id").primaryKey(),
  name: text("name"),
  category: text("category"),
  effort: integer("effort"),
  updatedAt: integer("updated_at").notNull(),
});

/**
 * Habit journal (owner-defined). kind: boolean (stored 1 / 0), number (count or amount, with unit) or scale (1–5).
 * Archived habits keep their entries and can be restored.
 */
export const habits = sqliteTable("habits", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["boolean", "number", "scale"] }).notNull(),
  unit: text("unit"),
  min: real("min"),
  max: real("max"),
  step: real("step"),
  sortOrder: integer("sort_order").notNull().default(0),
  archivedAt: integer("archived_at"),
  createdAt: integer("created_at").notNull(),
});

/** One value per habit per civil day. No row = not logged (never read as "no" or zero). */
export const habitEntries = sqliteTable(
  "habit_entries",
  {
    habitId: text("habit_id").notNull(),
    date: text("date").notNull(),
    value: real("value").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.habitId, t.date] }), index("habit_entries_date").on(t.date)],
);

/**
 * The one weigh-in that represents a day (your "morning weigh-in"), chosen by you or set when you log a morning
 * weight. Points at an observation (start_ms + source_id); provider rows are never modified or deleted. A missing or
 * stale choice falls back to the first morning weigh-in (weight-trend@2).
 */
export const weightDayChoice = sqliteTable("weight_day_choice", {
  date: text("date").primaryKey(),
  tMs: integer("t_ms").notNull(),
  sourceId: integer("source_id").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** Owner-defined weight phases (cutting / maintaining / bulking). Kept after they end, for history. */
export const weightPhases = sqliteTable(
  "weight_phases",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["cut", "maintain", "bulk"] }).notNull(),
    name: text("name").notNull(),
    startDate: text("start_date").notNull(),
    startKg: real("start_kg").notNull(),
    endDate: text("end_date"),
    goalKg: real("goal_kg"),
    /** Optional target rate, kg per week (negative = losing). Shown for comparison only; never prescribed. */
    targetRateKgWeek: real("target_rate_kg_week"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("weight_phases_start").on(t.startDate)],
);

// ---------------------------------------------------------------------------------------------------------------
// Nutrition (0.8.0). Personal data: the food library, diary, recipes and water stay in this database only.

type NutrientJson = { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; satFat: number | null; sugars: number | null; fibre: number | null; salt: number | null };
type ServingJson = { label: string; amount: number };

/**
 * Your food library: custom foods, saved products (from a provider, with your corrections), recipes and saved meals.
 * Values are per 100 g, per 100 ml or per serving (`basis`); a missing value is null. For provider products,
 * `corrected` lists the fields you changed: a provider refresh never overwrites them, and the provider's own record
 * stays unchanged in food_cache.
 */
export const foods = sqliteTable(
  "foods",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["product", "custom", "recipe", "meal"] }).notNull(),
    name: text("name").notNull(),
    brand: text("brand"),
    basis: text("basis", { enum: ["100g", "100ml", "serving"] }).notNull(),
    nutrients: text("nutrients", { mode: "json" }).$type<NutrientJson>().notNull(),
    servings: text("servings", { mode: "json" }).$type<ServingJson[]>().notNull(),
    provider: text("provider"),
    providerCode: text("provider_code"),
    corrected: text("corrected", { mode: "json" }).$type<string[]>().notNull(),
    /** You checked the values against the packaging. */
    verified: integer("verified", { mode: "boolean" }).notNull().default(false),
    energyFromKj: integer("energy_from_kj", { mode: "boolean" }).notNull().default(false),
    imageId: text("image_id"),
    favourite: integer("favourite", { mode: "boolean" }).notNull().default(false),
    /** Recipes: finished weight (g) and number of servings. */
    recipe: text("recipe", { mode: "json" }).$type<{ cookedGrams: number | null; servings: number }>(),
    note: text("note"),
    archivedAt: integer("archived_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("foods_name").on(t.name), index("foods_provider").on(t.provider, t.providerCode)],
);

/**
 * Barcodes that point at a food in your library (several per food are allowed; each barcode belongs to one food).
 * `store_item` rows hold the 7-digit item part of an in-store code (prefix 2), optionally weight-encoded.
 */
export const foodBarcodes = sqliteTable("food_barcodes", {
  code: text("code").primaryKey(),
  foodId: text("food_id").notNull(),
  kind: text("kind", { enum: ["gtin", "store_item"] }).notNull(),
  weightEncoded: integer("weight_encoded", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
}, (t) => [index("food_barcodes_food").on(t.foodId)]);

/** Recipe / saved-meal ingredients with a snapshot of each ingredient's values when it was added. */
export const recipeItems = sqliteTable(
  "recipe_items",
  {
    recipeId: text("recipe_id").notNull(),
    idx: integer("idx").notNull(),
    foodId: text("food_id"),
    name: text("name").notNull(),
    basis: text("basis", { enum: ["100g", "100ml", "serving"] }).notNull(),
    per: text("per", { mode: "json" }).$type<NutrientJson>().notNull(),
    quantity: real("quantity").notNull(),
    unit: text("unit", { enum: ["g", "ml", "serving"] }).notNull(),
    servingLabel: text("serving_label"),
    servingAmount: real("serving_amount"),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.idx] })],
);

/**
 * Provider product records as received (normalised and validated by lib/nutrition/off.ts), and "not found" answers,
 * so a repeated scan needs no network request. Not personal data. Refreshed after 30 days when online.
 */
export const foodCache = sqliteTable(
  "food_cache",
  {
    provider: text("provider").notNull(),
    code: text("code").notNull(),
    status: text("status", { enum: ["found", "not_found"] }).notNull(),
    record: text("record", { mode: "json" }).$type<Record<string, unknown>>(),
    fetchedAt: integer("fetched_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.code] })],
);

/** Product images fetched by the server (the phone never contacts the image host). */
export const foodImages = sqliteTable("food_images", {
  id: text("id").primaryKey(),
  mime: text("mime").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
  sourceUrl: text("source_url").notNull(),
  fetchedAt: integer("fetched_at").notNull(),
});

/**
 * Food diary. Each entry keeps a snapshot of the food's values (`per`, per basis unit) so later edits of the food do
 * not change history. `status` planned = not eaten yet (never counted as intake). Since rc.8 new entries are always
 * eaten; planned rows from earlier versions are kept until you count or delete them. `time_ms` is no longer asked.
 */
export const diaryEntries = sqliteTable(
  "diary_entries",
  {
    id: text("id").primaryKey(),
    date: text("date").notNull(),
    meal: text("meal").notNull(),
    sort: integer("sort").notNull().default(0),
    foodId: text("food_id"),
    kind: text("kind", { enum: ["food", "recipe", "quick"] }).notNull(),
    name: text("name").notNull(),
    brand: text("brand"),
    basis: text("basis", { enum: ["100g", "100ml", "serving"] }).notNull(),
    per: text("per", { mode: "json" }).$type<NutrientJson>().notNull(),
    quantity: real("quantity").notNull(),
    unit: text("unit", { enum: ["g", "ml", "serving"] }).notNull(),
    servingLabel: text("serving_label"),
    servingAmount: real("serving_amount"),
    status: text("status", { enum: ["eaten", "planned"] }).notNull().default("eaten"),
    timeMs: integer("time_ms"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("diary_entries_date").on(t.date), index("diary_entries_food").on(t.foodId)],
);

/** Per-day diary state: you marked the day's log complete (only then it feeds averages and energy balance). */
export const diaryDays = sqliteTable("diary_days", {
  date: text("date").primaryKey(),
  complete: integer("complete", { mode: "boolean" }).notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** Water you logged (ml). Kept separate from food energy. */
export const waterEntries = sqliteTable(
  "water_entries",
  {
    id: text("id").primaryKey(),
    date: text("date").notNull(),
    ml: real("ml").notNull(),
    tMs: integer("t_ms").notNull(),
  },
  (t) => [index("water_entries_date").on(t.date)],
);

// ---------------------------------------------------------------------------------------------------------------
// 0.9.3: generic foods, daily routines, supplements

/** Favourites among the built-in generic foods (`ref:ciqual:<code>`). The reference data itself is never modified. */
export const genericFavourites = sqliteTable("generic_favourites", {
  foodId: text("food_id").primaryKey(),
  createdAt: integer("created_at").notNull(),
});

/**
 * Daily routines: a named full day of food (and supplements) to apply to a date in one action. Items keep a value
 * snapshot, like diary entries, so applying a routine is predictable and editing it never changes logged days.
 * `weekdays`: 0 = Sunday … 6 = Saturday; a weekday belongs to at most one routine.
 */
export const routines = sqliteTable("routines", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  note: text("note"),
  favourite: integer("favourite", { mode: "boolean" }).notNull().default(false),
  weekdays: text("weekdays", { mode: "json" }).$type<number[]>().notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const routineItems = sqliteTable(
  "routine_items",
  {
    routineId: text("routine_id").notNull(),
    idx: integer("idx").notNull(),
    meal: text("meal").notNull(),
    foodId: text("food_id"),
    kind: text("kind", { enum: ["food", "recipe", "quick"] }).notNull(),
    name: text("name").notNull(),
    brand: text("brand"),
    basis: text("basis", { enum: ["100g", "100ml", "serving"] }).notNull(),
    per: text("per", { mode: "json" }).$type<NutrientJson>().notNull(),
    quantity: real("quantity").notNull(),
    unit: text("unit", { enum: ["g", "ml", "serving"] }).notNull(),
    servingLabel: text("serving_label"),
    servingAmount: real("serving_amount"),
  },
  (t) => [primaryKey({ columns: [t.routineId, t.idx] })],
);

export const routineSupplements = sqliteTable(
  "routine_supplements",
  {
    routineId: text("routine_id").notNull(),
    supplementId: text("supplement_id").notNull(),
    idx: integer("idx").notNull(),
  },
  (t) => [primaryKey({ columns: [t.routineId, t.supplementId] })],
);

/**
 * Each time a routine is applied to a date: which diary entries and supplement plans it created and which planned
 * entries it replaced (kept as rows, so undo can restore them). Prevents applying the same routine twice by accident.
 */
export const routineApplications = sqliteTable(
  "routine_applications",
  {
    id: text("id").primaryKey(),
    routineId: text("routine_id").notNull(),
    routineName: text("routine_name").notNull(),
    date: text("date").notNull(),
    status: text("status", { enum: ["eaten", "planned"] }).notNull(),
    mode: text("mode", { enum: ["append", "replace"] }).notNull(),
    entryIds: text("entry_ids", { mode: "json" }).$type<string[]>().notNull(),
    replaced: text("replaced", { mode: "json" }).$type<Record<string, unknown>[]>().notNull(),
    supplementIds: text("supplement_ids", { mode: "json" }).$type<string[]>().notNull(),
    appliedAt: integer("applied_at").notNull(),
    undoneAt: integer("undone_at"),
  },
  (t) => [index("routine_applications_date").on(t.date)],
);

/**
 * Your supplements. Dose and unit are yours; Baseline never suggests a supplement or a dose. `weekdays` schedules it
 * (empty = only when a routine or you add it). Optional nutrients per dose count towards intake only when
 * `countNutrients` is on (avoids double counting a product that is also in the food diary); unknown stays null.
 */
export const supplements = sqliteTable("supplements", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  brand: text("brand"),
  dose: real("dose").notNull(),
  unit: text("unit").notNull(),
  timeOfDay: text("time_of_day", { enum: ["morning", "midday", "evening", "night"] }),
  note: text("note"),
  weekdays: text("weekdays", { mode: "json" }).$type<number[]>().notNull(),
  nutrients: text("nutrients", { mode: "json" }).$type<NutrientJson>(),
  countNutrients: integer("count_nutrients", { mode: "boolean" }).notNull().default(false),
  sort: integer("sort").notNull().default(0),
  archivedAt: integer("archived_at"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** What happened on a day: taken (with the actual dose) or skipped. No row = not recorded (planned if scheduled). */
export const supplementLogs = sqliteTable(
  "supplement_logs",
  {
    id: text("id").primaryKey(),
    supplementId: text("supplement_id").notNull(),
    date: text("date").notNull(),
    status: text("status", { enum: ["taken", "skipped"] }).notNull(),
    dose: real("dose"),
    unit: text("unit"),
    tMs: integer("t_ms"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [uniqueIndex("supplement_logs_day").on(t.supplementId, t.date), index("supplement_logs_date").on(t.date)],
);

/** Supplements planned for a specific date beyond their weekday schedule (from an applied routine). */
export const supplementPlans = sqliteTable(
  "supplement_plans",
  {
    date: text("date").notNull(),
    supplementId: text("supplement_id").notNull(),
    applicationId: text("application_id"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.date, t.supplementId] })],
);
