/** @jest-environment node */
import { migrate, SCHEMA_VERSION, schemaVersion, type MigrationDb } from '../migrations';
import { createTableSql, TABLES, type TableSpec } from '../tables';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite');

const V2_TASK_COLS = ['reminders', 'series_id', 'occurrence_date', 'postpone_count'];

function open() {
  const raw = new DatabaseSync(':memory:');
  const db: MigrationDb = {
    execAsync: async (sql) => void raw.exec(sql),
    runAsync: async (sql, params) => raw.prepare(sql).run(...params),
    getAllAsync: async <T>(sql: string, params: (string | number | null)[]) => raw.prepare(sql).all(...params) as T[],
  };
  return { raw, db };
}
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

/** Reconstruit une base au schéma 1, tel que créé par la V1. */
function openV1() {
  const { raw, db } = open();
  for (const [key, t] of Object.entries(TABLES) as [string, TableSpec][]) {
    if (key === 'eventSeries') continue;
    const columns = Object.fromEntries(Object.entries(t.columns).filter(([, c]) => key !== 'tasks' || !V2_TASK_COLS.includes(c.col)));
    raw.exec(createTableSql({ name: t.name, columns }));
  }
  raw.exec(`
    CREATE TABLE profile (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE sync_outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, row_id TEXT NOT NULL, op TEXT NOT NULL, payload TEXT NOT NULL, client_ts TEXT NOT NULL);
    CREATE TABLE sync_state (table_name TEXT PRIMARY KEY NOT NULL, last_pulled_at TEXT);
    CREATE TABLE local_kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    INSERT INTO categories (id,name,color,icon,kind,position,created_at,updated_at) VALUES ('11111111-1111-4111-8111-111111111111','Études','#fff','x','productive',0,'t','t');
    INSERT INTO tasks (id,title,notes,priority,remind_before_min,status,actual_min,created_at,updated_at) VALUES ('t1','Réviser','note',1,15,'done',42,'t','t');
    INSERT INTO profile VALUES ('displayName','Alex','t');
    PRAGMA user_version = 1;
  `);
  return { raw, db };
}

describe('migrations SQLite', () => {
  it('V1 → V2 : aucune donnée perdue, colonnes et catégories ajoutées', async () => {
    const { raw, db } = openV1();
    await migrate(db, newId);
    expect(await schemaVersion(db)).toBe(SCHEMA_VERSION);
    expect(raw.prepare('SELECT * FROM tasks').all()).toEqual([
      expect.objectContaining({ id: 't1', title: 'Réviser', notes: 'note', remind_before_min: 15, status: 'done', actual_min: 42, reminders: null, series_id: null }),
    ]);
    expect(raw.prepare("SELECT value FROM profile WHERE key='displayName'").get().value).toBe('Alex');
    const names = raw.prepare('SELECT name FROM categories ORDER BY position').all().map((r: { name: string }) => r.name);
    expect(names).toEqual(['Études', 'Prière', 'Sommeil', 'Rendez-vous', 'Temps libre']);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM event_series').get().n).toBe(0);
  });

  it('deux appareils du même compte créent les mêmes catégories', async () => {
    const ids = [];
    for (let i = 0; i < 2; i++) {
      const { raw, db } = openV1();
      await migrate(db, newId);
      ids.push(raw.prepare('SELECT id FROM categories ORDER BY position').all().map((r: { id: string }) => r.id));
    }
    expect(ids[0]).toEqual(ids[1]);
  });

  it('base neuve, et seconde exécution sans effet', async () => {
    const { raw, db } = open();
    await migrate(db, newId);
    await migrate(db, newId);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM categories').get().n).toBe(14);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM sync_outbox').get().n).toBe(14);
  });
});
