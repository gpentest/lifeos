import { addDays, atTime, diffDays, isoWeekday, parseDayKey, weekStart } from './dates';
import type { EventSeries, ISODate, Recurrence, Task } from './types';

/** Identifiant stable d'une occurrence : UUID de la série dont les 8 derniers chiffres sont la date AAAAMMJJ. */
export function occurrenceId(seriesId: string, date: ISODate): string {
  return seriesId.slice(0, -8) + date.replace(/-/g, '');
}

export function occursOn(s: Pick<EventSeries, 'recurrence' | 'startDate' | 'endDate'>, day: ISODate): boolean {
  if (day < s.startDate || (s.endDate && day > s.endDate)) return false;
  const r = s.recurrence;
  const every = Math.max(1, r.interval);
  if (r.frequency === 'daily') return diffDays(s.startDate, day) % every === 0;
  if (r.frequency === 'weekly') {
    return r.daysOfWeek.includes(isoWeekday(day)) && (diffDays(weekStart(s.startDate), weekStart(day)) / 7) % every === 0;
  }
  const a = parseDayKey(s.startDate);
  const b = parseDayKey(day);
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  const last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
  return months % every === 0 && b.getDate() === Math.min(a.getDate(), last);
}

/** Occurrences absentes de `known` entre `from` et `to` (inclus). */
export function missingOccurrences(s: EventSeries, known: Set<string>, from: ISODate, to: ISODate): Task[] {
  const out: Task[] = [];
  for (let day = from > s.startDate ? from : s.startDate; day <= to && (!s.endDate || day <= s.endDate); day = addDays(day, 1)) {
    if (!occursOn(s, day)) continue;
    const id = occurrenceId(s.id, day);
    if (known.has(id)) continue;
    const start = atTime(day, s.startTime);
    out.push({
      id,
      title: s.title,
      notes: s.notes,
      categoryId: s.categoryId,
      goalId: s.goalId,
      projectId: s.projectId,
      skillId: s.skillId,
      priority: s.priority,
      estimatedMin: s.durationMin,
      plannedStart: start.toISOString(),
      plannedEnd: new Date(start.getTime() + s.durationMin * 60_000).toISOString(),
      dueDate: null,
      actualMin: 0,
      status: 'todo',
      startedAt: null,
      completedAt: null,
      top3Date: null,
      isFixed: s.isFixed,
      remindBeforeMin: null,
      reminders: s.reminders,
      seriesId: s.id,
      occurrenceDate: day,
      postponeCount: 0,
    });
  }
  return out;
}

const DAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export function describeRecurrence(r: Recurrence): string {
  const n = Math.max(1, r.interval);
  if (r.frequency === 'daily') return n === 1 ? 'Tous les jours' : `Tous les ${n} jours`;
  if (r.frequency === 'monthly') return n === 1 ? 'Tous les mois' : `Tous les ${n} mois`;
  const days = [...r.daysOfWeek].sort((a, b) => a - b);
  const suffix = n === 1 ? '' : ` (toutes les ${n} semaines)`;
  if (days.length === 7) return `Tous les jours${suffix}`;
  if (days.join() === '1,2,3,4,5') return `Du lundi au vendredi${suffix}`;
  const names = days.map((d) => DAY_NAMES[d - 1]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0] ?? '';
  return `Chaque ${list}${suffix}`;
}

/** Occurrence à venir et pas encore faite : à ne pas compter dans une progression ni dans une liste de travail. */
export function isFutureOccurrence(t: Pick<Task, 'seriesId' | 'occurrenceDate' | 'status'>, today: ISODate): boolean {
  return !!t.seriesId && !!t.occurrenceDate && t.occurrenceDate > today && t.status === 'todo';
}
