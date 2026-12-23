// Types métier partagés. Aucun import React ici : ce dossier est du TypeScript pur.

export type ISODate = string; // 'YYYY-MM-DD' (jour local de l'utilisateur)
export type ISODateTime = string; // ISO 8601 UTC

export type Priority = 1 | 2 | 3 | 4; // 1 = la plus haute
export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'skipped';
export type CategoryKind = 'productive' | 'rest' | 'personal';

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  kind: CategoryKind;
  position: number;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  categoryId: string | null;
  goalId: string | null;
  projectId: string | null;
  skillId: string | null;
  priority: Priority;
  estimatedMin: number | null;
  plannedStart: ISODateTime | null;
  plannedEnd: ISODateTime | null;
  dueDate: ISODate | null;
  actualMin: number;
  status: TaskStatus;
  startedAt: ISODateTime | null;
  completedAt: ISODateTime | null;
  top3Date: ISODate | null;
  isFixed: boolean; // cours, rendez-vous : jamais déplacé automatiquement
  remindBeforeMin: number | null; // V1 : un seul rappel. Remplacé par `reminders` ; lire via remindersOf()
  reminders: Reminder[] | null; // null = jamais réglé en V2 (on se rabat sur remindBeforeMin)
  seriesId: string | null; // occurrence d'un événement récurrent
  occurrenceDate: ISODate | null;
  postponeCount: number | null; // reports depuis la dernière planification volontaire
}

export interface Reminder {
  anchor: 'start' | 'end';
  offsetMin: number; // minutes AVANT l'ancre ; 0 = à l'heure
  sound: boolean;
  vibrate: boolean;
  voice?: boolean; // absent = suit le réglage général de la voix
  message?: string; // phrase personnalisée à prononcer
}

export type Recurrence =
  | { frequency: 'daily'; interval: number }
  | { frequency: 'weekly'; interval: number; daysOfWeek: number[] } // 1 = lundi … 7 = dimanche
  | { frequency: 'monthly'; interval: number }; // même quantième que startDate (dernier jour si le mois est plus court)

/** Modèle d'un événement récurrent. Ses occurrences sont de vraies tâches (voir domain/recurrence.ts). */
export interface EventSeries {
  id: string;
  title: string;
  notes: string;
  categoryId: string | null;
  goalId: string | null;
  projectId: string | null;
  skillId: string | null;
  priority: Priority;
  isFixed: boolean;
  startTime: string; // 'HH:MM', heure locale
  durationMin: number;
  recurrence: Recurrence;
  startDate: ISODate;
  endDate: ISODate | null; // incluse
  reminders: Reminder[];
}

export type HabitFrequency = 'daily' | 'weekly';

export interface Habit {
  id: string;
  title: string;
  categoryId: string | null;
  frequency: HabitFrequency;
  daysOfWeek: number[] | null; // 1 = lundi … 7 = dimanche ; null = tous les jours
  targetPerPeriod: number; // pour 'weekly' : nombre de fois par semaine
  unit: string | null; // 'min', 'pages'… ; null = oui/non
  targetValue: number | null;
  reminderTime: string | null; // 'HH:MM'
  active: boolean;
  recoveryUntil: ISODate | null; // reprise progressive : cible réduite jusqu'à cette date incluse
  createdAt: ISODateTime;
}

export interface HabitLog {
  id: string;
  habitId: string;
  date: ISODate;
  value: number;
  done: boolean;
  recovery: boolean; // réalisé avec la cible réduite (reprise progressive)
}

export type GoalHorizon = 'short' | 'medium' | 'long';
export type GoalStatus = 'active' | 'done' | 'paused' | 'dropped';

export interface Goal {
  id: string;
  horizon: GoalHorizon;
  scope: string;
  title: string;
  description: string;
  deadline: ISODate | null;
  priority: Priority;
  status: GoalStatus;
  manualProgress: number | null; // 0..1, utilisé seulement sans étapes ni tâches
  completedAt: ISODateTime | null;
}

export interface Project {
  id: string;
  goalId: string | null;
  name: string;
  description: string;
  startDate: ISODate | null;
  deadline: ISODate | null;
  priority: Priority;
  status: GoalStatus;
  notes: string;
  completedAt: ISODateTime | null;
}

export interface Skill {
  id: string;
  name: string;
  currentLevel: number; // 0..10
  targetLevel: number; // 0..10
  nextSteps: string;
}

export interface SkillLog {
  id: string;
  skillId: string;
  date: ISODate;
  minutes: number;
  exercise: string;
}

export interface Milestone {
  id: string;
  goalId: string;
  title: string;
  position: number;
  doneAt: ISODateTime | null;
}

export type FocusMode = 'pomodoro' | 'deep_work' | 'stopwatch';

export interface FocusSession {
  id: string;
  taskId: string | null;
  mode: FocusMode;
  plannedMin: number | null;
  goalText: string;
  startedAt: ISODateTime;
  endedAt: ISODateTime | null;
  focusedSec: number;
  pausesCount: number;
  completed: boolean;
}

export interface DailyReview {
  id: string;
  date: ISODate;
  accomplished: string;
  notDoneWhy: string;
  improveTomorrow: string;
  energy: number | null;
  morningDoneAt: ISODateTime | null;
  eveningDoneAt: ISODateTime | null;
}

export interface Profile {
  displayName: string;
  wakeTime: string; // 'HH:MM'
  sleepTime: string; // 'HH:MM'
  quietStart: string | null;
  quietEnd: string | null;
  maxNotifsPerDay: number;
  defaultBufferMin: number;
  aiConsent: boolean;
  theme: 'system' | 'light' | 'dark';
}
