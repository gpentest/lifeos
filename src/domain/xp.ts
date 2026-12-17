import { DISCIPLINED_DAY_THRESHOLD, XP } from './config';
import { dayKeyOf } from './dates';
import type { DailyReview, FocusSession, Goal, HabitLog, ISODate, Milestone, Project, SkillLog, Task } from './types';

/**
 * L'XP est entièrement DÉRIVÉE des données : on la recalcule au lieu de la stocker.
 * Avantages : jamais de double comptage, décocher une tâche retire l'XP, historique auditable.
 */
export interface XpEvent {
  date: ISODate;
  source: 'task' | 'top3' | 'habit' | 'focus' | 'break' | 'review' | 'morning' | 'disciplined_day' | 'skill' | 'milestone' | 'goal' | 'project';
  refId: string;
  points: number;
}

export interface XpInput {
  tasks: Task[];
  habitLogs: HabitLog[];
  focusSessions: FocusSession[];
  reviews: DailyReview[];
  skillLogs: SkillLog[];
  milestones: Milestone[];
  goals: Goal[];
  projects: Project[];
  dailyScores: Map<ISODate, number | null>;
}

export function computeXpEvents(input: XpInput): XpEvent[] {
  const ev: XpEvent[] = [];
  const day = (iso: string) => dayKeyOf(new Date(iso));

  for (const t of input.tasks) {
    if (t.status !== 'done' || !t.completedAt) continue;
    const d = day(t.completedAt);
    ev.push({ date: d, source: 'task', refId: t.id, points: XP.taskByPriority[t.priority] });
    if (t.top3Date === d) ev.push({ date: d, source: 'top3', refId: t.id, points: XP.top3Bonus });
  }

  for (const l of input.habitLogs) if (l.done) ev.push({ date: l.date, source: 'habit', refId: l.id, points: XP.habit });

  // Focus : 1 pt / 5 min, rendement nul au-delà de 4 h dans la journée ; pauses plafonnées.
  const focusByDay = new Map<ISODate, FocusSession[]>();
  for (const s of input.focusSessions) {
    if (!s.endedAt) continue;
    const d = day(s.startedAt);
    focusByDay.set(d, [...(focusByDay.get(d) ?? []), s]);
  }
  for (const [d, sessions] of focusByDay) {
    let usedMin = 0;
    let breaks = 0;
    for (const s of sessions.sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
      const min = s.focusedSec / 60;
      const eligible = Math.max(0, Math.min(min, XP.focusDailyCapMin - usedMin));
      usedMin += min;
      const pts = Math.floor(eligible / 5) * XP.focusPer5Min;
      if (pts > 0) ev.push({ date: d, source: 'focus', refId: s.id, points: pts });
      if (s.mode === 'pomodoro' && s.pausesCount > 0 && breaks < XP.breakDailyCap) {
        const n = Math.min(s.pausesCount, XP.breakDailyCap - breaks);
        breaks += n;
        ev.push({ date: d, source: 'break', refId: s.id, points: n * XP.breakTaken });
      }
    }
  }

  for (const r of input.reviews) {
    if (r.eveningDoneAt) ev.push({ date: r.date, source: 'review', refId: r.id, points: XP.review });
    if (r.morningDoneAt) ev.push({ date: r.date, source: 'morning', refId: r.id, points: XP.morning });
  }

  for (const [d, score] of input.dailyScores) {
    if (score !== null && score >= DISCIPLINED_DAY_THRESHOLD) {
      ev.push({ date: d, source: 'disciplined_day', refId: d, points: XP.disciplinedDay });
    }
  }

  const skillPerDay = new Map<ISODate, number>();
  for (const l of [...input.skillLogs].sort((a, b) => a.date.localeCompare(b.date))) {
    const n = skillPerDay.get(l.date) ?? 0;
    if (n >= XP.skillDailyCap || l.minutes <= 0) continue;
    skillPerDay.set(l.date, n + 1);
    ev.push({ date: l.date, source: 'skill', refId: l.id, points: XP.skillPractice });
  }

  for (const m of input.milestones) if (m.doneAt) ev.push({ date: day(m.doneAt), source: 'milestone', refId: m.id, points: XP.milestone });
  for (const g of input.goals) if (g.status === 'done' && g.completedAt) ev.push({ date: day(g.completedAt), source: 'goal', refId: g.id, points: XP.goal });
  for (const p of input.projects) if (p.status === 'done' && p.completedAt) ev.push({ date: day(p.completedAt), source: 'project', refId: p.id, points: XP.project });

  return ev;
}

/** XP totale requise pour atteindre le niveau n (niveau 1 = 0 XP). */
export function xpForLevel(n: number): number {
  return n <= 1 ? 0 : Math.round(100 * Math.pow(n - 1, 1.6));
}

export interface LevelInfo {
  level: number;
  totalXp: number;
  levelStartXp: number;
  nextLevelXp: number;
  progress: number; // 0..1 vers le niveau suivant
}

export function levelFromXp(totalXp: number): LevelInfo {
  let level = 1;
  while (xpForLevel(level + 1) <= totalXp) level++;
  const levelStartXp = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  return { level, totalXp, levelStartXp, nextLevelXp, progress: (totalXp - levelStartXp) / (nextLevelXp - levelStartXp) };
}
