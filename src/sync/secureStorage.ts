// Stockage de la session Supabase dans le trousseau (Keychain / Keystore).
// Certaines versions d'iOS refusent les valeurs de plus de ~2 Ko : on découpe en morceaux.

export interface KeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

const CHUNK = 1800;
const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

export function chunkedStorage(store: KeyValueStore) {
  return {
    async getItem(key: string): Promise<string | null> {
      const k = safeKey(key);
      const count = await store.getItemAsync(`${k}.n`);
      if (count == null) return null;
      const parts: string[] = [];
      for (let i = 0; i < Number(count); i++) {
        const p = await store.getItemAsync(`${k}.${i}`);
        if (p == null) return null; // session incomplète : on la considère absente
        parts.push(p);
      }
      return parts.join('');
    },
    async setItem(key: string, value: string): Promise<void> {
      const k = safeKey(key);
      await this.removeItem(key);
      const n = Math.max(1, Math.ceil(value.length / CHUNK));
      for (let i = 0; i < n; i++) await store.setItemAsync(`${k}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
      await store.setItemAsync(`${k}.n`, String(n));
    },
    async removeItem(key: string): Promise<void> {
      const k = safeKey(key);
      const count = await store.getItemAsync(`${k}.n`);
      if (count == null) return;
      await store.deleteItemAsync(`${k}.n`);
      for (let i = 0; i < Number(count); i++) await store.deleteItemAsync(`${k}.${i}`);
    },
  };
}
