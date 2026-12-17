import { addDays, atTime, dayKeyOf, formatClock, isInTimeRange } from './dates';
import { isDueOn } from './habits';
import type { DailyReview, Habit, HabitLog, Profile, Task } from './types';

export interface PlannedNotification {
  key: string;
  at: number; // ms epoch
  title: string;
  body: string;
  route: string; // écran à ouvrir au toucher
}

const MERGE_WINDOW_MIN = 15;
export const HORIZON_HOURS = 48;

/**
 * Calcule les notifications locales des 48 prochaines heures.
 * Règles : rien dans les heures silencieuses, plafond quotidien, fusion des rappels à moins de 15 min,
 * aucun rappel pour ce qui est déjà fait.
 */
export function planNotifications(input: {
  now: number;
  profile: Profile;
  tasks: Task[];
  habits: Habit[];
  habitLogs: HabitLog[];
  reviews: DailyReview[];
}): PlannedNotification[] {
  const { now, profile, tasks, habits, habitLogs, reviews } = input;
  const until = now + HORIZON_HOURS * 3_600_000;
  const raw: PlannedNotification[] = [];

  for (const t of tasks) {
    if (!t.plannedStart || t.remindBeforeMin == null || t.status === 'done' || t.status === 'skipped') continue;
    const at = new Date(t.plannedStart).getTime() - t.remindBeforeMin * 60_000;
    raw.push({
      key: `task:${t.id}`,
      at,
      title: t.remindBeforeMin === 0 ? `C’est l’heure : ${t.title}` : `Dans ${t.remindBeforeMin} min : ${t.title}`,
      body: `Début prévu à ${formatClock(new Date(t.plannedStart))}.`,
      route: `/task/${t.id}`,
    });
  }

  const today = dayKeyOf(new Date(now));
  for (const day of [today, addDays(today, 1), addDays(today, 2)]) {
    for (const h of habits) {
      if (!h.reminderTime || !isDueOn(h, day)) continue;
      if (habitLogs.some((l) => l.habitId === h.id && l.date === day && l.done)) continue;
      raw.push({
        key: `habit:${h.id}:${day}`,
        at: atTime(day, h.reminderTime).getTime(),
        title: h.title,
        body: h.targetValue ? `Objectif du jour : ${h.targetValue} ${h.unit ?? ''}`.trim() : 'N’oublie pas ton habitude du jour.',
        route: '/(tabs)',
      });
    }
    const review = reviews.find((r) => r.date === day);
    if (!review?.eveningDoneAt) {
      const sleep = atTime(day, profile.sleepTime).getTime();
      raw.push({ key: `review:${day}`, at: sleep - 90 * 60_000, title: 'Daily Review', body: 'Fais le bilan de ta journée et prépare demain (3 min).', route: '/review' });
    }
    if (!review?.morningDoneAt) {
      raw.push({ key: `morning:${day}`, at: atTime(day, profile.wakeTime).getTime() + 15 * 60_000, title: 'Prépare ta journée', body: 'Consulte tes objectifs et choisis tes 3 priorités.', route: '/review?mode=morning' });
    }
  }

  const inQuiet = (ms: number) =>
    !!profile.quietStart && !!profile.quietEnd && isInTimeRange(formatClock(new Date(ms)), profile.quietStart, profile.quietEnd);

  const candidates = raw.filter((n) => n.at > now && n.at <= until && !inQuiet(n.at)).sort((a, b) => a.at - b.at);

  // fusion des rappels proches (moins de 15 min d'écart) en une seule notification
  const groups: PlannedNotification[][] = [];
  for (const n of candidates) {
    const g = groups[groups.length - 1];
    if (g && n.at - g[0].at < MERGE_WINDOW_MIN * 60_000) g.push(n);
    else groups.push([n]);
  }
  const merged: PlannedNotification[] = groups.map((g) =>
    g.length === 1
      ? g[0]
      : { key: g.map((n) => n.key).join('+'), at: g[0].at, title: 'À venir', body: g.map((n) => `• ${n.title}`).join('\n'), route: g[0].route },
  );

  // plafond quotidien
  const perDay = new Map<string, number>();
  return merged.filter((n) => {
    const d = dayKeyOf(new Date(n.at));
    const count = perDay.get(d) ?? 0;
    if (count >= profile.maxNotifsPerDay) return false;
    perDay.set(d, count + 1);
    return true;
  });
}
