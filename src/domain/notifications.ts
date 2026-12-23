import { addDays, atTime, dayKeyOf, formatClock, isInTimeRange } from './dates';
import { isDueOn } from './habits';
import { reminderKey, remindersOf } from './reminders';
import type { DailyReview, Habit, HabitLog, Profile, Task } from './types';

/** Boutons proposés dans la notification (voir notifications/scheduler.ts). */
export type NotificationActions = 'start' | 'end' | null;

export interface PlannedNotification {
  key: string;
  at: number; // ms epoch
  title: string;
  body: string;
  route: string; // écran à ouvrir au toucher
  taskId: string | null;
  actions: NotificationActions;
  sound: boolean;
  vibrate: boolean;
  /** Ce que la voix doit annoncer ; null = jamais à voix haute. */
  speak: { title: string; kind: 'before' | 'start' | 'end'; minutes: number; until: number | null; message: string | null } | null;
}

const MERGE_WINDOW_MIN = 15;
export const HORIZON_HOURS = 48; // invitations automatiques (bilan, préparation du matin)
export const CHOSEN_HORIZON_DAYS = 14; // rappels choisis : ils tiennent même si l'app n'est pas ouverte pendant plusieurs jours

/**
 * Calcule les notifications locales à venir.
 * - Rappels CHOISIS par l'utilisateur (événements, habitudes) : toujours émis à l'heure demandée.
 * - Invitations AUTOMATIQUES (préparation du matin, bilan) : heures silencieuses, plafond quotidien et fusion à moins de 15 min.
 * Aucun rappel pour ce qui est déjà fait. `limit` : nombre maximal accepté par le système (64 sur iOS).
 */
export function planNotifications(input: {
  now: number;
  profile: Profile;
  tasks: Task[];
  habits: Habit[];
  habitLogs: HabitLog[];
  reviews: DailyReview[];
  limit?: number;
}): PlannedNotification[] {
  const { now, profile, tasks, habits, habitLogs, reviews, limit = 60 } = input;
  const chosenUntil = now + CHOSEN_HORIZON_DAYS * 86_400_000;
  const chosen: PlannedNotification[] = [];
  const auto: PlannedNotification[] = [];

  for (const t of tasks) {
    if (!t.plannedStart || t.status === 'done' || t.status === 'skipped') continue;
    const start = new Date(t.plannedStart).getTime();
    const end = t.plannedEnd ? new Date(t.plannedEnd).getTime() : null;
    if ((end ?? start) <= now || start > chosenUntil + 86_400_000) continue;
    for (const r of remindersOf(t)) {
      const anchor = r.anchor === 'start' ? start : end;
      if (anchor == null) continue;
      if (r.anchor === 'start' && t.status === 'in_progress') continue; // déjà commencée
      chosen.push({
        key: `task:${t.id}:${reminderKey(r)}`,
        at: anchor - r.offsetMin * 60_000,
        title:
          r.anchor === 'end'
            ? r.offsetMin === 0 ? `Fin prévue : ${t.title}` : `Encore ${r.offsetMin} min : ${t.title}`
            : r.offsetMin === 0 ? `C’est l’heure : ${t.title}` : `Dans ${r.offsetMin} min : ${t.title}`,
        body: r.anchor === 'end' ? `Fin prévue à ${formatClock(new Date(anchor))}.` : `Début prévu à ${formatClock(new Date(start))}.`,
        route: `/task/${t.id}`,
        taskId: t.id,
        actions: r.anchor,
        sound: r.sound,
        vibrate: r.vibrate,
        speak:
          r.voice === false
            ? null
            : { title: t.title, kind: r.anchor === 'end' ? 'end' : r.offsetMin ? 'before' : 'start', minutes: r.offsetMin, until: end, message: r.message?.trim() || null },
      });
    }
  }

  const base = { taskId: null, actions: null, sound: true, vibrate: true, speak: null } as const;
  const today = dayKeyOf(new Date(now));
  for (let i = 0; i <= CHOSEN_HORIZON_DAYS; i++) {
    const day = addDays(today, i);
    for (const h of habits) {
      if (!h.reminderTime || !isDueOn(h, day)) continue;
      if (habitLogs.some((l) => l.habitId === h.id && l.date === day && l.done)) continue;
      chosen.push({
        ...base,
        key: `habit:${h.id}:${day}`,
        at: atTime(day, h.reminderTime).getTime(),
        title: h.title,
        body: h.targetValue ? `Objectif du jour : ${h.targetValue} ${h.unit ?? ''}`.trim() : 'N’oublie pas ton habitude du jour.',
        route: '/(tabs)',
        speak: { title: h.title, kind: 'start', minutes: 0, until: null, message: null },
      });
    }
    if (i > 2) continue;
    const review = reviews.find((r) => r.date === day);
    if (!review?.eveningDoneAt) {
      const sleep = atTime(day, profile.sleepTime).getTime();
      auto.push({ ...base, key: `review:${day}`, at: sleep - 90 * 60_000, title: 'Daily Review', body: 'Fais le bilan de ta journée et prépare demain (3 min).', route: '/review' });
    }
    if (!review?.morningDoneAt) {
      auto.push({ ...base, key: `morning:${day}`, at: atTime(day, profile.wakeTime).getTime() + 15 * 60_000, title: 'Prépare ta journée', body: 'Consulte tes objectifs et choisis tes 3 priorités.', route: '/review?mode=morning' });
    }
  }

  const inQuiet = (ms: number) =>
    !!profile.quietStart && !!profile.quietEnd && isInTimeRange(formatClock(new Date(ms)), profile.quietStart, profile.quietEnd);

  // Fusion des invitations automatiques proches, puis plafond quotidien.
  const groups: PlannedNotification[][] = [];
  for (const n of auto.filter((x) => x.at > now && x.at <= now + HORIZON_HOURS * 3_600_000 && !inQuiet(x.at)).sort((a, b) => a.at - b.at)) {
    const g = groups[groups.length - 1];
    if (g && n.at - g[0].at < MERGE_WINDOW_MIN * 60_000) g.push(n);
    else groups.push([n]);
  }
  const perDay = new Map<string, number>();
  const autoKept = groups
    .map((g) => (g.length === 1 ? g[0] : { ...g[0], key: g.map((n) => n.key).join('+'), title: 'À venir', body: g.map((n) => `• ${n.title}`).join('\n') }))
    .filter((n) => {
      const d = dayKeyOf(new Date(n.at));
      const count = perDay.get(d) ?? 0;
      perDay.set(d, count + 1);
      return count < profile.maxNotifsPerDay;
    });

  return [...chosen.filter((n) => n.at > now && n.at <= chosenUntil), ...autoKept].sort((a, b) => a.at - b.at).slice(0, limit);
}
