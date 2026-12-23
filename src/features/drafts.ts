import { saveSeries, saveTask } from '@/data/store';
import type { AllData } from '@/domain/aggregate';
import { atTime } from '@/domain/dates';
import { fold, type EventDraft } from '@/domain/parseEvent';
import { DEFAULT_REMINDERS, reminder } from '@/domain/reminders';
import type { Reminder } from '@/domain/types';

export const draftReminders = (d: EventDraft): Reminder[] => (d.isReminder ? [reminder(0)] : DEFAULT_REMINDERS);

export function draftCategoryId(d: EventDraft, data: AllData): string | null {
  if (!d.categoryHint) return null;
  const hint = fold(d.categoryHint);
  return data.categories.find((c) => fold(c.name) === hint)?.id ?? null;
}

/** Enregistre un brouillon confirmé par l'utilisateur. Une répétition exige une heure. */
export async function saveDraft(d: EventDraft, data: AllData): Promise<void> {
  const common = {
    title: d.title,
    notes: '',
    categoryId: draftCategoryId(d, data),
    goalId: null,
    projectId: null,
    skillId: null,
    priority: 2 as const,
    isFixed: d.isFixed,
    reminders: d.time ? draftReminders(d) : [],
  };
  if (d.recurrence) {
    if (!d.time) throw new Error('Choisis une heure pour un événement qui se répète.');
    await saveSeries({ ...common, startTime: d.time, durationMin: d.durationMin, recurrence: d.recurrence, startDate: d.date });
    return;
  }
  const start = d.time ? atTime(d.date, d.time) : null;
  await saveTask({
    ...common,
    estimatedMin: d.durationMin,
    plannedStart: start?.toISOString() ?? null,
    plannedEnd: start ? new Date(start.getTime() + d.durationMin * 60_000).toISOString() : null,
    dueDate: start ? null : d.date,
    top3Date: null,
    remindBeforeMin: null,
  });
}
