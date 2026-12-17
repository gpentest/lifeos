// Agrégations de haut niveau, pures : à partir de TOUTES les données locales, on calcule
// le tableau de bord, l'historique de discipline, l'XP, les badges et le bilan hebdomadaire.

import { evaluateBadges, type BadgeStatus } from './badges';
import { computeDiscipline, tasksOfDay, type DisciplineScore } from './discipline';
import { addDays, atTime, dayKeyOf, daysInRange, minutesBetween } from './dates';
import { habitsForDay, successRate } from './habits';
import { dayCapacityMin } from './schedule';
import { completionRate, focusMinutes, minutesByCategory, productiveMinutes } from './stats';
import type {
  Category,
  DailyReview,
  FocusSession,
  Goal,
  Habit,
  HabitLog,
  ISODate,
  Milestone,
  Profile,
  Project,
  SkillLog,
  Task,
} from './types';
import { computeXpEvents, levelFromXp, type LevelInfo, type XpEvent } from './xp';

export interface AllData {
  categories: Category[];
  tasks: Task[];
  habits: Habit[];
  habitLogs: HabitLog[];
  goals: Goal[];
  milestones: Milestone[];
  projects: Project[];
  skillLogs: SkillLog[];
  focusSessions: FocusSession[];
  reviews: DailyReview[];
  profile: Profile;
}

const BEDTIME_HABIT = /couch/i; // habitude « Se coucher à une heure raisonnable »

export function dayScore(data: AllData, day: ISODate): DisciplineScore {
  const tasks = tasksOfDay(data.tasks, day, (d) => dayKeyOf(d));
  const habits = habitsForDay(data.habits, data.habitLogs, day);
  const planned = tasks.filter((t) => t.plannedStart && t.plannedEnd);
  const plannedMin = planned.reduce((s, t) => s + minutesBetween(t.plannedStart!, t.plannedEnd!), 0);
  const capacity = dayCapacityMin(data.profile.wakeTime, data.profile.sleepTime);
  const bedtime = habits.find((h) => BEDTIME_HABIT.test(h.habit.title));
  const pomodoros = data.focusSessions.filter((s) => s.mode === 'pomodoro' && s.endedAt && dayKeyOf(new Date(s.startedAt)) === day);
  const suggestedBreaks = pomodoros.reduce((s, p) => s + Math.floor(p.focusedSec / 60 / 25), 0);
  const takenBreaks = pomodoros.reduce((s, p) => s + p.pausesCount, 0);
  return computeDiscipline({
    day,
    tasks,
    habits,
    balance: {
      bedtimeRespected: bedtime ? bedtime.done : undefined,
      breaksRatio: suggestedBreaks > 0 ? takenBreaks / suggestedBreaks : undefined,
      plannedLoadRatio: plannedMin > 0 && capacity > 0 ? plannedMin / capacity : undefined,
    },
  });
}

/** Scores de chaque jour depuis la première donnée (null = jour sans données). */
export function scoreHistory(data: AllData, from: ISODate, to: ISODate): Map<ISODate, number | null> {
  const m = new Map<ISODate, number | null>();
  for (const d of daysInRange(from, to)) m.set(d, dayScore(data, d).score);
  return m;
}

export function firstDataDay(data: AllData, today: ISODate): ISODate {
  const candidates: ISODate[] = [today];
  for (const h of data.habits) candidates.push(dayKeyOf(new Date(h.createdAt)));
  for (const t of data.tasks) {
    if (t.plannedStart) candidates.push(dayKeyOf(new Date(t.plannedStart)));
    if (t.completedAt) candidates.push(dayKeyOf(new Date(t.completedAt)));
    if (t.dueDate) candidates.push(t.dueDate);
  }
  for (const s of data.focusSessions) candidates.push(dayKeyOf(new Date(s.startedAt)));
  for (const r of data.reviews) candidates.push(r.date);
  const min = candidates.sort()[0];
  // plafonné à 400 jours pour garder un calcul instantané
  return min < addDays(today, -400) ? addDays(today, -400) : min;
}

export interface Progression {
  level: LevelInfo;
  events: XpEvent[];
  badges: BadgeStatus[];
  history: Map<ISODate, number | null>;
}

export function progression(data: AllData, today: ISODate): Progression {
  const history = scoreHistory(data, firstDataDay(data, today), today);
  const events = computeXpEvents({ ...data, dailyScores: history });
  const total = events.reduce((s, e) => s + e.points, 0);

  const reviewed = new Set(data.reviews.filter((r) => r.eveningDoneAt).map((r) => r.date));
  const engagedDays = new Set<ISODate>();
  for (const t of data.tasks) if (t.status === 'done' && t.completedAt) engagedDays.add(dayKeyOf(new Date(t.completedAt)));
  for (const l of data.habitLogs) if (l.done) engagedDays.add(l.date);
  const regularDays = new Set([...reviewed].filter((d) => engagedDays.has(d)));

  const reading = new Set<ISODate>();
  const readingCat = data.categories.find((c) => /lecture/i.test(c.name))?.id;
  for (const t of data.tasks) if (readingCat && t.categoryId === readingCat && t.status === 'done' && t.completedAt) reading.add(dayKeyOf(new Date(t.completedAt)));
  const readingHabits = new Set(data.habits.filter((h) => (readingCat && h.categoryId === readingCat) || /lire|lecture/i.test(h.title)).map((h) => h.id));
  for (const l of data.habitLogs) if (l.done && readingHabits.has(l.habitId)) reading.add(l.date);

  const badges = evaluateBadges({
    today,
    dailyScores: history,
    regularDays,
    totalFocusSec: data.focusSessions.filter((s) => s.endedAt).reduce((s, f) => s + f.focusedSec, 0),
    readingDays: reading,
    goalsDone: data.goals.filter((g) => g.status === 'done').length,
    projectsDone: data.projects.filter((p) => p.status === 'done').length,
  });
  return { level: levelFromXp(total), events, badges, history };
}

// ---------- Bilan d'une période ----------

export interface PeriodSummary {
  from: ISODate;
  to: ISODate;
  productiveMin: number;
  learningMin: number;
  focusMin: number;
  sportSessions: number;
  byCategory: { categoryId: string | null; name: string; color: string; minutes: number }[];
  tasks: { done: number; total: number; rate: number | null };
  priorityTasks: { done: number; total: number; rate: number | null };
  habitsRegular: number; // habitudes avec un taux ≥ 70 % sur la période
  habitsTracked: number;
  avgScore: number | null;
  daysWithScore: number;
}

const LEARNING = /études|développement|cyber/i;

export function periodSummary(data: AllData, from: ISODate, to: ISODate, today: ISODate): PeriodSummary {
  const byCat = minutesByCategory(data.tasks, data.focusSessions, from, to);
  const catById = new Map(data.categories.map((c) => [c.id, c]));
  const byCategory = [...byCat.entries()]
    .map(([id, minutes]) => ({
      categoryId: id,
      name: id ? catById.get(id)?.name ?? 'Sans catégorie' : 'Focus libre',
      color: id ? catById.get(id)?.color ?? '#94A3B8' : '#64748B',
      minutes,
    }))
    .sort((a, b) => b.minutes - a.minutes);

  const learningIds = new Set(data.categories.filter((c) => LEARNING.test(c.name)).map((c) => c.id));
  const skillMin = data.skillLogs.filter((l) => l.date >= from && l.date <= to).reduce((s, l) => s + l.minutes, 0);
  const learningMin = [...byCat.entries()].filter(([id]) => id && learningIds.has(id)).reduce((s, [, m]) => s + m, 0) + skillMin;

  const sportId = data.categories.find((c) => /sport/i.test(c.name))?.id;
  const sportHabits = new Set(data.habits.filter((h) => (sportId && h.categoryId === sportId) || /sport/i.test(h.title)).map((h) => h.id));
  // une séance = un jour avec une tâche sport terminée ou une habitude sport faite (pas de double comptage du même jour)
  const sportTaskDays = new Set(
    data.tasks
      .filter((t) => sportId && t.categoryId === sportId && t.status === 'done' && t.completedAt)
      .map((t) => dayKeyOf(new Date(t.completedAt!)))
      .filter((d) => d >= from && d <= to),
  );
  const sportHabitDays = new Set(data.habitLogs.filter((l) => l.done && sportHabits.has(l.habitId) && l.date >= from && l.date <= to).map((l) => l.date));
  const sportSessions = new Set([...sportTaskDays, ...sportHabitDays]).size;

  const periodTasks = daysInRange(from, to).flatMap((d) => tasksOfDay(data.tasks, d, (x) => dayKeyOf(x)));
  const uniqueTasks = [...new Map(periodTasks.map((t) => [t.id, t])).values()];
  const priority = uniqueTasks.filter((t) => t.priority === 1 || (t.top3Date && t.top3Date >= from && t.top3Date <= to));

  const rates = data.habits.filter((h) => h.active).map((h) => successRate(h, data.habitLogs, from, to, today));
  const tracked = rates.filter((r) => r !== null) as number[];

  const scores = daysInRange(from, to).map((d) => dayScore(data, d).score).filter((s): s is number => s !== null);

  return {
    from,
    to,
    productiveMin: productiveMinutes(byCat, data.categories),
    learningMin,
    focusMin: focusMinutes(data.focusSessions, from, to),
    sportSessions,
    byCategory,
    tasks: completionRate(uniqueTasks),
    priorityTasks: completionRate(priority),
    habitsRegular: tracked.filter((r) => r >= 0.7).length,
    habitsTracked: tracked.length,
    avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    daysWithScore: scores.length,
  };
}

export interface WeeklyInsight {
  strengths: string[];
  improvements: string[];
}

/** Points forts / à améliorer, à partir de règles déterministes (aucune donnée inventée). */
export function weeklyInsights(cur: PeriodSummary, prev: PeriodSummary): WeeklyInsight {
  const strengths: string[] = [];
  const improvements: string[] = [];
  if (cur.priorityTasks.rate !== null) {
    if (cur.priorityTasks.rate >= 0.8) strengths.push(`${Math.round(cur.priorityTasks.rate * 100)} % des tâches prioritaires terminées.`);
    else improvements.push('Moins de 80 % des tâches prioritaires terminées : limite ton top 3 à ce qui est vraiment faisable et commence par la plus importante avant 10 h.');
  }
  if (cur.productiveMin > 0 && prev.productiveMin > 0) {
    const delta = (cur.productiveMin - prev.productiveMin) / prev.productiveMin;
    if (delta >= 0.1) strengths.push(`Temps productif en hausse de ${Math.round(delta * 100)} % par rapport à la semaine précédente.`);
    else if (delta <= -0.2) improvements.push(`Temps productif en baisse de ${Math.round(-delta * 100)} % : vérifie si la semaine était plus chargée ou si le planning était trop ambitieux.`);
  }
  if (cur.habitsTracked > 0) {
    if (cur.habitsRegular === cur.habitsTracked) strengths.push('Toutes tes habitudes ont été suivies régulièrement (≥ 70 %).');
    else if (cur.habitsRegular / cur.habitsTracked < 0.5) improvements.push('Moins de la moitié de tes habitudes atteignent 70 % : choisis-en une à consolider en priorité, ou réduis sa cible.');
  }
  if (cur.sportSessions >= 3) strengths.push(`${cur.sportSessions} séances de sport.`);
  else if (cur.sportSessions === 0 && prev.sportSessions > 0) improvements.push('Aucune séance de sport cette semaine : planifie un créneau court (20 min) dès lundi.');
  if (cur.focusMin >= 600) strengths.push(`${Math.round(cur.focusMin / 60)} h de concentration.`);
  return { strengths: strengths.slice(0, 3), improvements: improvements.slice(0, 3) };
}

/** Instant de début / fin de la journée active de l'utilisateur. */
export function dayWindow(profile: Profile, day: ISODate): { start: Date; end: Date } {
  const start = atTime(day, profile.wakeTime);
  let end = atTime(day, profile.sleepTime);
  if (end <= start) end = atTime(addDays(day, 1), profile.sleepTime);
  return { start, end };
}
