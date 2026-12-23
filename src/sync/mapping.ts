// Conversion des lignes entre SQLite (local) et Postgres (Supabase). Fonctions pures, testées.

import { TABLES, type TableKey, type TableSpec } from '@/db/tables';

/** Ordre d'envoi : les tables référencées (clés étrangères côté serveur) passent d'abord. */
export const SYNC_ORDER: TableKey[] = [
  'categories',
  'goals',
  'milestones',
  'projects',
  'resources',
  'skills',
  'skillLogs',
  'eventSeries',
  'tasks',
  'habits',
  'habitLogs',
  'focusSessions',
  'reviews',
];

/** Contrainte d'unicité utilisée pour l'upsert (deux appareils peuvent créer la même ligne logique). */
export const UPSERT_CONFLICT: Partial<Record<TableKey, string>> = {
  habitLogs: 'habit_id,date',
  reviews: 'user_id,date',
};

export const tableKeyByName: Record<string, TableKey> = Object.fromEntries(
  (Object.keys(TABLES) as TableKey[]).map((k) => [TABLES[k].name, k]),
) as Record<string, TableKey>;

const TIME_COLS = new Set(['reminder_time']);
type Row = Record<string, unknown>;

/** Ligne SQLite → ligne Postgres (booléens, tableaux JSON, propriétaire). `updated_at` est fixé par le serveur. */
export function toServerRow(spec: TableSpec, local: Row, userId: string): Row {
  const out: Row = { id: local.id, user_id: userId, created_at: local.created_at, deleted_at: local.deleted_at ?? null };
  for (const c of Object.values(spec.columns)) {
    if (c.col === 'id' || c.col === 'created_at') continue;
    const v = local[c.col];
    if (v === undefined || v === null) out[c.col] = null;
    else if (c.type === 'bool') out[c.col] = v === 1 || v === true;
    else if (c.type === 'json') out[c.col] = typeof v === 'string' ? JSON.parse(v) : v;
    else out[c.col] = v;
  }
  return out;
}

/** Ligne Postgres → ligne SQLite. */
export function fromServerRow(spec: TableSpec, server: Row): Row {
  const out: Row = {
    id: server.id,
    created_at: server.created_at,
    updated_at: server.updated_at,
    deleted_at: server.deleted_at ?? null,
  };
  for (const c of Object.values(spec.columns)) {
    if (c.col === 'id' || c.col === 'created_at') continue;
    const v = server[c.col];
    if (v === undefined || v === null) out[c.col] = null;
    else if (c.type === 'bool') out[c.col] = v ? 1 : 0;
    else if (c.type === 'json') out[c.col] = JSON.stringify(v);
    else if (TIME_COLS.has(c.col) && typeof v === 'string') out[c.col] = v.slice(0, 5); // '20:30:00' → '20:30'
    else out[c.col] = v;
  }
  return out;
}

// ---------- profil : clé/valeur local ↔ colonnes de `profiles`

const PROFILE_COLS: Record<string, { col: string; kind: 'text' | 'time' | 'int' | 'bool' }> = {
  displayName: { col: 'display_name', kind: 'text' },
  wakeTime: { col: 'wake_time', kind: 'time' },
  sleepTime: { col: 'sleep_time', kind: 'time' },
  quietStart: { col: 'quiet_start', kind: 'time' },
  quietEnd: { col: 'quiet_end', kind: 'time' },
  maxNotifsPerDay: { col: 'max_notifs_per_day', kind: 'int' },
  defaultBufferMin: { col: 'default_buffer_min', kind: 'int' },
  aiConsent: { col: 'ai_consent', kind: 'bool' },
  theme: { col: 'theme', kind: 'text' },
};

export function profileToServer(kv: Record<string, string>): Row {
  const out: Row = {};
  for (const [key, { col, kind }] of Object.entries(PROFILE_COLS)) {
    if (!(key in kv)) continue;
    const v = kv[key];
    if (kind === 'time') out[col] = v === '' ? null : v;
    else if (kind === 'int') out[col] = Number(v);
    else if (kind === 'bool') out[col] = v === 'true';
    else out[col] = v;
  }
  return out;
}

export function profileFromServer(row: Row): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, { col, kind }] of Object.entries(PROFILE_COLS)) {
    const v = row[col];
    if (v === undefined) continue;
    if (v === null) out[key] = '';
    else if (kind === 'time') out[key] = String(v).slice(0, 5);
    else out[key] = String(v);
  }
  return out;
}

// ---------- plan d'envoi

export interface OutboxEntry {
  seq: number;
  table_name: string;
  row_id: string;
}

/**
 * Regroupe l'outbox : pour chaque table, la liste des lignes distinctes à envoyer (dans l'ordre SYNC_ORDER).
 * On envoie l'état ACTUEL de chaque ligne, pas l'historique des modifications.
 */
export function planPush(entries: OutboxEntry[]): { table: TableKey; ids: string[] }[] {
  const byTable = new Map<TableKey, Set<string>>();
  for (const e of entries) {
    const key = tableKeyByName[e.table_name];
    if (!key) continue;
    if (!byTable.has(key)) byTable.set(key, new Set());
    byTable.get(key)!.add(e.row_id);
  }
  return SYNC_ORDER.filter((k) => byTable.has(k)).map((k) => ({ table: k, ids: [...byTable.get(k)!] }));
}

/** Erreur définitive (la ligne ne passera jamais telle quelle) vs erreur réseau/temporaire. */
export function isPermanentError(err: { code?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  if (err.code && /^(22|23|42)/.test(err.code)) return true; // données invalides, contrainte, droits
  return err.status !== undefined && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 408 && err.status !== 429;
}
