// Lecture et écriture des données métier. Les écrans n'utilisent que ce module (jamais SQL directement).

import { getDb, getProfileValues, newId, patch, select, selectOne, setProfileValue, softDelete, upsert } from '@/db/db';
import { useLive } from '@/db/live';
import type { AllData } from '@/domain/aggregate';
import { dayKeyOf } from '@/domain/dates';
import { isValueDone, recoveryEndDate } from '@/domain/habits';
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
  Skill,
  SkillLog,
  Task,
  TaskStatus,
} from '@/domain/types';

export const DEFAULT_PROFILE: Profile = {
  displayName: '',
  wakeTime: '07:00',
  sleepTime: '23:00',
  quietStart: '22:30',
  quietEnd: '07:00',
  maxNotifsPerDay: 8,
  defaultBufferMin: 10,
  aiConsent: false,
  theme: 'system',
};

export async function loadProfile(): Promise<Profile> {
  const v = await getProfileValues();
  return {
    displayName: v.displayName ?? DEFAULT_PROFILE.displayName,
    wakeTime: v.wakeTime ?? DEFAULT_PROFILE.wakeTime,
    sleepTime: v.sleepTime ?? DEFAULT_PROFILE.sleepTime,
    quietStart: v.quietStart === '' ? null : v.quietStart ?? DEFAULT_PROFILE.quietStart,
    quietEnd: v.quietEnd === '' ? null : v.quietEnd ?? DEFAULT_PROFILE.quietEnd,
    maxNotifsPerDay: v.maxNotifsPerDay ? Number(v.maxNotifsPerDay) : DEFAULT_PROFILE.maxNotifsPerDay,
    defaultBufferMin: v.defaultBufferMin ? Number(v.defaultBufferMin) : DEFAULT_PROFILE.defaultBufferMin,
    aiConsent: v.aiConsent === 'true',
    theme: (v.theme as Profile['theme']) ?? 'system',
  };
}

export async function saveProfile(changes: Partial<Profile>): Promise<void> {
  for (const [k, val] of Object.entries(changes)) await setProfileValue(k, val == null ? '' : String(val));
}

export async function loadAll(): Promise<AllData> {
  const [categories, tasks, habits, habitLogs, goals, milestones, projects, skillLogs, focusSessions, reviews, profile] = await Promise.all([
    select<Category>('categories', '1=1', [], 'position'),
    select<Task>('tasks'),
    select<Habit>('habits', '1=1', [], 'created_at'),
    select<HabitLog>('habitLogs'),
    select<Goal>('goals'),
    select<Milestone>('milestones', '1=1', [], 'position'),
    select<Project>('projects'),
    select<SkillLog>('skillLogs'),
    select<FocusSession>('focusSessions', '1=1', [], 'started_at'),
    select<DailyReview>('reviews'),
    loadProfile(),
  ]);
  return { categories, tasks, habits, habitLogs, goals, milestones, projects, skillLogs, focusSessions, reviews, profile };
}

export const ALL_TABLES = [
  'categories', 'tasks', 'habits', 'habit_logs', 'goals', 'goal_milestones', 'projects', 'skill_logs',
  'focus_sessions', 'daily_reviews', 'profile',
];

/** Toutes les données, rechargées automatiquement à chaque modification. */
export function useAllData(): AllData | undefined {
  return useLive(ALL_TABLES, loadAll);
}

// ---------- Tâches ----------

export type TaskInput = Omit<Task, 'id' | 'actualMin' | 'status' | 'startedAt' | 'completedAt'> & Partial<Pick<Task, 'id'>>;

export async function saveTask(input: TaskInput): Promise<string> {
  const id = input.id ?? newId();
  if (input.id) await patch('tasks', id, { ...input });
  else await upsert('tasks', { actualMin: 0, status: 'todo', startedAt: null, completedAt: null, ...input, id });
  return id;
}

export async function setTaskStatus(task: Task, status: TaskStatus, actualMin?: number): Promise<void> {
  const now = new Date().toISOString();
  await patch('tasks', task.id, {
    status,
    completedAt: status === 'done' ? task.completedAt ?? now : null,
    startedAt: status === 'in_progress' || status === 'done' ? task.startedAt ?? now : task.startedAt,
    actualMin: actualMin ?? task.actualMin,
  });
}

export async function moveTask(taskId: string, start: Date | null, end: Date | null): Promise<void> {
  await patch('tasks', taskId, { plannedStart: start?.toISOString() ?? null, plannedEnd: end?.toISOString() ?? null });
}

export async function setTop3(task: Task, day: ISODate | null): Promise<void> {
  await patch('tasks', task.id, { top3Date: day });
}

export async function deleteTask(id: string): Promise<void> {
  await softDelete('tasks', id);
}

// ---------- Habitudes ----------

export type HabitInput = Omit<Habit, 'id' | 'createdAt' | 'recoveryUntil'> & Partial<Pick<Habit, 'id'>>;

export async function saveHabit(input: HabitInput): Promise<string> {
  const id = input.id ?? newId();
  if (input.id) await patch('habits', id, { ...input });
  else await upsert('habits', { recoveryUntil: null, createdAt: new Date().toISOString(), ...input, id });
  return id;
}

export async function deleteHabit(id: string): Promise<void> {
  await softDelete('habits', id);
}

/** Enregistre la valeur du jour. Pour une habitude oui/non, `value` = 1 (fait) ou 0. */
export async function logHabit(habit: Habit, day: ISODate, value: number): Promise<void> {
  const db = await getDb();
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM habit_logs WHERE habit_id = ? AND date = ?', [habit.id, day]);
  const done = isValueDone(habit, day, value);
  await upsert('habitLogs', {
    id: existing?.id ?? newId(),
    habitId: habit.id,
    date: day,
    value,
    done,
    recovery: done && !!habit.recoveryUntil && day <= habit.recoveryUntil,
  });
}

export async function startRecovery(habit: Habit, today: ISODate): Promise<void> {
  await patch('habits', habit.id, { recoveryUntil: recoveryEndDate(today) });
}

// ---------- Objectifs, étapes ----------

export type GoalInput = Omit<Goal, 'id' | 'completedAt' | 'status'> & Partial<Pick<Goal, 'id' | 'status'>>;

export async function saveGoal(input: GoalInput): Promise<string> {
  const id = input.id ?? newId();
  if (input.id) await patch('goals', id, { ...input });
  else await upsert('goals', { status: 'active', completedAt: null, ...input, id });
  return id;
}

export async function setGoalStatus(goal: Goal, status: Goal['status']): Promise<void> {
  await patch('goals', goal.id, { status, completedAt: status === 'done' ? new Date().toISOString() : null });
}

export async function deleteGoal(id: string): Promise<void> {
  await softDelete('goals', id);
}

export async function addMilestone(goalId: string, title: string, position: number): Promise<void> {
  await upsert('milestones', { id: newId(), goalId, title, position, doneAt: null });
}

export async function toggleMilestone(m: Milestone): Promise<void> {
  await patch('milestones', m.id, { doneAt: m.doneAt ? null : new Date().toISOString() });
}

export async function deleteMilestone(id: string): Promise<void> {
  await softDelete('milestones', id);
}

// ---------- Projets ----------

export type ProjectInput = Omit<Project, 'id' | 'completedAt' | 'status'> & Partial<Pick<Project, 'id' | 'status'>>;

export async function saveProject(input: ProjectInput): Promise<string> {
  const id = input.id ?? newId();
  if (input.id) await patch('projects', id, { ...input });
  else await upsert('projects', { status: 'active', completedAt: null, ...input, id });
  return id;
}

export async function setProjectStatus(p: Project, status: Project['status']): Promise<void> {
  await patch('projects', p.id, { status, completedAt: status === 'done' ? new Date().toISOString() : null });
}

export async function deleteProject(id: string): Promise<void> {
  await softDelete('projects', id);
}

export interface Resource {
  id: string;
  projectId: string;
  title: string;
  url: string | null;
  note: string;
}

export async function loadResources(projectId: string): Promise<Resource[]> {
  return select<Resource>('resources', 'project_id = ?', [projectId]);
}

export async function addResource(projectId: string, title: string, url: string | null): Promise<void> {
  await upsert('resources', { id: newId(), projectId, title, url, note: '' });
}

export async function deleteResource(id: string): Promise<void> {
  await softDelete('resources', id);
}

// ---------- Compétences ----------

export async function loadSkills(): Promise<Skill[]> {
  return select<Skill>('skills', '1=1', [], 'name');
}

export async function saveSkill(input: Omit<Skill, 'id'> & { id?: string }): Promise<string> {
  const id = input.id ?? newId();
  if (input.id) await patch('skills', id, { ...input });
  else await upsert('skills', { ...input, id });
  return id;
}

export async function deleteSkill(id: string): Promise<void> {
  await softDelete('skills', id);
}

export async function logSkill(skillId: string, minutes: number, exercise: string, day: ISODate): Promise<void> {
  await upsert('skillLogs', { id: newId(), skillId, minutes, exercise, date: day });
}

// ---------- Focus ----------

/**
 * Enregistre une session terminée. Si elle est liée à une tâche, son temps est ajouté
 * à `actualMin` de la tâche (règle anti double comptage, voir domain/stats.ts).
 */
export async function saveFocusSession(s: Omit<FocusSession, 'id'>): Promise<void> {
  await upsert('focusSessions', { ...s, id: newId() });
  if (s.taskId) {
    const task = await selectOne<Task>('tasks', s.taskId);
    if (task) {
      await patch('tasks', task.id, {
        actualMin: task.actualMin + Math.round(s.focusedSec / 60),
        startedAt: task.startedAt ?? s.startedAt,
        status: task.status === 'todo' ? 'in_progress' : task.status,
      });
    }
  }
}

// ---------- Daily Review ----------

export async function loadReview(day: ISODate): Promise<DailyReview | null> {
  const rows = await select<DailyReview>('reviews', 'date = ?', [day]);
  return rows[0] ?? null;
}

export async function saveReview(day: ISODate, changes: Partial<Omit<DailyReview, 'id' | 'date'>>): Promise<void> {
  const existing = await loadReview(day);
  await upsert('reviews', {
    accomplished: '',
    notDoneWhy: '',
    improveTomorrow: '',
    energy: null,
    morningDoneAt: null,
    eveningDoneAt: null,
    ...existing,
    ...changes,
    id: existing?.id ?? newId(),
    date: day,
  });
}

export const today = () => dayKeyOf(new Date());
