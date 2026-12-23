import * as SQLite from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';

import { getDb } from './db';

/**
 * Exécute `fn` et le ré-exécute dès qu'une des tables `tables` change (écriture locale ou synchronisation).
 * Renvoie `undefined` pendant le premier chargement.
 */
export function useLive<T>(tables: string[], fn: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const key = tables.join(',');

  useEffect(() => {
    let alive = true;
    let running = false;
    let dirty = false;
    // Une seule lecture à la fois : les changements survenus entre-temps donnent lieu à UNE relecture finale.
    const run = async () => {
      if (running) {
        dirty = true;
        return;
      }
      running = true;
      do {
        // regroupe les rafales de changements (transaction = plusieurs lignes)
        await new Promise((r) => setTimeout(r, 16));
        dirty = false;
        try {
          const v = await fnRef.current();
          if (alive && !dirty) setValue(v);
        } catch (e) {
          console.warn('[useLive]', e);
        }
      } while (alive && dirty);
      running = false;
    };
    void getDb().then(run);
    const watched = new Set(key.split(','));
    const sub = SQLite.addDatabaseChangeListener((e) => {
      if (watched.has(e.tableName) || watched.has('*')) void run();
    });
    return () => {
      alive = false;
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps]);

  return value;
}
