import { BREAK_AFTER_MIN, MEALS_MIN, OVERLOAD_RATIO, ROUTINE_MIN } from './config';
import { hmToMin } from './dates';
import type { Priority } from './types';

const MIN = 60_000;

export interface Block {
  id: string;
  start: number; // ms epoch
  end: number; // ms epoch
  isFixed: boolean;
  priority: Priority;
  isTop3: boolean;
  productive: boolean;
}

export interface Conflict {
  a: string;
  b: string;
  kind: 'overlap' | 'tight'; // tight = pas de marge suffisante entre les deux
}

/** Conflits deux à deux. `overlap` = chevauchement réel, `tight` = marge < bufferMin. */
export function detectConflicts(blocks: Block[], bufferMin: number): Conflict[] {
  const sorted = [...blocks].sort((x, y) => x.start - y.start || x.end - y.end);
  const out: Conflict[] = [];
  const buf = bufferMin * MIN;
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      // tri par début : si b commence après la marge de a, les suivants aussi.
      if (b.start >= a.end + buf) break;
      out.push({ a: a.id, b: b.id, kind: b.start < a.end ? 'overlap' : 'tight' });
    }
  }
  return out;
}

/** Conflits d'un bloc candidat avec les blocs existants (édition / déplacement). */
export function conflictsFor(candidate: Block, others: Block[], bufferMin: number): Conflict[] {
  return detectConflicts([candidate, ...others.filter((o) => o.id !== candidate.id)], bufferMin).filter(
    (c) => c.a === candidate.id || c.b === candidate.id,
  );
}

/**
 * Premier créneau libre d'au moins `durationMin` entre `from` et `until`,
 * en respectant une marge `bufferMin` avant et après chaque bloc occupé.
 */
export function findFreeSlot(
  occupied: Pick<Block, 'start' | 'end'>[],
  durationMin: number,
  from: number,
  until: number,
  bufferMin: number,
): { start: number; end: number } | null {
  const dur = durationMin * MIN;
  const buf = bufferMin * MIN;
  const sorted = [...occupied].filter((b) => b.end + buf > from && b.start - buf < until).sort((x, y) => x.start - y.start);
  let cursor = from;
  for (const b of sorted) {
    if (cursor + dur + buf <= b.start) {
      return cursor + dur <= until ? { start: cursor, end: cursor + dur } : null;
    }
    cursor = Math.max(cursor, b.end + buf);
  }
  return cursor + dur <= until ? { start: cursor, end: cursor + dur } : null;
}

/** Temps réellement disponible pour des activités dans une journée (minutes). */
export function dayCapacityMin(wakeTime: string, sleepTime: string): number {
  let awake = hmToMin(sleepTime) - hmToMin(wakeTime);
  if (awake <= 0) awake += 24 * 60;
  return Math.max(0, awake - ROUTINE_MIN - MEALS_MIN);
}

export interface LoadReport {
  plannedMin: number;
  productiveMin: number;
  capacityMin: number;
  ratio: number; // planifié / capacité
  overloaded: boolean;
}

export function dayLoad(blocks: Block[], capacityMin: number): LoadReport {
  const plannedMin = blocks.reduce((s, b) => s + (b.end - b.start) / MIN, 0);
  const productiveMin = blocks.filter((b) => b.productive).reduce((s, b) => s + (b.end - b.start) / MIN, 0);
  const ratio = capacityMin > 0 ? plannedMin / capacityMin : plannedMin > 0 ? Infinity : 0;
  return { plannedMin, productiveMin, capacityMin, ratio, overloaded: ratio > OVERLOAD_RATIO };
}

/** Indices des blocs après lesquels une pause devrait être insérée (90 min productives d'affilée). */
export function suggestBreaks(blocks: Block[], minGapForBreakMin = 15): string[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  const out: string[] = [];
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i];
    const prev = sorted[i - 1];
    if (prev && (b.start - prev.end) / MIN >= minGapForBreakMin) run = 0;
    run += b.productive ? (b.end - b.start) / MIN : 0;
    if (run >= BREAK_AFTER_MIN) {
      out.push(b.id);
      run = 0;
    }
  }
  return out;
}

export interface ReplanInput {
  now: number;
  dayEnd: number; // heure de fin de journée (coucher - routine)
  bufferMin: number;
  /** Blocs restants du jour (non terminés). Les fixes ne bougent pas. */
  remaining: Block[];
  /** Fenêtre et blocs de demain pour accueillir les reports. */
  tomorrow: { start: number; end: number; blocks: Block[]; capacityMin: number };
}

export interface ReplanResult {
  moved: { id: string; start: number; end: number }[];
  deferred: { id: string; start: number | null; end: number | null }[]; // null = à planifier demain sans horaire
  unchanged: string[];
}

/**
 * Réorganise le reste de la journée à partir de `now` (algorithme glouton déterministe).
 * Si tout ne tient pas, reporte d'abord les tâches de plus faible priorité hors top 3.
 * Ne modifie rien : renvoie une proposition à valider par l'utilisateur.
 */
export function replanDay(input: ReplanInput): ReplanResult {
  const { now, dayEnd, bufferMin, remaining, tomorrow } = input;
  const fixed = remaining.filter((b) => b.isFixed);
  let movable = remaining
    .filter((b) => !b.isFixed)
    .sort((a, b) => a.start - b.start || a.priority - b.priority);
  const from = roundUpTo5(now);
  const toDefer: Block[] = [];

  const tryPlace = (set: Block[]) => {
    const placed: { block: Block; start: number; end: number }[] = [];
    for (const b of set) {
      const dur = (b.end - b.start) / MIN;
      const occ = [...fixed, ...placed.map((p) => ({ start: p.start, end: p.end }))];
      const slot = findFreeSlot(occ, dur, from, dayEnd, bufferMin);
      if (!slot) return { ok: false as const, placed };
      placed.push({ block: b, ...slot });
    }
    return { ok: true as const, placed };
  };

  let attempt = tryPlace(movable);
  while (!attempt.ok && movable.length > 0) {
    const victim = pickVictim(movable);
    toDefer.push(victim);
    movable = movable.filter((b) => b.id !== victim.id);
    attempt = tryPlace(movable);
  }

  const moved: ReplanResult['moved'] = [];
  const unchanged: string[] = fixed.map((b) => b.id);
  for (const p of attempt.placed) {
    if (p.start === p.block.start && p.end === p.block.end) unchanged.push(p.block.id);
    else moved.push({ id: p.block.id, start: p.start, end: p.end });
  }

  // Reports sur demain, sans dépasser le seuil de surcharge.
  const deferred: ReplanResult['deferred'] = [];
  const tomorrowOcc: Pick<Block, 'start' | 'end'>[] = [...tomorrow.blocks];
  let tomorrowLoad = tomorrow.blocks.reduce((s, b) => s + (b.end - b.start) / MIN, 0);
  const limit = tomorrow.capacityMin * OVERLOAD_RATIO;
  for (const b of toDefer.sort((x, y) => x.priority - y.priority)) {
    const dur = (b.end - b.start) / MIN;
    const slot = tomorrowLoad + dur <= limit ? findFreeSlot(tomorrowOcc, dur, tomorrow.start, tomorrow.end, bufferMin) : null;
    if (slot) {
      tomorrowOcc.push(slot);
      tomorrowLoad += dur;
      deferred.push({ id: b.id, ...slot });
    } else {
      deferred.push({ id: b.id, start: null, end: null });
    }
  }
  return { moved, deferred, unchanged };
}

function pickVictim(blocks: Block[]): Block {
  const pool = blocks.some((b) => !b.isTop3) ? blocks.filter((b) => !b.isTop3) : blocks;
  // plus faible priorité (chiffre le plus élevé), puis la plus tardive
  return [...pool].sort((a, b) => b.priority - a.priority || b.start - a.start)[0];
}

function roundUpTo5(ms: number): number {
  const step = 5 * MIN;
  return Math.ceil(ms / step) * step;
}
