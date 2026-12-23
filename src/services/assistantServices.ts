// Relie les données aux services du téléphone : voix de l'assistant et contrôle des distractions.
// Les réglages restent sur l'appareil (table local_kv, jamais synchronisée).

import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { guard, type GuardStatus } from '../../modules/lifeos-guard';

import { loadAll } from '@/data/store';
import { getLocal, setLocal } from '@/db/db';
import { useLive } from '@/db/live';
import type { FocusState } from '@/domain/focus';
import { planNotifications } from '@/domain/notifications';
import { DEFAULT_GUARD, guardPayload, type GuardSettings } from '@/domain/restrictions';
import { DEFAULT_VOICE, planAnnouncements, type Announcement, type VoiceSettings } from '@/domain/voice';

async function readJson<T>(key: string): Promise<Partial<T> | null> {
  const raw = await getLocal(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Partial<T>;
  } catch {
    return null;
  }
}

export const loadVoice = async (): Promise<VoiceSettings> => ({ ...DEFAULT_VOICE, ...(await readJson<VoiceSettings>('voiceSettings')) });
export const saveVoice = (s: VoiceSettings) => setLocal('voiceSettings', JSON.stringify(s));
export const loadGuard = async (): Promise<GuardSettings> => ({ ...DEFAULT_GUARD, ...(await readJson<GuardSettings>('guardSettings')) });
export const saveGuard = (s: GuardSettings) => setLocal('guardSettings', JSON.stringify(s));
export const loadFocus = async () => (await readJson<FocusState>('activeFocus')) as FocusState | null;

export function speak(text: string, s: VoiceSettings): void {
  void Speech.stop();
  Speech.speak(text, { language: 'fr-FR', voice: s.voice ?? undefined, rate: s.rate, pitch: s.pitch, volume: s.volume, onError: (e) => console.warn('[voix]', e) });
}

/** Voix françaises installées sur le téléphone. */
export async function frenchVoices(): Promise<Speech.Voice[]> {
  const all = await Speech.getAvailableVoicesAsync();
  return all.filter((v) => /^fr/i.test(v.language)).sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name));
}

/** État des autorisations Android, relu au retour des réglages. `null` si le composant n'est pas présent. */
export function useGuardStatus(): GuardStatus | null {
  const [status, setStatus] = useState<GuardStatus | null>(null);
  useEffect(() => {
    if (!guard) return;
    const read = () => void guard!.getStatus().then(setStatus).catch((e) => console.warn('[distractions]', e));
    read();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && read());
    return () => sub.remove();
  }, []);
  return status;
}

async function computeAnnouncements(): Promise<{ items: Announcement[]; settings: VoiceSettings }> {
  const [data, settings] = await Promise.all([loadAll(), loadVoice()]);
  const now = Date.now();
  return { settings, items: planAnnouncements({ now, settings, plan: planNotifications({ now, ...data, limit: 500 }), profile: data.profile }) };
}

async function pushToPhone(): Promise<void> {
  if (!guard) return;
  const { items, settings } = await computeAnnouncements();
  await guard.setVoice(JSON.stringify({ items, voice: settings.voice ?? '', rate: settings.rate, pitch: settings.pitch, volume: settings.volume, speakWhenSilent: settings.speakWhenSilent }));
  await guard.setGuard(JSON.stringify(guardPayload(await loadAll(), await loadGuard(), await loadFocus(), Date.now())));
}

/** À monter une fois. Avec le composant Android, tout fonctionne app fermée ; sans lui, la voix ne parle que si l'app est ouverte. */
export function useAssistantServices(): void {
  const stamp = useLive(['tasks', 'habits', 'habit_logs', 'daily_reviews', 'categories', 'goals', 'profile', 'local_kv'], async () => Date.now());
  const [resumed, setResumed] = useState(0);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setResumed((n) => n + 1));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (stamp === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const speakNext = async () => {
      const { items, settings } = await computeAnnouncements();
      const next = items[0];
      if (cancelled || !next) return;
      // setTimeout est limité à environ 24 jours ; on revérifie au moins toutes les 6 heures
      const wait = Math.min(next.at - Date.now(), 6 * 3_600_000);
      timer = setTimeout(() => {
        if (Date.now() >= next.at - 500 && AppState.currentState === 'active') speak(next.text, settings);
        void speakNext();
      }, wait);
    };
    const id = setTimeout(() => void (guard ? pushToPhone() : speakNext()).catch((e) => console.warn('[assistant]', e)), 800);
    return () => {
      cancelled = true;
      clearTimeout(id);
      if (timer) clearTimeout(timer);
    };
  }, [stamp, resumed]);
}
