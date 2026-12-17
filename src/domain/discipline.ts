import {
  ADHERENCE_ON_TIME_MIN,
  ADHERENCE_ZERO_MIN,
  OVERLOAD_RATIO,
  PRIORITY_WEIGHT,
  SCORE_WEIGHTS,
  TOP3_MULTIPLIER,
} from './config';
import { minutesBetween } from './dates';
import type { HabitDayItem } from './habits';
import type { ISODate, Task } from './types';

export interface ComponentScore {
  value: number | null; // 0..1, null = pas de données ce jour
  done: number;
  total: number;
  detail: string;
}

export interface DisciplineScore {
  score: number | null; // 0..100, null = journée sans données
  commitments: ComponentScore;
  habits: ComponentScore;
  adherence: ComponentScore;
  balance: ComponentScore;
}

export interface DisciplineInput {
  day: ISODate;
  /** Tâches prévues pour ce jour (planifiées ce jour, échéance ce jour, ou top 3 du jour). */
  tasks: Task[];
  habits: HabitDayItem[];
  /** Facteurs d'équilibre disponibles, chacun 0..1 ; omettre ceux qu'on ne suit pas. */
  balance: {
    bedtimeRespected?: boolean;
    breaksRatio?: number; // pauses prises / pauses suggérées pendant le focus
    plannedLoadRatio?: number; // planifié / capacité
  };
}

export function taskWeight(t: Task, day: ISODate): number {
  return PRIORITY_WEIGHT[t.priority] * (t.top3Date === day ? TOP3_MULTIPLIER : 1);
}

/** Retard → score 1 (≤ 15 min) décroissant linéairement jusqu'à 0 (≥ 60 min). */
export function punctuality(lateMin: number): number {
  if (lateMin <= ADHERENCE_ON_TIME_MIN) return 1;
  if (lateMin >= ADHERENCE_ZERO_MIN) return 0;
  return 1 - (lateMin - ADHERENCE_ON_TIME_MIN) / (ADHERENCE_ZERO_MIN - ADHERENCE_ON_TIME_MIN);
}

export function computeDiscipline(input: DisciplineInput): DisciplineScore {
  const { day, tasks, habits, balance } = input;

  // 1. Engagements
  // Une tâche « skipped » a été consciemment reportée ou annulée : elle n'est pas comptée comme manquée.
  const counted = tasks.filter((t) => t.status !== 'skipped');
  let wTotal = 0;
  let wDone = 0;
  for (const t of counted) {
    const w = taskWeight(t, day);
    wTotal += w;
    if (t.status === 'done') wDone += w;
  }
  const commitments: ComponentScore = {
    value: counted.length ? wDone / wTotal : null,
    done: counted.filter((t) => t.status === 'done').length,
    total: counted.length,
    detail: 'tâches terminées (pondérées par priorité, top 3 ×2)',
  };

  // 2. Habitudes
  const hTotal = habits.reduce((s, h) => s + h.weight, 0);
  const hDone = habits.reduce((s, h) => s + (h.done ? h.weight : 0), 0);
  const habitsC: ComponentScore = {
    value: habits.length ? hDone / hTotal : null,
    done: habits.filter((h) => h.done).length,
    total: habits.length,
    detail: 'habitudes respectées',
  };

  // 3. Respect du plan : blocs planifiés et faits, ponctualité pondérée par la durée
  let aw = 0;
  let as = 0;
  let aCount = 0;
  for (const t of tasks) {
    if (t.status !== 'done' || !t.plannedStart || !t.plannedEnd) continue;
    const startedAt = t.startedAt ?? t.completedAt;
    if (!startedAt) continue;
    const dur = Math.max(1, minutesBetween(t.plannedStart, t.plannedEnd));
    const late = Math.max(0, minutesBetween(t.plannedStart, startedAt));
    aw += dur;
    as += dur * punctuality(late);
    aCount++;
  }
  const adherence: ComponentScore = {
    value: aCount ? as / aw : null,
    done: aCount,
    total: aCount,
    detail: 'activités commencées à l’heure prévue',
  };

  // 4. Équilibre
  const parts: number[] = [];
  if (balance.bedtimeRespected !== undefined) parts.push(balance.bedtimeRespected ? 1 : 0);
  if (balance.breaksRatio !== undefined) parts.push(Math.min(1, Math.max(0, balance.breaksRatio)));
  if (balance.plannedLoadRatio !== undefined && balance.plannedLoadRatio > 0) {
    parts.push(balance.plannedLoadRatio <= OVERLOAD_RATIO ? 1 : Math.max(0, 1 - (balance.plannedLoadRatio - OVERLOAD_RATIO) * 2));
  }
  const balanceC: ComponentScore = {
    value: parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null,
    done: parts.filter((p) => p >= 1).length,
    total: parts.length,
    detail: 'équilibre : coucher, pauses, charge raisonnable',
  };

  const comps: [ComponentScore, number][] = [
    [commitments, SCORE_WEIGHTS.commitments],
    [habitsC, SCORE_WEIGHTS.habits],
    [adherence, SCORE_WEIGHTS.adherence],
    [balanceC, SCORE_WEIGHTS.balance],
  ];
  const present = comps.filter(([c]) => c.value !== null);
  // Seul l'équilibre ne suffit pas à faire un score : il faut au moins un engagement ou une habitude.
  const hasCore = commitments.value !== null || habitsC.value !== null;
  const score = hasCore && present.length
    ? Math.round((present.reduce((s, [c, w]) => s + (c.value as number) * w, 0) / present.reduce((s, [, w]) => s + w, 0)) * 100)
    : null;

  return { score, commitments, habits: habitsC, adherence, balance: balanceC };
}

/** Tâches qui « appartiennent » à un jour : planifiées ce jour, échéance ce jour, ou top 3 du jour. */
export function tasksOfDay(tasks: Task[], day: ISODate, dayKeyOf: (d: Date) => ISODate): Task[] {
  return tasks.filter(
    (t) =>
      (t.plannedStart && dayKeyOf(new Date(t.plannedStart)) === day) ||
      (!t.plannedStart && t.dueDate === day) ||
      t.top3Date === day,
  );
}
