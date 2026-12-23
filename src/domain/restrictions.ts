// Règles du contrôle des distractions : calcule les périodes pendant lesquelles les applications choisies sont limitées.

import type { AllData } from './aggregate';
import { addDays, atTime, dayKeyOf } from './dates';
import { expectedEnd, type FocusState } from './focus';

export type GuardMode = 'flexible' | 'discipline' | 'strict';

export interface GuardSettings {
  enabled: boolean;
  apps: string[]; // identifiants de paquet Android
  categoryIds: string[] | null; // activités qui déclenchent la limite ; null = choix par défaut
  duringFocus: boolean;
  duringSleep: boolean;
  dailyTotalMin: number; // 0 = pas de limite
  dailyPerAppMin: number;
  mode: GuardMode;
  alternative: string;
  /** Discipline renforcée : engagement jusqu'à cette date, et demande d'assouplissement en cours. */
  commitUntil: number | null;
  unlockAt: number | null;
}

export const DEFAULT_GUARD: GuardSettings = {
  enabled: false, apps: [], categoryIds: null, duringFocus: true, duringSleep: true, dailyTotalMin: 0, dailyPerAppMin: 0, mode: 'discipline',
  alternative: 'marcher cinq minutes ou boire un verre d’eau', commitUntil: null, unlockAt: null,
};

export const UNLOCK_DELAY_MIN = 10;
const UNLOCK_WINDOW_MIN = 10;
const HORIZON_DAYS = 14;
const OPEN_SESSION_MAX_H = 4; // session sans fin prévue : la limite ne peut pas rester indéfiniment

export const defaultCategoryIds = (data: Pick<AllData, 'categories'>) =>
  data.categories.filter((c) => c.kind === 'productive' || /sport|pri[eè]re|rendez-vous/i.test(c.name)).map((c) => c.id);

export interface RestrictionWindow {
  start: number;
  end: number;
  title: string;
}

export function restrictionWindows(data: AllData, s: GuardSettings, focus: FocusState | null, now: number): RestrictionWindow[] {
  if (!s.enabled || !s.apps.length) return [];
  const out: RestrictionWindow[] = [];
  const until = now + HORIZON_DAYS * 86_400_000;
  const categories = new Set(s.categoryIds ?? defaultCategoryIds(data));
  for (const t of data.tasks) {
    if (!t.plannedStart || !t.plannedEnd || t.status === 'done' || t.status === 'skipped' || !t.categoryId || !categories.has(t.categoryId)) continue;
    out.push({ start: Date.parse(t.plannedStart), end: Date.parse(t.plannedEnd), title: `Tu avais prévu : ${t.title}` });
  }
  if (s.duringSleep) {
    const today = dayKeyOf(new Date(now));
    const { sleepTime, wakeTime } = data.profile;
    for (let i = -1; i < HORIZON_DAYS; i++) {
      const day = addDays(today, i);
      const afterMidnight = sleepTime < wakeTime;
      out.push({
        start: atTime(afterMidnight ? addDays(day, 1) : day, sleepTime).getTime(),
        end: atTime(addDays(day, 1), wakeTime).getTime(),
        title: 'C’est l’heure de dormir',
      });
    }
  }
  if (s.duringFocus && focus && !focus.pausedAt) {
    const title = focus.goalText ? `Session de concentration : ${focus.goalText}` : 'Session de concentration en cours';
    const cap = focus.startedAt + OPEN_SESSION_MAX_H * 3_600_000;
    if (focus.mode === 'pomodoro') {
      // Les cycles suivants sont calculés d'avance : l'app peut être fermée, et les pauses restent libres.
      const work = focus.workMin * 60_000;
      const rest = focus.breakMin * 60_000;
      for (let start = focus.phase === 'work' ? focus.phaseStartedAt : focus.phaseStartedAt + rest; start < cap; start += work + rest) out.push({ start, end: start + work, title });
    } else out.push({ start: focus.phaseStartedAt, end: expectedEnd(focus, now) ?? cap, title });
  }
  return out.filter((w) => w.end > now && w.start < until && w.end > w.start).sort((a, b) => a.start - b.start);
}

/** Configuration transmise au composant Android. */
export function guardPayload(data: AllData, s: GuardSettings, focus: FocusState | null, now: number) {
  const goal = data.goals.filter((g) => g.status === 'active').sort((a, b) => a.priority - b.priority)[0];
  return {
    enabled: s.enabled,
    packages: s.apps,
    windows: restrictionWindows(data, s, focus, now),
    dailyTotalMin: s.dailyTotalMin,
    dailyPerAppMin: s.dailyPerAppMin,
    allowBypass: s.mode === 'flexible',
    goal: goal?.title ?? '',
    alternative: s.alternative,
  };
}

/** En discipline renforcée, tout assouplissement passe par un délai de réflexion. */
export type LockState = 'open' | 'locked' | 'waiting';
export function lockState(s: GuardSettings, now: number): LockState {
  if (s.mode !== 'strict' || !s.enabled) return 'open';
  if (s.commitUntil !== null && now > s.commitUntil) return 'open'; // engagement arrivé à son terme
  if (s.unlockAt === null || now > s.unlockAt + UNLOCK_WINDOW_MIN * 60_000) return 'locked';
  return now >= s.unlockAt ? 'open' : 'waiting';
}

const MODE_RANK: Record<GuardMode, number> = { flexible: 0, discipline: 1, strict: 2 };

/** Vrai si `next` limite moins que `prev`. */
export function loosens(prev: GuardSettings, next: GuardSettings, defaults: string[]): boolean {
  const lost = (a: string[], b: string[]) => a.some((x) => !b.includes(x));
  const limit = (a: number, b: number) => a > 0 && (b === 0 || b > a);
  return (
    (prev.enabled && !next.enabled) ||
    lost(prev.apps, next.apps) ||
    lost(prev.categoryIds ?? defaults, next.categoryIds ?? defaults) ||
    (prev.duringFocus && !next.duringFocus) ||
    (prev.duringSleep && !next.duringSleep) ||
    limit(prev.dailyTotalMin, next.dailyTotalMin) ||
    limit(prev.dailyPerAppMin, next.dailyPerAppMin) ||
    MODE_RANK[next.mode] < MODE_RANK[prev.mode] ||
    (prev.commitUntil ?? 0) > (next.commitUntil ?? 0)
  );
}
