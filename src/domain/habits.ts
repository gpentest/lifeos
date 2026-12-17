import { HABIT_GRACE_EVERY, RECOVERY_DAYS, RECOVERY_FACTOR } from './config';
import { addDays, dayKeyOf, isoWeekday, weekStart } from './dates';
import type { Habit, HabitLog, ISODate } from './types';

export function createdDay(h: Habit): ISODate {
  return dayKeyOf(new Date(h.createdAt));
}

/** Une habitude quotidienne est-elle prévue ce jour-là ? (les hebdomadaires : voir weeklyProgress) */
export function isDueOn(h: Habit, day: ISODate): boolean {
  if (!h.active || day < createdDay(h)) return false;
  if (h.frequency === 'weekly') return false;
  return !h.daysOfWeek || h.daysOfWeek.length === 0 || h.daysOfWeek.includes(isoWeekday(day));
}

export function isInRecovery(h: Habit, day: ISODate): boolean {
  return !!h.recoveryUntil && day <= h.recoveryUntil;
}

/** Cible effective du jour (réduite pendant une reprise progressive). */
export function effectiveTarget(h: Habit, day: ISODate): number | null {
  if (h.targetValue == null) return null;
  return isInRecovery(h, day) ? Math.max(1, Math.ceil(h.targetValue * RECOVERY_FACTOR)) : h.targetValue;
}

/** Une valeur saisie atteint-elle la cible du jour ? */
export function isValueDone(h: Habit, day: ISODate, value: number): boolean {
  const t = effectiveTarget(h, day);
  return t == null ? value > 0 : value >= t;
}

function logsByDate(logs: HabitLog[], habitId: string): Map<ISODate, HabitLog> {
  const m = new Map<ISODate, HabitLog>();
  for (const l of logs) if (l.habitId === habitId) m.set(l.date, l);
  return m;
}

/** Nombre de réalisations dans la semaine (lundi→dimanche) contenant `day`. */
export function weeklyCount(h: Habit, logs: HabitLog[], day: ISODate): number {
  const start = weekStart(day);
  const end = addDays(start, 6);
  return logs.filter((l) => l.habitId === h.id && l.done && l.date >= start && l.date <= end).length;
}

export interface StreakInfo {
  current: number; // jours (quotidienne) ou semaines (hebdomadaire)
  best: number;
  graceUsed: number;
  unit: 'days' | 'weeks';
}

/**
 * Série en cours. La période en cours non encore réalisée ne casse pas la série.
 * Un jour de grâce est gagné par tranche de HABIT_GRACE_EVERY jours de série.
 */
export function streak(h: Habit, logs: HabitLog[], today: ISODate): StreakInfo {
  return h.frequency === 'weekly' ? weeklyStreak(h, logs, today) : dailyStreak(h, logs, today);
}

function dailyStreak(h: Habit, logs: HabitLog[], today: ISODate): StreakInfo {
  const byDate = logsByDate(logs, h.id);
  const first = createdDay(h);
  // Série courante : on remonte depuis aujourd'hui.
  let current = 0;
  let graceUsed = 0;
  let day = today;
  if (!byDate.get(today)?.done) day = addDays(today, -1);
  for (; day >= first; day = addDays(day, -1)) {
    if (!isDueOn(h, day)) continue;
    if (byDate.get(day)?.done) {
      current++;
      continue;
    }
    const graceEarned = Math.floor(current / HABIT_GRACE_EVERY);
    if (graceUsed < graceEarned) {
      graceUsed++;
      continue;
    }
    break;
  }
  // Meilleure série (sans jours de grâce, pour rester simple et lisible).
  let best = 0;
  let run = 0;
  for (let d = first; d <= today; d = addDays(d, 1)) {
    if (!isDueOn(h, d)) continue;
    if (byDate.get(d)?.done) {
      run++;
      best = Math.max(best, run);
    } else if (d !== today) run = 0;
  }
  return { current, best: Math.max(best, current), graceUsed, unit: 'days' };
}

function weeklyStreak(h: Habit, logs: HabitLog[], today: ISODate): StreakInfo {
  const first = weekStart(createdDay(h));
  let wk = weekStart(today);
  let current = 0;
  if (weeklyCount(h, logs, wk) < h.targetPerPeriod) wk = addDays(wk, -7);
  for (; wk >= first; wk = addDays(wk, -7)) {
    if (weeklyCount(h, logs, wk) >= h.targetPerPeriod) current++;
    else break;
  }
  let best = 0;
  let run = 0;
  for (let w = first; w <= today; w = addDays(w, 7)) {
    if (weeklyCount(h, logs, w) >= h.targetPerPeriod) {
      run++;
      best = Math.max(best, run);
    } else if (w !== weekStart(today)) run = 0;
  }
  return { current, best: Math.max(best, current), graceUsed: 0, unit: 'weeks' };
}

/**
 * Taux de réussite sur [from, to] : null si aucune occurrence prévue (pas de faux 0 %).
 * Le jour `today` n'est compté que s'il est déjà réalisé.
 */
export function successRate(h: Habit, logs: HabitLog[], from: ISODate, to: ISODate, today: ISODate): number | null {
  const byDate = logsByDate(logs, h.id);
  if (h.frequency === 'weekly') {
    let due = 0;
    let ok = 0;
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
      if (addDays(w, 6) < createdDay(h)) continue;
      const done = weeklyCount(h, logs, w) >= h.targetPerPeriod;
      if (w === weekStart(today) && !done) continue; // semaine en cours non terminée
      due++;
      if (done) ok++;
    }
    return due === 0 ? null : ok / due;
  }
  let due = 0;
  let ok = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!isDueOn(h, d)) continue;
    const done = !!byDate.get(d)?.done;
    if (d === today && !done) continue;
    due++;
    if (done) ok++;
  }
  return due === 0 ? null : ok / due;
}

/**
 * Proposer une reprise en douceur ? Oui si l'habitude (quotidienne, quantifiée) a été manquée
 * la veille de son dernier jour prévu et qu'aucune reprise n'est en cours.
 */
export function shouldOfferRecovery(h: Habit, logs: HabitLog[], today: ISODate): boolean {
  if (h.frequency !== 'daily' || h.targetValue == null || isInRecovery(h, today)) return false;
  const byDate = logsByDate(logs, h.id);
  for (let d = addDays(today, -1), i = 0; i < 7 && d >= createdDay(h); d = addDays(d, -1), i++) {
    if (!isDueOn(h, d)) continue;
    return !byDate.get(d)?.done;
  }
  return false;
}

export function recoveryEndDate(today: ISODate): ISODate {
  return addDays(today, RECOVERY_DAYS - 1);
}

export interface HabitDayItem {
  habit: Habit;
  log: HabitLog | null;
  done: boolean;
  /** Pour les hebdomadaires : contribution 0..1 au score du jour. */
  weight: number;
}

/** Habitudes qui comptent pour le score d'un jour donné. */
export function habitsForDay(habits: Habit[], logs: HabitLog[], day: ISODate): HabitDayItem[] {
  const out: HabitDayItem[] = [];
  for (const h of habits) {
    if (!h.active || day < createdDay(h)) continue;
    const log = logs.find((l) => l.habitId === h.id && l.date === day) ?? null;
    if (h.frequency === 'daily') {
      if (isDueOn(h, day)) out.push({ habit: h, log, done: !!log?.done, weight: 1 });
    } else {
      // hebdomadaire : compte comme « prévue » tant que l'objectif de la semaine n'est pas atteint
      // avant ce jour, ou si elle a été réalisée ce jour.
      const before = logs.filter(
        (l) => l.habitId === h.id && l.done && l.date >= weekStart(day) && l.date < day,
      ).length;
      if (log?.done || before < h.targetPerPeriod) {
        out.push({ habit: h, log, done: !!log?.done, weight: 1 / Math.max(1, h.targetPerPeriod) });
      }
    }
  }
  return out;
}
