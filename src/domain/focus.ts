// Minuteur de concentration fondé sur des horodatages : il reste juste même si l'app
// est suspendue ou tuée (l'état est enregistré et recalculé à la réouverture).

import type { FocusMode, FocusSession } from './types';

export interface FocusState {
  taskId: string | null;
  mode: FocusMode;
  deepWork: boolean;
  plannedMin: number | null; // null = chronomètre / pomodoro sans fin
  workMin: number; // pomodoro : durée d'un cycle de travail
  breakMin: number; // pomodoro : durée d'une pause
  goalText: string;
  startedAt: number;
  phase: 'work' | 'break';
  phaseStartedAt: number;
  /** temps de concentration accumulé avant la phase de travail en cours (ms) */
  focusedMsBefore: number;
  pausedAt: number | null; // pause manuelle
  pausesCount: number; // pauses manuelles + pauses pomodoro prises
  cycles: number; // cycles pomodoro terminés
}

export function startFocus(opts: {
  now: number;
  taskId: string | null;
  mode: FocusMode;
  plannedMin: number | null;
  goalText: string;
  deepWork: boolean;
  workMin?: number;
  breakMin?: number;
}): FocusState {
  return {
    taskId: opts.taskId,
    mode: opts.mode,
    deepWork: opts.deepWork,
    plannedMin: opts.mode === 'stopwatch' ? null : opts.mode === 'pomodoro' ? opts.plannedMin : opts.plannedMin,
    workMin: opts.workMin ?? 25,
    breakMin: opts.breakMin ?? 5,
    goalText: opts.goalText,
    startedAt: opts.now,
    phase: 'work',
    phaseStartedAt: opts.now,
    focusedMsBefore: 0,
    pausedAt: null,
    pausesCount: 0,
    cycles: 0,
  };
}

/** Temps de concentration total (ms) à l'instant `now`. */
export function focusedMs(s: FocusState, now: number): number {
  if (s.phase === 'break') return s.focusedMsBefore;
  const end = s.pausedAt ?? now;
  return s.focusedMsBefore + Math.max(0, end - s.phaseStartedAt);
}

export function pause(s: FocusState, now: number): FocusState {
  if (s.pausedAt || s.phase === 'break') return s;
  return { ...s, pausedAt: now, pausesCount: s.pausesCount + 1 };
}

export function resume(s: FocusState, now: number): FocusState {
  if (!s.pausedAt) return s;
  // la phase reprend là où elle s'était arrêtée : on décale son début de la durée de la pause
  return { ...s, phaseStartedAt: s.phaseStartedAt + (now - s.pausedAt), pausedAt: null };
}

/**
 * Fait avancer les phases pomodoro jusqu'à `now` (travail → pause → travail…).
 * Ne fait rien pour les autres modes ou en pause manuelle.
 */
export function advance(s: FocusState, now: number): FocusState {
  if (s.mode !== 'pomodoro' || s.pausedAt) return s;
  let st = s;
  // boucle bornée : au plus quelques cycles si l'app est restée fermée longtemps
  for (let i = 0; i < 50; i++) {
    const phaseLen = (st.phase === 'work' ? st.workMin : st.breakMin) * 60_000;
    const phaseEnd = st.phaseStartedAt + phaseLen;
    if (now < phaseEnd) break;
    if (st.phase === 'work') {
      st = { ...st, phase: 'break', phaseStartedAt: phaseEnd, focusedMsBefore: st.focusedMsBefore + phaseLen, cycles: st.cycles + 1 };
      if (st.plannedMin != null && st.focusedMsBefore >= st.plannedMin * 60_000) break; // objectif atteint
    } else {
      st = { ...st, phase: 'work', phaseStartedAt: phaseEnd, pausesCount: st.pausesCount + 1 };
    }
  }
  return st;
}

export function skipBreak(s: FocusState, now: number): FocusState {
  if (s.phase !== 'break') return s;
  return { ...s, phase: 'work', phaseStartedAt: now };
}

/** Temps restant (ms) de la phase en cours, ou de la session pour les modes minutés. null = chronomètre. */
export function remainingMs(s: FocusState, now: number): number | null {
  if (s.mode === 'pomodoro') {
    const len = (s.phase === 'work' ? s.workMin : s.breakMin) * 60_000;
    const elapsed = (s.pausedAt ?? now) - s.phaseStartedAt;
    return Math.max(0, len - elapsed);
  }
  if (s.plannedMin == null) return null;
  return Math.max(0, s.plannedMin * 60_000 - focusedMs(s, now));
}

/** La session minutée a-t-elle atteint sa durée prévue ? */
export function isComplete(s: FocusState, now: number): boolean {
  if (s.plannedMin == null) return false;
  return focusedMs(s, now) >= s.plannedMin * 60_000;
}

/** Heure de fin prévue (pour la notification), si la session tourne. */
export function expectedEnd(s: FocusState, now: number): number | null {
  if (s.pausedAt) return null;
  if (s.mode === 'pomodoro') {
    const len = (s.phase === 'work' ? s.workMin : s.breakMin) * 60_000;
    return s.phaseStartedAt + len;
  }
  const r = remainingMs(s, now);
  return r == null ? null : now + r;
}

export function toSession(s: FocusState, now: number): Omit<FocusSession, 'id'> {
  const sec = Math.round(focusedMs(s, now) / 1000);
  return {
    taskId: s.taskId,
    mode: s.deepWork ? 'deep_work' : s.mode,
    plannedMin: s.plannedMin,
    goalText: s.goalText,
    startedAt: new Date(s.startedAt).toISOString(),
    endedAt: new Date(now).toISOString(),
    focusedSec: sec,
    pausesCount: s.pausesCount,
    completed: s.plannedMin == null ? sec >= 60 : sec >= s.plannedMin * 60 * 0.95,
  };
}
