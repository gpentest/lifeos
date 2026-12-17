import { dayKeyOf } from './dates';
import type { Category, FocusSession, ISODate, Task } from './types';

/**
 * Temps réel par catégorie sur [from, to].
 * Règle anti double comptage : une session focus liée à une tâche ajoute son temps
 * à `actualMin` de la tâche à la fin de la session ; on ne compte donc ici que
 * `actualMin` des tâches terminées + les sessions focus NON liées (« focus libre »).
 */
export function minutesByCategory(
  tasks: Task[],
  sessions: FocusSession[],
  from: ISODate,
  to: ISODate,
): Map<string | null, number> {
  const out = new Map<string | null, number>();
  const add = (k: string | null, m: number) => m > 0 && out.set(k, (out.get(k) ?? 0) + m);
  for (const t of tasks) {
    if (t.status !== 'done' || !t.completedAt) continue;
    const d = dayKeyOf(new Date(t.completedAt));
    if (d < from || d > to) continue;
    add(t.categoryId, t.actualMin);
  }
  for (const s of sessions) {
    if (s.taskId || !s.endedAt) continue;
    const d = dayKeyOf(new Date(s.startedAt));
    if (d < from || d > to) continue;
    add(null, s.focusedSec / 60);
  }
  return out;
}

export function productiveMinutes(byCat: Map<string | null, number>, categories: Category[]): number {
  const kind = new Map(categories.map((c) => [c.id, c.kind]));
  let total = 0;
  for (const [id, m] of byCat) if (id === null || kind.get(id) === 'productive') total += m;
  return total;
}

export function focusMinutes(sessions: FocusSession[], from: ISODate, to: ISODate): number {
  return sessions
    .filter((s) => s.endedAt)
    .filter((s) => {
      const d = dayKeyOf(new Date(s.startedAt));
      return d >= from && d <= to;
    })
    .reduce((sum, s) => sum + s.focusedSec / 60, 0);
}

export interface CompletionRate {
  done: number;
  total: number;
  rate: number | null;
}

export function completionRate(tasks: Task[]): CompletionRate {
  const counted = tasks.filter((t) => t.status !== 'skipped');
  const done = counted.filter((t) => t.status === 'done').length;
  return { done, total: counted.length, rate: counted.length ? done / counted.length : null };
}

/** Histogramme des minutes de focus par heure de la journée (0..23). */
export function focusByHour(sessions: FocusSession[]): number[] {
  const hours = new Array<number>(24).fill(0);
  for (const s of sessions) {
    if (!s.endedAt) continue;
    hours[new Date(s.startedAt).getHours()] += s.focusedSec / 60;
  }
  return hours;
}
