import * as Crypto from 'expo-crypto';
import * as SQLite from 'expo-sqlite';

import { DEFAULT_CATEGORIES } from './seed';
import { createTableSql, fromRow, TABLES, toRow, type TableKey, type TableSpec } from './tables';

export const DB_NAME = 'lifeos.db';
const SCHEMA_VERSION = 1;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Ouvre la base (une seule fois) et applique les migrations. */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME, { enableChangeListener: true });
      await migrate(db);
      return db;
    })();
  }
  return dbPromise;
}

async function migrate(db: SQLite.SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= SCHEMA_VERSION) return;

  await db.withTransactionAsync(async () => {
    if (current < 1) {
      for (const t of Object.values(TABLES)) await db.execAsync(createTableSql(t));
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
        CREATE INDEX IF NOT EXISTS focus_started ON focus_sessions (started_at);
      `);
      const now = new Date().toISOString();
      for (const cat of DEFAULT_CATEGORIES) {
        await insertRow(db, TABLES.categories, { ...cat, id: Crypto.randomUUID() }, now);
      }
    }
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}

async function insertRow(db: SQLite.SQLiteDatabase, t: TableSpec, obj: Record<string, unknown>, now: string) {
  const row = { ...toRow(t, obj), created_at: (obj.createdAt as string) ?? now, updated_at: now, deleted_at: null };
  const cols = Object.keys(row);
  await db.runAsync(
    `INSERT INTO ${t.name} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
     ON CONFLICT(id) DO UPDATE SET ${cols.filter((k) => k !== 'id' && k !== 'created_at').map((k) => `${k}=excluded.${k}`).join(',')}`,
    cols.map((k) => row[k as keyof typeof row]),
  );
  await db.runAsync(
    'INSERT INTO sync_outbox (table_name, row_id, op, payload, client_ts) VALUES (?, ?, ?, ?, ?)',
    [t.name, String(obj.id), 'upsert', JSON.stringify(row), now],
  );
}

export const newId = () => Crypto.randomUUID();

// ---------- API générique utilisée par les repositories ----------

/** Crée ou met à jour une ligne (et l'ajoute à l'outbox de synchronisation, dans la même transaction). */
export async function upsert<K extends TableKey>(key: K, obj: Record<string, unknown> & { id: string }): Promise<void> {
  const db = await getDb();
  const t = TABLES[key];
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<Record<string, unknown>>(`SELECT * FROM ${t.name} WHERE id = ?`, [obj.id]);
    const merged = existing ? { ...fromRow<Record<string, unknown>>(t, existing), ...obj, createdAt: existing.created_at } : obj;
    await insertRow(db, t, merged, now);
  });
}

/** Mise à jour partielle d'une ligne existante. */
export async function patch<K extends TableKey>(key: K, id: string, changes: Record<string, unknown>): Promise<void> {
  await upsert(key, { ...changes, id });
}

/** Suppression logique (propagée par la synchronisation). */
export async function softDelete(key: TableKey, id: string): Promise<void> {
  const db = await getDb();
  const t = TABLES[key];
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(`UPDATE ${t.name} SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, id]);
    await db.runAsync(
      'INSERT INTO sync_outbox (table_name, row_id, op, payload, client_ts) VALUES (?, ?, ?, ?, ?)',
      [t.name, id, 'delete', JSON.stringify({ id, deleted_at: now }), now],
    );
  });
}

/** Lecture typée : `where` est une clause SQL sur les colonnes Postgres (snake_case). */
export async function select<T>(key: TableKey, where = '1=1', params: (string | number | null)[] = [], orderBy?: string): Promise<T[]> {
  const db = await getDb();
  const t = TABLES[key];
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT * FROM ${t.name} WHERE deleted_at IS NULL AND (${where})${orderBy ? ` ORDER BY ${orderBy}` : ''}`,
    params,
  );
  return rows.map((r) => fromRow<T>(t, r));
}

export async function selectOne<T>(key: TableKey, id: string): Promise<T | null> {
  const rows = await select<T>(key, 'id = ?', [id]);
  return rows[0] ?? null;
}

// ---------- profil (clé / valeur) ----------

export async function getProfileValues(): Promise<Record<string, string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM profile');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function setProfileValue(key: string, value: string): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO profile (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      [key, value, now],
    );
    await db.runAsync(
      'INSERT INTO sync_outbox (table_name, row_id, op, payload, client_ts) VALUES (?, ?, ?, ?, ?)',
      ['profiles', key, 'profile', JSON.stringify({ [key]: value }), now],
    );
  });
}

/** Stockage propre à l'appareil, jamais synchronisé (ex. session focus en cours). */
export async function getLocal(key: string): Promise<string | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM local_kv WHERE key = ?', [key]);
  return r?.value ?? null;
}

export async function setLocal(key: string, value: string | null): Promise<void> {
  const db = await getDb();
  if (value === null) await db.runAsync('DELETE FROM local_kv WHERE key = ?', [key]);
  else await db.runAsync('INSERT INTO local_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
}

export async function pendingSyncCount(): Promise<number> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sync_outbox');
  return r?.n ?? 0;
}

/** Efface toutes les données locales (déconnexion / suppression de compte). */
export async function wipeLocalData(reseed = true): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const t of Object.values(TABLES)) await db.runAsync(`DELETE FROM ${t.name}`);
    await db.runAsync('DELETE FROM profile');
    await db.runAsync('DELETE FROM sync_outbox');
    await db.runAsync('DELETE FROM sync_state');
    await db.runAsync("DELETE FROM local_kv WHERE key <> 'offlineMode'");
    if (reseed) {
      const now = new Date().toISOString();
      for (const cat of DEFAULT_CATEGORIES) await insertRow(db, TABLES.categories, { ...cat, id: newId() }, now);
    }
  });
}

/** Export complet (JSON) de toutes les données de l'utilisateur. */
export async function exportAll(): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const key of Object.keys(TABLES) as TableKey[]) out[TABLES[key].name] = await select(key);
  out.profile = [await getProfileValues()];
  return out;
}

// ---------- primitives de synchronisation (utilisées par src/sync/engine.ts) ----------

export interface OutboxRow {
  seq: number;
  table_name: string;
  row_id: string;
}

export async function readOutbox(limit = 1000): Promise<OutboxRow[]> {
  const db = await getDb();
  return db.getAllAsync<OutboxRow>('SELECT seq, table_name, row_id FROM sync_outbox ORDER BY seq LIMIT ?', [limit]);
}

/** Retire de l'outbox les entrées envoyées (jusqu'à `maxSeq` : une modification plus récente reste en attente). */
export async function clearOutbox(tableName: string, rowIds: string[], maxSeq: number): Promise<void> {
  if (!rowIds.length) return;
  const db = await getDb();
  for (let i = 0; i < rowIds.length; i += 400) {
    const chunk = rowIds.slice(i, i + 400);
    await db.runAsync(
      `DELETE FROM sync_outbox WHERE table_name = ? AND seq <= ? AND row_id IN (${chunk.map(() => '?').join(',')})`,
      [tableName, maxSeq, ...chunk],
    );
  }
}

/** Lignes brutes (y compris supprimées logiquement) à envoyer. */
export async function rawRows(key: TableKey, ids: string[]): Promise<Record<string, unknown>[]> {
  const db = await getDb();
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400);
    out.push(...(await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${TABLES[key].name} WHERE id IN (${chunk.map(() => '?').join(',')})`, chunk)));
  }
  return out;
}

const UNIQUE_LOCAL: Partial<Record<TableKey, string[]>> = { habitLogs: ['habit_id', 'date'], reviews: ['date'] };

/**
 * Applique des lignes venues du serveur, SANS passer par l'outbox.
 * Une ligne modifiée localement et pas encore envoyée garde la version locale (elle sera envoyée ensuite).
 */
export async function applyRemoteRows(key: TableKey, rows: Record<string, unknown>[]): Promise<number> {
  if (!rows.length) return 0;
  const db = await getDb();
  const t = TABLES[key];
  let applied = 0;
  await db.withTransactionAsync(async () => {
    const pending = new Set(
      (await db.getAllAsync<{ row_id: string }>('SELECT DISTINCT row_id FROM sync_outbox WHERE table_name = ?', [t.name])).map((r) => r.row_id),
    );
    for (const row of rows) {
      if (pending.has(String(row.id))) continue;
      const uniq = UNIQUE_LOCAL[key];
      if (uniq) {
        // même ligne logique créée sur un autre appareil avec un autre id : on garde celle du serveur
        await db.runAsync(
          `DELETE FROM ${t.name} WHERE id <> ? AND ${uniq.map((c) => `${c} = ?`).join(' AND ')}`,
          [String(row.id), ...uniq.map((c) => row[c] as string)],
        );
      }
      const cols = Object.keys(row);
      await db.runAsync(
        `INSERT OR REPLACE INTO ${t.name} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
        cols.map((c) => row[c] as string | number | null),
      );
      applied++;
    }
  });
  return applied;
}

export async function getSyncCursor(tableName: string): Promise<string | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ last_pulled_at: string | null }>('SELECT last_pulled_at FROM sync_state WHERE table_name = ?', [tableName]);
  return r?.last_pulled_at ?? null;
}

export async function setSyncCursor(tableName: string, at: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO sync_state (table_name, last_pulled_at) VALUES (?, ?) ON CONFLICT(table_name) DO UPDATE SET last_pulled_at = excluded.last_pulled_at',
    [tableName, at],
  );
}

/** Applique le profil distant (hors outbox), sauf les clés modifiées localement en attente d'envoi. */
export async function applyRemoteProfile(values: Record<string, string>): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const pending = new Set(
      (await db.getAllAsync<{ row_id: string }>("SELECT DISTINCT row_id FROM sync_outbox WHERE table_name = 'profiles'")).map((r) => r.row_id),
    );
    for (const [k, v] of Object.entries(values)) {
      if (pending.has(k)) continue;
      await db.runAsync(
        'INSERT INTO profile (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        [k, v, now],
      );
    }
  });
}

/** L'utilisateur a-t-il déjà saisi des données sur cet appareil (au-delà des catégories par défaut) ? */
export async function hasLocalUserContent(): Promise<boolean> {
  const db = await getDb();
  for (const key of ['tasks', 'habits', 'goals', 'projects', 'skills', 'focusSessions', 'reviews'] as TableKey[]) {
    const r = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${TABLES[key].name}`);
    if ((r?.n ?? 0) > 0) return true;
  }
  return false;
}
