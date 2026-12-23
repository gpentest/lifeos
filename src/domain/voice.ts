// Annonces vocales : quoi dire, quand, et sur quel ton. Pur et testé ; la parole elle-même est dans src/voice.

import { addDays, atTime, dayKeyOf, formatClock, isInTimeRange } from './dates';
import type { PlannedNotification } from './notifications';
import type { Profile } from './types';

export type VoiceStyle = 'kind' | 'motivating' | 'strict' | 'professional' | 'calm';

export interface VoiceSettings {
  enabled: boolean;
  voice: string | null; // identifiant de la voix du téléphone ; null = voix française par défaut
  rate: number;
  pitch: number;
  volume: number; // 0..1
  style: VoiceStyle;
  repeat: 1 | 2;
  from: string; // plage pendant laquelle l'assistant peut parler
  to: string;
  speakWhenSilent: boolean;
  wake: boolean; // annonce du réveil
  bedtime: boolean; // préparation au coucher
}

export const DEFAULT_VOICE: VoiceSettings = {
  enabled: false, voice: null, rate: 1, pitch: 1, volume: 1, style: 'kind', repeat: 1, from: '07:00', to: '23:00', speakWhenSilent: false, wake: true, bedtime: true,
};

export const STYLES: Record<VoiceStyle, { label: string; hint: string }> = {
  kind: { label: 'Bienveillant', hint: 'Encourage sans presser' },
  motivating: { label: 'Motivant', hint: 'Plein d’énergie' },
  strict: { label: 'Strict et direct', hint: 'Va droit au but' },
  professional: { label: 'Professionnel', hint: 'Neutre et précis' },
  calm: { label: 'Calme', hint: 'Doux et posé' },
};

export interface Announcement {
  at: number;
  text: string;
}

export function spokenTime(d: Date): string {
  const h = d.getHours();
  const m = d.getMinutes();
  const hour = h === 0 ? 'minuit' : h === 12 ? 'midi' : h === 1 ? 'une heure' : h === 21 ? 'vingt et une heures' : `${h} heures`;
  return m === 0 ? hour : `${hour} ${m}`;
}

const minutes = (n: number) => (n === 1 ? 'une minute' : n === 60 ? 'une heure' : n > 60 && n % 60 === 0 ? `${n / 60} heures` : `${n} minutes`);

const START: Record<VoiceStyle, string> = {
  kind: 'Prends le temps de bien commencer.',
  motivating: 'C’est parti, tu vas y arriver !',
  strict: 'Tu l’as prévu, commence maintenant.',
  professional: '',
  calm: 'Respire, et commence tranquillement.',
};
const BEFORE: Record<VoiceStyle, string> = {
  kind: 'Tu peux te préparer doucement.',
  motivating: 'Prépare-toi, ça va être une bonne séance !',
  strict: 'Prépare-toi maintenant.',
  professional: '',
  calm: 'Termine ce que tu fais, sans te presser.',
};
const END: Record<VoiceStyle, string> = {
  kind: 'Pense à noter ce que tu as fait, puis fais une pause.',
  motivating: 'Bien joué d’avoir tenu ton créneau !',
  strict: 'Note le résultat et passe à la suite.',
  professional: '',
  calm: 'Tu peux relâcher et souffler un peu.',
};

const join = (...parts: string[]) => parts.filter(Boolean).join(' ');

export function phrase(s: NonNullable<PlannedNotification['speak']>, at: number, style: VoiceStyle): string {
  if (s.message) return s.message;
  if (s.kind === 'before') return join(`Dans ${minutes(s.minutes)} : ${s.title}.`, BEFORE[style]);
  if (s.kind === 'end') return s.minutes ? `Il te reste ${minutes(s.minutes)} pour : ${s.title}.` : join(`C’est la fin prévue de : ${s.title}.`, END[style]);
  return join(`Il est ${spokenTime(new Date(at))}. C’est le moment : ${s.title}.`, START[style]);
}

/** Exemple lu par le bouton « Écouter ». */
export const samplePhrase = (style: VoiceStyle) =>
  phrase({ title: 'ta séance d’apprentissage', kind: 'start', minutes: 0, until: null, message: null }, new Date(2026, 0, 1, 14, 0).getTime(), style);

export const canSpeakAt = (s: VoiceSettings, at: number) => {
  const hm = formatClock(new Date(at));
  return s.from === s.to || hm === s.to || isInTimeRange(hm, s.from, s.to);
};

const LIMIT = 200;

/** Toutes les annonces à venir. Celles de la même minute sont réunies en une seule. */
export function planAnnouncements(input: { now: number; settings: VoiceSettings; plan: PlannedNotification[]; profile: Profile; days?: number }): Announcement[] {
  const { now, settings, plan, profile, days = 7 } = input;
  if (!settings.enabled) return [];
  const out: Announcement[] = plan.filter((n) => n.speak).map((n) => ({ at: n.at, text: phrase(n.speak!, n.at, settings.style) }));

  const today = dayKeyOf(new Date(now));
  for (let i = 0; i <= days; i++) {
    const day = addDays(today, i);
    if (settings.wake) {
      const at = atTime(day, profile.wakeTime).getTime();
      out.push({ at, text: `Bonjour${profile.displayName ? ` ${profile.displayName}` : ''}, il est ${spokenTime(new Date(at))}. Il est temps de te réveiller et de préparer ta journée.` });
    }
    if (settings.bedtime) {
      // un coucher après minuit appartient à la soirée du même jour
      const bed = atTime(profile.sleepTime < profile.wakeTime ? addDays(day, 1) : day, profile.sleepTime).getTime();
      out.push({ at: bed - 30 * 60_000, text: 'Il te reste 30 minutes avant ton heure de coucher.' });
      out.push({ at: bed - 10 * 60_000, text: 'Prépare tes affaires pour demain et termine tes activités.' });
      out.push({ at: bed, text: `Il est ${spokenTime(new Date(bed))}. Il est temps de dormir. Respecte ton objectif de repos.` });
    }
  }

  const byMinute = new Map<number, string[]>();
  for (const a of out) {
    if (a.at <= now || !canSpeakAt(settings, a.at)) continue;
    const texts = byMinute.get(a.at) ?? [];
    if (!texts.includes(a.text)) texts.push(a.text);
    byMinute.set(a.at, texts);
  }
  return [...byMinute.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(0, LIMIT)
    .map(([at, texts]) => ({ at, text: Array(settings.repeat).fill(texts.join(' ')).join(' Je répète. ') }));
}
