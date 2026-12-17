import { DAY_START_HOUR } from './config';
import type { ISODate } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** Date locale 'YYYY-MM-DD' d'un instant, sans décalage de début de journée. */
export function localDateKey(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Journée « LIFEOS » d'un instant : avant DAY_START_HOUR, on est encore la veille. */
export function dayKeyOf(d: Date, dayStartHour = DAY_START_HOUR): ISODate {
  const shifted = new Date(d.getTime());
  shifted.setHours(shifted.getHours() - dayStartHour);
  return localDateKey(shifted);
}

/** Minuit local du jour donné. */
export function parseDayKey(key: ISODate): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function addDays(key: ISODate, n: number): ISODate {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + n);
  return localDateKey(d);
}

/** Nombre de jours entre deux clés (b - a). */
export function diffDays(a: ISODate, b: ISODate): number {
  const ms = parseDayKey(b).getTime() - parseDayKey(a).getTime();
  return Math.round(ms / 86_400_000);
}

/** 1 = lundi … 7 = dimanche */
export function isoWeekday(key: ISODate): number {
  const js = parseDayKey(key).getDay();
  return js === 0 ? 7 : js;
}

/** Lundi de la semaine contenant `key`. */
export function weekStart(key: ISODate): ISODate {
  return addDays(key, 1 - isoWeekday(key));
}

export function monthStart(key: ISODate): ISODate {
  return key.slice(0, 8) + '01';
}

export function daysInRange(from: ISODate, toInclusive: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let k = from; k <= toInclusive; k = addDays(k, 1)) out.push(k);
  return out;
}

/** 'HH:MM' → minutes depuis minuit. */
export function hmToMin(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + (m || 0);
}

/** Instant correspondant à 'HH:MM' le jour `key` (heure locale). */
export function atTime(key: ISODate, hm: string): Date {
  const d = parseDayKey(key);
  const min = hmToMin(hm);
  d.setHours(Math.floor(min / 60), min % 60, 0, 0);
  return d;
}

export function minutesBetween(a: Date | string, b: Date | string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 60_000;
}

export function formatDuration(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return r === 0 ? `${h} h` : `${h} h ${pad(r)}`;
}

export function formatClock(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Vrai si l'heure `hm` tombe dans la plage [start, end), qui peut passer minuit. */
export function isInTimeRange(hm: string, start: string, end: string): boolean {
  const t = hmToMin(hm);
  const s = hmToMin(start);
  const e = hmToMin(end);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}
