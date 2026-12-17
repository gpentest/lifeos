import { TABLES } from '@/db/tables';

import { passwordProblem, tokensFromUrl } from '../authUtils';
import { fromServerRow, isPermanentError, planPush, profileFromServer, profileToServer, toServerRow } from '../mapping';
import { chunkedStorage } from '../secureStorage';

describe('conversion des lignes', () => {
  const local = {
    id: 'h1', title: 'Lire', category_id: null, frequency: 'daily', days_of_week: '[1,3,5]', target_per_period: 1,
    unit: 'min', target_value: 20, reminder_time: '20:30', active: 1, recovery_until: null,
    created_at: '2026-03-01T10:00:00.000Z', updated_at: '2026-03-02T10:00:00.000Z', deleted_at: null,
  };

  it('SQLite → Postgres : booléens, tableaux, propriétaire, sans updated_at', () => {
    const r = toServerRow(TABLES.habits, local, 'user-1');
    expect(r).toMatchObject({ id: 'h1', user_id: 'user-1', active: true, days_of_week: [1, 3, 5], target_value: 20, created_at: local.created_at });
    expect('updated_at' in r).toBe(false);
  });

  it('Postgres → SQLite : aller-retour fidèle, heures normalisées', () => {
    const server = { ...toServerRow(TABLES.habits, local, 'u'), reminder_time: '20:30:00', updated_at: '2026-03-03T00:00:00Z' };
    const back = fromServerRow(TABLES.habits, server);
    expect(back).toMatchObject({ id: 'h1', active: 1, days_of_week: '[1,3,5]', reminder_time: '20:30', updated_at: '2026-03-03T00:00:00Z' });
  });

  it('propage la suppression logique', () => {
    const r = toServerRow(TABLES.tasks, { id: 't', title: 'x', deleted_at: '2026-03-03T00:00:00Z', is_fixed: 0 }, 'u');
    expect(r.deleted_at).toBe('2026-03-03T00:00:00Z');
    expect(r.is_fixed).toBe(false);
  });

  it('profil clé/valeur ↔ colonnes', () => {
    const s = profileToServer({ displayName: 'Alex', wakeTime: '06:30', quietStart: '', maxNotifsPerDay: '5', aiConsent: 'true' });
    expect(s).toEqual({ display_name: 'Alex', wake_time: '06:30', quiet_start: null, max_notifs_per_day: 5, ai_consent: true });
    expect(profileFromServer({ wake_time: '06:30:00', quiet_end: null, ai_consent: false })).toEqual({ wakeTime: '06:30', quietEnd: '', aiConsent: 'false' });
  });
});

describe('plan d’envoi', () => {
  it('dédoublonne et respecte l’ordre des clés étrangères', () => {
    const plan = planPush([
      { seq: 1, table_name: 'tasks', row_id: 't1' },
      { seq: 2, table_name: 'goals', row_id: 'g1' },
      { seq: 3, table_name: 'tasks', row_id: 't1' },
      { seq: 4, table_name: 'categories', row_id: 'c1' },
      { seq: 5, table_name: 'profiles', row_id: 'wakeTime' },
    ]);
    expect(plan).toEqual([
      { table: 'categories', ids: ['c1'] },
      { table: 'goals', ids: ['g1'] },
      { table: 'tasks', ids: ['t1'] },
    ]);
  });

  it('distingue erreurs définitives et temporaires', () => {
    expect(isPermanentError({ code: '23514' })).toBe(true); // contrainte CHECK
    expect(isPermanentError({ code: '42501' })).toBe(true); // RLS
    expect(isPermanentError({ status: 429 })).toBe(false);
    expect(isPermanentError({ status: 503 })).toBe(false);
    expect(isPermanentError(null)).toBe(false);
  });
});

describe('stockage découpé de la session', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return {
      m,
      getItemAsync: async (k: string) => m.get(k) ?? null,
      setItemAsync: async (k: string, v: string) => void m.set(k, v),
      deleteItemAsync: async (k: string) => void m.delete(k),
    };
  };

  it('stocke et relit une session de plus de 2 Ko', async () => {
    const store = mem();
    const s = chunkedStorage(store);
    const big = 'x'.repeat(5000);
    await s.setItem('sb-abc-auth-token', big);
    expect(await s.getItem('sb-abc-auth-token')).toBe(big);
    expect([...store.m.keys()].every((k) => /^[A-Za-z0-9._-]+$/.test(k))).toBe(true);
  });

  it('remplace proprement une valeur plus courte et supprime tout', async () => {
    const store = mem();
    const s = chunkedStorage(store);
    await s.setItem('k', 'y'.repeat(4000));
    await s.setItem('k', 'court');
    expect(await s.getItem('k')).toBe('court');
    expect(store.m.size).toBe(2);
    await s.removeItem('k');
    expect(store.m.size).toBe(0);
    expect(await s.getItem('k')).toBeNull();
  });
});

describe('lien de réinitialisation', () => {
  it('extrait les jetons du fragment', () => {
    expect(tokensFromUrl('exp://192.168.1.2:8081/--/reset-password#access_token=a.b.c&refresh_token=r1&type=recovery')).toEqual({ access_token: 'a.b.c', refresh_token: 'r1' });
  });
  it('ignore un lien sans jetons', () => {
    expect(tokensFromUrl('lifeos://reset-password')).toBeNull();
    expect(tokensFromUrl(null)).toBeNull();
  });
});

describe('mot de passe', () => {
  it('exige 8 caractères, une lettre et un chiffre', () => {
    expect(passwordProblem('abc1')).not.toBeNull();
    expect(passwordProblem('abcdefgh')).not.toBeNull();
    expect(passwordProblem('abcdefg1')).toBeNull();
  });
});
