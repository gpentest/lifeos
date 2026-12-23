// Description des tables locales : sert aux migrations SQLite ET à la conversion ligne ↔ objet.
// Les noms de colonnes sont identiques à ceux de Postgres (supabase/migrations) pour la synchronisation.

export type ColType = 'text' | 'int' | 'real' | 'bool' | 'json';
export interface ColSpec {
  col: string;
  type: ColType;
}
export interface TableSpec {
  name: string;
  columns: Record<string, ColSpec>;
}

const c = (col: string, type: ColType = 'text'): ColSpec => ({ col, type });

export const TABLES = {
  categories: {
    name: 'categories',
    columns: { id: c('id'), name: c('name'), color: c('color'), icon: c('icon'), kind: c('kind'), position: c('position', 'int') },
  },
  tasks: {
    name: 'tasks',
    columns: {
      id: c('id'), title: c('title'), notes: c('notes'), categoryId: c('category_id'), goalId: c('goal_id'),
      projectId: c('project_id'), skillId: c('skill_id'), priority: c('priority', 'int'), estimatedMin: c('estimated_min', 'int'),
      plannedStart: c('planned_start'), plannedEnd: c('planned_end'), dueDate: c('due_date'), actualMin: c('actual_min', 'int'),
      status: c('status'), startedAt: c('started_at'), completedAt: c('completed_at'), top3Date: c('top3_date'),
      isFixed: c('is_fixed', 'bool'), remindBeforeMin: c('remind_before_min', 'int'),
      reminders: c('reminders', 'json'), seriesId: c('series_id'), occurrenceDate: c('occurrence_date'), postponeCount: c('postpone_count', 'int'),
    },
  },
  eventSeries: {
    name: 'event_series',
    columns: {
      id: c('id'), title: c('title'), notes: c('notes'), categoryId: c('category_id'), goalId: c('goal_id'), projectId: c('project_id'),
      skillId: c('skill_id'), priority: c('priority', 'int'), isFixed: c('is_fixed', 'bool'), startTime: c('start_time'),
      durationMin: c('duration_min', 'int'), recurrence: c('recurrence', 'json'), startDate: c('start_date'), endDate: c('end_date'),
      reminders: c('reminders', 'json'),
    },
  },
  habits: {
    name: 'habits',
    columns: {
      id: c('id'), title: c('title'), categoryId: c('category_id'), frequency: c('frequency'), daysOfWeek: c('days_of_week', 'json'),
      targetPerPeriod: c('target_per_period', 'int'), unit: c('unit'), targetValue: c('target_value', 'real'),
      reminderTime: c('reminder_time'), active: c('active', 'bool'), recoveryUntil: c('recovery_until'), createdAt: c('created_at'),
    },
  },
  habitLogs: {
    name: 'habit_logs',
    columns: { id: c('id'), habitId: c('habit_id'), date: c('date'), value: c('value', 'real'), done: c('done', 'bool'), recovery: c('recovery', 'bool') },
  },
  goals: {
    name: 'goals',
    columns: {
      id: c('id'), horizon: c('horizon'), scope: c('scope'), title: c('title'), description: c('description'), deadline: c('deadline'),
      priority: c('priority', 'int'), status: c('status'), manualProgress: c('manual_progress', 'real'), completedAt: c('completed_at'),
    },
  },
  milestones: {
    name: 'goal_milestones',
    columns: { id: c('id'), goalId: c('goal_id'), title: c('title'), position: c('position', 'int'), doneAt: c('done_at') },
  },
  projects: {
    name: 'projects',
    columns: {
      id: c('id'), goalId: c('goal_id'), name: c('name'), description: c('description'), startDate: c('start_date'),
      deadline: c('deadline'), priority: c('priority', 'int'), status: c('status'), notes: c('notes'), completedAt: c('completed_at'),
    },
  },
  resources: {
    name: 'project_resources',
    columns: { id: c('id'), projectId: c('project_id'), title: c('title'), url: c('url'), note: c('note') },
  },
  skills: {
    name: 'skills',
    columns: { id: c('id'), name: c('name'), currentLevel: c('current_level', 'int'), targetLevel: c('target_level', 'int'), nextSteps: c('next_steps') },
  },
  skillLogs: {
    name: 'skill_logs',
    columns: { id: c('id'), skillId: c('skill_id'), date: c('date'), minutes: c('minutes', 'int'), exercise: c('exercise') },
  },
  focusSessions: {
    name: 'focus_sessions',
    columns: {
      id: c('id'), taskId: c('task_id'), mode: c('mode'), plannedMin: c('planned_min', 'int'), goalText: c('goal_text'),
      startedAt: c('started_at'), endedAt: c('ended_at'), focusedSec: c('focused_sec', 'int'), pausesCount: c('pauses_count', 'int'),
      completed: c('completed', 'bool'),
    },
  },
  reviews: {
    name: 'daily_reviews',
    columns: {
      id: c('id'), date: c('date'), accomplished: c('accomplished'), notDoneWhy: c('not_done_why'), improveTomorrow: c('improve_tomorrow'),
      energy: c('energy', 'int'), morningDoneAt: c('morning_done_at'), eveningDoneAt: c('evening_done_at'),
    },
  },
} satisfies Record<string, TableSpec>;

export type TableKey = keyof typeof TABLES;

const SQL_TYPE: Record<ColType, string> = { text: 'TEXT', int: 'INTEGER', real: 'REAL', bool: 'INTEGER', json: 'TEXT' };

export function createTableSql(t: TableSpec): string {
  const cols = Object.values(t.columns)
    .filter((s) => s.col !== 'id' && s.col !== 'created_at')
    .map((s) => `${s.col} ${SQL_TYPE[s.type]}`);
  return `CREATE TABLE IF NOT EXISTS ${t.name} (
    id TEXT PRIMARY KEY NOT NULL,
    ${cols.join(',\n    ')},
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );`;
}

export function toRow(t: TableSpec, obj: Record<string, unknown>): Record<string, string | number | null> {
  const row: Record<string, string | number | null> = {};
  for (const [key, spec] of Object.entries(t.columns)) {
    if (!(key in obj)) continue;
    const v = obj[key];
    if (v === undefined || v === null) row[spec.col] = null;
    else if (spec.type === 'bool') row[spec.col] = v ? 1 : 0;
    else if (spec.type === 'json') row[spec.col] = JSON.stringify(v);
    else row[spec.col] = v as string | number;
  }
  return row;
}

export function fromRow<T>(t: TableSpec, row: Record<string, unknown>): T {
  const obj: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(t.columns)) {
    const v = row[spec.col];
    if (v === null || v === undefined) obj[key] = spec.type === 'bool' ? false : null;
    else if (spec.type === 'bool') obj[key] = v === 1 || v === true;
    else if (spec.type === 'json') obj[key] = JSON.parse(String(v));
    else obj[key] = v;
  }
  return obj as T;
}
