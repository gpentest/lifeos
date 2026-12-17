import { DISCIPLINED_DAY_THRESHOLD } from './config';
import { addDays } from './dates';
import type { ISODate } from './types';

export interface BadgeContext {
  today: ISODate;
  dailyScores: Map<ISODate, number | null>;
  /** Jours avec Daily Review faite ET au moins un engagement tenu. */
  regularDays: Set<ISODate>;
  totalFocusSec: number;
  readingDays: Set<ISODate>;
  goalsDone: number;
  projectsDone: number;
}

export interface BadgeStatus {
  code: string;
  title: string;
  description: string;
  earned: boolean;
  progress: number; // 0..1, calculé sur les données réelles
  progressLabel: string;
}

function bestWindowCount(days: ISODate[], window: number, pred: (d: ISODate) => boolean): number {
  // meilleur nombre de jours satisfaisant `pred` sur une fenêtre glissante de `window` jours
  let best = 0;
  for (const end of days) {
    let n = 0;
    for (let i = 0; i < window; i++) if (pred(addDays(end, -i))) n++;
    best = Math.max(best, n);
  }
  return best;
}

function longestRun(set: Set<ISODate>): number {
  let best = 0;
  for (const d of set) {
    if (set.has(addDays(d, -1))) continue; // pas un début de série
    let n = 1;
    while (set.has(addDays(d, n))) n++;
    best = Math.max(best, n);
  }
  return best;
}

export function evaluateBadges(ctx: BadgeContext): BadgeStatus[] {
  const disciplined = (d: ISODate) => {
    const s = ctx.dailyScores.get(d);
    return s != null && s >= DISCIPLINED_DAY_THRESHOLD;
  };
  const scoredDays = [...ctx.dailyScores.keys()];
  const week = bestWindowCount(scoredDays, 7, disciplined);
  const run = longestRun(ctx.regularDays);
  const focusH = ctx.totalFocusSec / 3600;
  const reading = ctx.readingDays.size;

  const b = (code: string, title: string, description: string, cur: number, target: number, unit: string): BadgeStatus => ({
    code,
    title,
    description,
    earned: cur >= target,
    progress: Math.min(1, cur / target),
    progressLabel: `${Math.min(Math.floor(cur), target)} / ${target}${unit}`,
  });

  return [
    b('first_week', 'Première semaine disciplinée', '5 journées disciplinées (≥ 80 %) sur 7 jours', week, 5, ' j'),
    b('streak_10', '10 jours de régularité', '10 jours d’affilée avec la Daily Review et au moins un engagement tenu', run, 10, ' j'),
    b('focus_50h', '50 heures de concentration', 'Cumul des sessions focus', focusH, 50, ' h'),
    b('reading_30', '30 jours de lecture', '30 jours avec une lecture réalisée', reading, 30, ' j'),
    b('first_goal', 'Premier objectif terminé', 'Terminer un objectif', ctx.goalsDone, 1, ''),
    b('project_done', 'Projet terminé', 'Mener un projet à son terme', ctx.projectsDone, 1, ''),
  ];
}
