// Migrations SQLite, sans dépendance à expo-sqlite pour pouvoir être testées avec une vraie base V1.

import { DEFAULT_CATEGORIES, derivedCategoryId, V2_CATEGORIES } from './seed';
import { createTableSql, TABLES, toRow, type ColType } from './tables';

export const SCHEMA_VERSION = 2;

type Param = string | number | null;
export interface MigrationDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: Param[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params: Param[]): Promise<T[]>;
}

export async function schemaVersion(db: MigrationDb): Promise<number> {
  const rows = await db.getAllAsync<{ user_version: number }>('PRAGMA user_version', []);
  return rows[0]?.user_version ?? 0;
}

const SQL_TYPE: Record<ColType, string> = { text: 'TEXT', int: 'INTEGER', real: 'REAL', bool: 'INTEGER', json: 'TEXT' };

/** Crée les tables manquantes et ajoute les colonnes manquantes. Ne supprime et ne réécrit jamais rien. */
async function addMissingSchema(db: MigrationDb) {
  for (const t of Object.values(TABLES)) {
    await db.execAsync(createTableSql(t));
    const have = new Set((await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${t.name})`, [])).map((r) => r.name));
    for (const s of Object.values(t.columns)) {
      if (!have.has(s.col)) await db.execAsync(`ALTER TABLE ${t.name} ADD COLUMN ${s.col} ${SQL_TYPE[s.type]}`);
    }
  }
}

async function insertCategory(db: MigrationDb, cat: Record<string, unknown> & { id: string }) {
  const now = new Date().toISOString();
  const row = { ...toRow(TABLES.categories, cat), created_at: now, updated_at: now, deleted_at: null };
  const cols = Object.keys(row);
  await db.runAsync(
    `INSERT OR IGNORE INTO categories (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    cols.map((k) => row[k as keyof typeof row]),
  );
  await db.runAsync('INSERT INTO sync_outbox (table_name, row_id, op, payload, client_ts) VALUES (?, ?, ?, ?, ?)', [
    'categories', cat.id, 'upsert', JSON.stringify(row), now,
  ]);
}

/** Catégories d'une base neuve. */
export async function seedCategories(db: MigrationDb, newId: () => string) {
  for (const cat of DEFAULT_CATEGORIES) await insertCategory(db, { ...cat, id: newId() });
  for (const { suffix: _, ...cat } of V2_CATEGORIES) await insertCategory(db, { ...cat, id: newId() });
}

/** À exécuter dans une transaction : tout passe, ou rien n'est modifié. */
export async function migrate(db: MigrationDb, newId: () => string): Promise<void> {
  const current = await schemaVersion(db);
  if (current >= SCHEMA_VERSION) return;

  await addMissingSchema(db);
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS profile (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sync_outbox (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      table_name TEXT NOT NULL, row_id TEXT NOT NULL, op TEXT NOT NULL, payload TEXT NOT NULL, client_ts TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_state (table_name TEXT PRIMARY KEY NOT NULL, last_pulled_at TEXT);
    CREATE TABLE IF NOT EXISTS local_kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS habit_logs_unique ON habit_logs (habit_id, date);
    CREATE UNIQUE INDEX IF NOT EXISTS reviews_unique ON daily_reviews (date);
    CREATE INDEX IF NOT EXISTS tasks_planned ON tasks (planned_start);
    CREATE INDEX IF NOT EXISTS tasks_series ON tasks (series_id);
    CREATE INDEX IF NOT EXISTS focus_started ON focus_sessions (started_at);
  `);

  if (current < 1) await seedCategories(db, newId);
  else if (current < 2) {
    const cats = await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM categories WHERE deleted_at IS NULL ORDER BY position, id', []);
    for (const { suffix, ...cat } of V2_CATEGORIES) {
      if (cats.some((x) => x.name.trim().toLowerCase() === cat.name.toLowerCase())) continue;
      await insertCategory(db, { ...cat, id: cats[0] ? derivedCategoryId(cats[0].id, suffix) : newId() });
    }
  }
  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}
