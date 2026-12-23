import type { Reminder, Task } from './types';

export const reminder = (offsetMin: number, anchor: Reminder['anchor'] = 'start'): Reminder => ({ anchor, offsetMin, sound: true, vibrate: true });

export const DEFAULT_REMINDERS: Reminder[] = [reminder(10), reminder(0)];

/** Rappels effectifs d'une tâche ; reprend l'unique rappel des tâches créées en V1. */
export function remindersOf(t: Pick<Task, 'reminders' | 'remindBeforeMin'>): Reminder[] {
  if (t.reminders) return t.reminders;
  return t.remindBeforeMin == null ? [] : [reminder(t.remindBeforeMin)];
}

export const reminderKey = (r: Reminder) => `${r.anchor}${r.offsetMin}`;

export function reminderLabel(r: Reminder): string {
  if (r.anchor === 'end') return r.offsetMin === 0 ? 'À la fin' : `${r.offsetMin} min avant la fin`;
  if (r.offsetMin === 0) return 'Au début';
  return r.offsetMin >= 60 && r.offsetMin % 60 === 0 ? `${r.offsetMin / 60} h avant` : `${r.offsetMin} min avant`;
}

/** Garantit un rappel à l'heure du début (utile après un report). */
export function withStartReminder(rs: Reminder[]): Reminder[] {
  return rs.some((r) => r.anchor === 'start' && r.offsetMin === 0) ? rs : [...rs, reminder(0)];
}
