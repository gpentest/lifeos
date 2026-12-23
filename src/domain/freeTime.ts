import { FREE_SLOT_MIN } from './config';
import type { Category, Task } from './types';

export interface Slot {
  start: number;
  end: number;
}

/** Un événement « Temps libre » ne rend pas occupé ; tout autre événement planifié et non clos, si. */
export function busySlots(tasks: Task[], categories: Category[]): (Slot & { taskId: string })[] {
  const free = new Set(categories.filter((c) => /temps libre/i.test(c.name)).map((c) => c.id));
  return tasks
    .filter((t) => t.plannedStart && t.plannedEnd && t.status !== 'done' && t.status !== 'skipped' && !(t.categoryId && free.has(t.categoryId)))
    .map((t) => ({ taskId: t.id, start: new Date(t.plannedStart!).getTime(), end: new Date(t.plannedEnd!).getTime() }));
}

/** Créneaux libres entre `from` et `to` (bornes de la journée active), d'au moins FREE_SLOT_MIN minutes. */
export function freeSlots(busy: Slot[], from: number, to: number, minMin = FREE_SLOT_MIN): Slot[] {
  const out: Slot[] = [];
  let cursor = from;
  const push = (end: number) => {
    if (end - cursor >= minMin * 60_000) out.push({ start: cursor, end });
  };
  for (const b of [...busy].sort((a, z) => a.start - z.start)) {
    if (b.end <= cursor) continue;
    if (b.start >= to) break;
    if (b.start > cursor) push(b.start);
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < to) push(to);
  return out;
}

export interface FreeStatus {
  state: 'free' | 'busy' | 'focus' | 'sleep';
  until: number | null; // fin de l'état actuel
  totalMin: number; // temps libre restant aujourd'hui
  taskId: string | null; // activité en cours
}

export function freeStatus(input: { now: number; dayStart: number; dayEnd: number; busy: (Slot & { taskId: string })[]; focusActive: boolean }): FreeStatus {
  const { now, dayStart, dayEnd, busy, focusActive } = input;
  const slots = freeSlots(busy, Math.max(now, dayStart), dayEnd);
  const totalMin = Math.round(slots.reduce((s, x) => s + x.end - x.start, 0) / 60_000);
  if (focusActive) return { state: 'focus', until: null, totalMin, taskId: null };
  if (now < dayStart) return { state: 'sleep', until: dayStart, totalMin, taskId: null };
  if (now >= dayEnd) return { state: 'sleep', until: null, totalMin: 0, taskId: null };
  const current = busy.filter((b) => b.start <= now && b.end > now).sort((a, b) => b.end - a.end)[0];
  if (current) return { state: 'busy', until: current.end, totalMin, taskId: current.taskId };
  const next = busy.filter((b) => b.start > now).sort((a, b) => a.start - b.start)[0];
  return { state: 'free', until: next && next.start < dayEnd ? next.start : dayEnd, totalMin, taskId: null };
}
