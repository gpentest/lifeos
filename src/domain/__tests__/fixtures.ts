import type { Habit, HabitLog, Task } from '../types';

let n = 0;
export const id = () => `id-${++n}`;

export function task(p: Partial<Task> = {}): Task {
  return {
    id: id(),
    title: 'Tâche',
    notes: '',
    categoryId: null,
    goalId: null,
    projectId: null,
    skillId: null,
    priority: 2,
    estimatedMin: 30,
    plannedStart: null,
    plannedEnd: null,
    dueDate: null,
    actualMin: 0,
    status: 'todo',
    startedAt: null,
    completedAt: null,
    top3Date: null,
    isFixed: false,
    remindBeforeMin: null,
    reminders: null,
    seriesId: null,
    occurrenceDate: null,
    postponeCount: null,
    ...p,
  };
}

export function habit(p: Partial<Habit> = {}): Habit {
  return {
    id: id(),
    title: 'Lire',
    categoryId: null,
    frequency: 'daily',
    daysOfWeek: null,
    targetPerPeriod: 1,
    unit: null,
    targetValue: null,
    reminderTime: null,
    active: true,
    recoveryUntil: null,
    createdAt: new Date(2026, 0, 1, 12).toISOString(),
    ...p,
  };
}

export function log(habitId: string, date: string, done = true, value = 1): HabitLog {
  return { id: id(), habitId, date, value, done, recovery: false };
}

/** Instant local (ms) du 2026-03-10 à hh:mm */
export const at = (hh: number, mm = 0, day = 10) => new Date(2026, 2, day, hh, mm).getTime();
export const iso = (hh: number, mm = 0, day = 10) => new Date(at(hh, mm, day)).toISOString();
