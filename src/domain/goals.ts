import { localDateKey } from './dates';
import { isFutureOccurrence } from './recurrence';
import type { Goal, ISODate, Milestone, Task } from './types';

export interface GoalProgress {
  value: number | null; // 0..1 ; null = aucune donnée et pas d'estimation manuelle
  source: 'computed' | 'manual' | 'none';
  milestonesDone: number;
  milestonesTotal: number;
  tasksDone: number;
  tasksTotal: number;
}

/** Progression calculée : moyenne étapes / tâches liées. Jamais stockée, donc jamais fausse. */
export function goalProgress(goal: Goal, milestones: Milestone[], tasks: Task[], today: ISODate = localDateKey(new Date())): GoalProgress {
  const ms = milestones.filter((m) => m.goalId === goal.id);
  const ts = tasks.filter((t) => t.goalId === goal.id && t.status !== 'skipped' && !isFutureOccurrence(t, today));
  const mDone = ms.filter((m) => m.doneAt).length;
  const tDone = ts.filter((t) => t.status === 'done').length;
  const base = { milestonesDone: mDone, milestonesTotal: ms.length, tasksDone: tDone, tasksTotal: ts.length };
  if (goal.status === 'done') return { value: 1, source: 'computed', ...base };
  const parts: number[] = [];
  if (ms.length) parts.push(mDone / ms.length);
  if (ts.length) parts.push(tDone / ts.length);
  if (parts.length) return { value: parts.reduce((a, b) => a + b, 0) / parts.length, source: 'computed', ...base };
  if (goal.manualProgress != null) return { value: goal.manualProgress, source: 'manual', ...base };
  return { value: null, source: 'none', ...base };
}

/** Progression d'un projet : tâches terminées / tâches (hors annulées). */
export function projectProgress(projectId: string, tasks: Task[], today: ISODate = localDateKey(new Date())): { value: number | null; done: number; total: number } {
  const ts = tasks.filter((t) => t.projectId === projectId && t.status !== 'skipped' && !isFutureOccurrence(t, today));
  const done = ts.filter((t) => t.status === 'done').length;
  return { value: ts.length ? done / ts.length : null, done, total: ts.length };
}

export function isOverdue(deadline: ISODate | null, today: ISODate, status: Goal['status']): boolean {
  return !!deadline && deadline < today && status === 'active';
}
