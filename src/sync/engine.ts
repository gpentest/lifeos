// Moteur de synchronisation : pull (serveur → appareil) puis push (outbox → serveur).
// L'appareil fait foi : sans réseau, tout continue de fonctionner et l'outbox attend.

import NetInfo from '@react-native-community/netinfo';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import {
  applyRemoteProfile,
  applyRemoteRows,
  clearOutbox,
  getLocal,
  getProfileValues,
  getSyncCursor,
  pendingSyncCount,
  hasLocalUserContent,
  rawRows,
  readOutbox,
  setLocal,
  setSyncCursor,
  wipeLocalData,
} from '@/db/db';
import { useLive } from '@/db/live';
import { TABLES } from '@/db/tables';

import { fromServerRow, isPermanentError, planPush, profileFromServer, profileToServer, SYNC_ORDER, toServerRow, UPSERT_CONFLICT } from './mapping';
import { supabase, useAuth } from './supabase';

const PAGE = 500;
const BATCH = 200;

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'error' | 'offline';
  lastSyncAt: string | null;
  error: string | null;
  rejected: { table: string; id: string; message: string }[];
}

export const useSyncStatus = create<SyncStatus>(() => ({ state: 'idle', lastSyncAt: null, error: null, rejected: [] }));

class NetworkError extends Error {}

let inFlight: Promise<void> | null = null;

/** Synchronise maintenant (une seule synchro à la fois). */
export function syncNow(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function run(): Promise<void> {
  const userId = useAuth.getState().session?.user.id;
  if (!supabase || !userId) return;
  if ((await getLocal('ownerUserId')) !== userId) return; // appareil pas encore associé à ce compte
  const net = await NetInfo.fetch();
  if (net.isConnected === false) {
    useSyncStatus.setState({ state: 'offline' });
    return;
  }
  useSyncStatus.setState({ state: 'syncing', error: null });
  try {
    await pull(userId);
    const rejected = await push(userId);
    const now = new Date().toISOString();
    await setLocal('lastSyncAt', now);
    useSyncStatus.setState((s) => ({ state: 'idle', lastSyncAt: now, rejected: [...s.rejected, ...rejected].slice(-50) }));
  } catch (e) {
    const offline = e instanceof NetworkError;
    useSyncStatus.setState({ state: offline ? 'offline' : 'error', error: e instanceof Error ? e.message : String(e) });
  }
}

async function pull(userId: string): Promise<void> {
  const sb = supabase!;
  for (const key of SYNC_ORDER) {
    const t = TABLES[key];
    let cursor = await getSyncCursor(t.name);
    for (;;) {
      let q = sb.from(t.name).select('*').order('updated_at', { ascending: true }).limit(PAGE);
      if (cursor) q = q.gt('updated_at', cursor);
      const { data, error } = await q;
      if (error) throw toError(error);
      if (!data?.length) break;
      await applyRemoteRows(key, data.map((r) => fromServerRow(t, r)));
      cursor = String(data[data.length - 1].updated_at);
      await setSyncCursor(t.name, cursor);
      if (data.length < PAGE) break;
    }
  }
  const { data: prof, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw toError(error);
  if (prof) await applyRemoteProfile(profileFromServer(prof));
}

async function push(userId: string): Promise<SyncStatus['rejected']> {
  const sb = supabase!;
  const rejected: SyncStatus['rejected'] = [];
  for (;;) {
    const entries = await readOutbox(1000);
    if (!entries.length) break;
    const maxSeq = entries[entries.length - 1].seq;

    for (const { table, ids } of planPush(entries)) {
      const t = TABLES[table];
      for (let i = 0; i < ids.length; i += BATCH) {
        const chunk = ids.slice(i, i + BATCH);
        const rows = (await rawRows(table, chunk)).map((r) => toServerRow(t, r, userId));
        const onConflict = UPSERT_CONFLICT[table] ?? 'id';
        const { error } = await sb.from(t.name).upsert(rows, { onConflict });
        if (!error) {
          await clearOutbox(t.name, chunk, maxSeq);
          continue;
        }
        if (!isPermanentError(error)) throw toError(error);
        // Lot refusé : on isole la ou les lignes fautives pour ne pas bloquer toute la synchro.
        for (const row of rows) {
          const { error: e1 } = await sb.from(t.name).upsert(row, { onConflict });
          if (e1 && !isPermanentError(e1)) throw toError(e1);
          if (e1) rejected.push({ table: t.name, id: String(row.id), message: e1.message });
          await clearOutbox(t.name, [String(row.id)], maxSeq);
        }
      }
    }

    // profil (clé/valeur local → une ligne `profiles`)
    const profileKeys = [...new Set(entries.filter((e) => e.table_name === 'profiles').map((e) => e.row_id))];
    if (profileKeys.length) {
      const { error } = await sb.from('profiles').update(profileToServer(await getProfileValues())).eq('id', userId);
      if (error && !isPermanentError(error)) throw toError(error);
      if (error) rejected.push({ table: 'profiles', id: userId, message: error.message });
      await clearOutbox('profiles', profileKeys, maxSeq);
    }

    // entrées de tables inconnues (ne devrait pas arriver) : on les retire pour ne pas boucler
    const known = new Set([...SYNC_ORDER.map((k) => TABLES[k].name), 'profiles']);
    const unknown = entries.filter((e) => !known.has(e.table_name));
    for (const e of unknown) await clearOutbox(e.table_name, [e.row_id], maxSeq);
    if (entries.length < 1000) break;
  }
  return rejected;
}

function toError(err: { message: string; code?: string }): Error {
  const m = err.message.toLowerCase();
  if (m.includes('network') || m.includes('fetch') || m.includes('timeout')) return new NetworkError(err.message);
  return new Error(err.code ? `${err.message} (${err.code})` : err.message);
}

// ---------- association appareil ↔ compte ----------

export type LinkResult = 'linked' | 'other-account';

/**
 * À la connexion : associe les données de l'appareil au compte.
 * - appareil vierge et compte déjà rempli : on repart des données du serveur ;
 * - données locales et compte vide : elles sont envoyées au compte ;
 * - appareil déjà associé à un AUTRE compte : l'utilisateur doit choisir (pas de mélange silencieux).
 */
export async function linkDeviceToAccount(userId: string): Promise<LinkResult> {
  const owner = await getLocal('ownerUserId');
  if (owner && owner !== userId) return 'other-account';
  if (!owner) {
    const { count, error } = await supabase!.from('categories').select('id', { count: 'exact', head: true });
    if (error) throw toError(error);
    if ((count ?? 0) > 0 && !(await hasLocalUserContent())) await wipeLocalData(false);
    await setLocal('ownerUserId', userId);
  }
  void syncNow();
  return 'linked';
}

/** Efface les données locales puis associe l'appareil au compte connecté. */
export async function resetDeviceForAccount(userId: string): Promise<void> {
  await wipeLocalData(false);
  await setLocal('ownerUserId', userId);
  void syncNow();
}

// ---------- déclencheurs automatiques ----------

/** À monter une fois : synchro au retour du réseau, au premier plan, après des modifications, et toutes les 2 min. */
export function useAutoSync(): void {
  const session = useAuth((s) => s.session);
  const outboxStamp = useLive(['sync_outbox'], async () => Date.now());

  useEffect(() => {
    if (!session) return;
    void getLocal('lastSyncAt').then((v) => v && useSyncStatus.setState({ lastSyncAt: v }));
    void syncNow();
    const unsubNet = NetInfo.addEventListener((s) => {
      if (s.isConnected) void syncNow();
    });
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void syncNow());
    const id = setInterval(() => AppState.currentState === 'active' && void syncNow(), 120_000);
    return () => {
      unsubNet();
      sub.remove();
      clearInterval(id);
    };
  }, [session]);

  // modifications locales : envoi regroupé 3 s après la dernière
  useEffect(() => {
    if (!session || outboxStamp === undefined) return;
    const id = setTimeout(() => void syncNow(), 3000);
    return () => clearTimeout(id);
  }, [session, outboxStamp]);
}

// ---------- déconnexion / suppression du compte ----------

/** Nombre de modifications locales pas encore envoyées. */
async function pendingCount(): Promise<number> {
  return pendingSyncCount();
}

/**
 * Déconnexion : tente d'envoyer les modifications en attente, puis efface les données de l'appareil
 * (protection de la vie privée sur un téléphone partagé). Renvoie le nombre de modifications perdues si `force`.
 */
export async function signOutAndWipe(force = false): Promise<{ ok: boolean; unsent: number }> {
  await syncNow();
  const unsent = await pendingCount();
  if (unsent > 0 && !force) return { ok: false, unsent };
  await supabase?.auth.signOut();
  await wipeLocalData(true);
  await setLocal('offlineMode', null);
  useSyncStatus.setState({ state: 'idle', lastSyncAt: null, error: null, rejected: [] });
  return { ok: true, unsent };
}

/** Supprime définitivement le compte et toutes ses données (Edge Function `delete-account`). */
export async function deleteAccount(): Promise<void> {
  if (!supabase) throw new Error('Serveur non configuré');
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) throw new Error(error.message);
  await supabase.auth.signOut({ scope: 'local' });
  await wipeLocalData(true);
  await setLocal('offlineMode', null);
}
