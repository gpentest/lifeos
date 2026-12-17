import { evaluateBadges } from '../badges';
import { addDays } from '../dates';
import { goalProgress, projectProgress } from '../goals';
import { completionRate, minutesByCategory } from '../stats';
import type { FocusSession, Goal } from '../types';
import { computeXpEvents, levelFromXp, xpForLevel } from '../xp';
import { id, iso, task } from './fixtures';

const DAY = '2026-03-10';

const goal = (p: Partial<Goal> = {}): Goal => ({
  id: id(), horizon: 'medium', scope: 'skill', title: 'OSCP', description: '', deadline: null,
  priority: 1, status: 'active', manualProgress: null, completedAt: null, ...p,
});

const session = (p: Partial<FocusSession>): FocusSession => ({
  id: id(), taskId: null, mode: 'deep_work', plannedMin: 60, goalText: '', startedAt: iso(9),
  endedAt: iso(10), focusedSec: 3600, pausesCount: 0, completed: true, ...p,
});

const emptyXp = { tasks: [], habitLogs: [], focusSessions: [], reviews: [], skillLogs: [], milestones: [], goals: [], projects: [], dailyScores: new Map() };

describe('XP', () => {
  it('tâche terminée + bonus top 3, rien pour une tâche non terminée', () => {
    const ev = computeXpEvents({
      ...emptyXp,
      tasks: [task({ priority: 1, status: 'done', completedAt: iso(11), top3Date: DAY }), task({ priority: 1 })],
    });
    expect(ev.reduce((s, e) => s + e.points, 0)).toBe(25);
  });

  it('focus : rendement nul au-delà de 4 h par jour (on ne récompense pas l’épuisement)', () => {
    const s1 = session({ startedAt: iso(8), focusedSec: 4 * 3600 });
    const s2 = session({ startedAt: iso(14), focusedSec: 2 * 3600 });
    const ev = computeXpEvents({ ...emptyXp, focusSessions: [s1, s2] });
    expect(ev.filter((e) => e.source === 'focus').reduce((s, e) => s + e.points, 0)).toBe(48); // 240 min / 5
  });

  it('les pauses pomodoro rapportent, plafonnées', () => {
    const ev = computeXpEvents({ ...emptyXp, focusSessions: [session({ mode: 'pomodoro', pausesCount: 10, focusedSec: 0 })] });
    expect(ev.find((e) => e.source === 'break')?.points).toBe(12);
  });

  it('une session non terminée ne rapporte rien', () => {
    expect(computeXpEvents({ ...emptyXp, focusSessions: [session({ endedAt: null })] })).toEqual([]);
  });

  it('journée disciplinée récompensée', () => {
    const ev = computeXpEvents({ ...emptyXp, dailyScores: new Map([[DAY, 85], ['2026-03-09', 60], ['2026-03-08', null]]) });
    expect(ev).toHaveLength(1);
  });

  it('niveaux : niveau 1 à 0 XP, courbe croissante', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(99).level).toBe(1);
    expect(levelFromXp(100).level).toBe(2);
    const l = levelFromXp(xpForLevel(5) + 1);
    expect(l.level).toBe(5);
    expect(l.progress).toBeGreaterThan(0);
  });
});

describe('objectifs', () => {
  it('progression calculée à partir des étapes et des tâches liées', () => {
    const g = goal();
    const ms = [
      { id: id(), goalId: g.id, title: 'a', position: 0, doneAt: iso(9) },
      { id: id(), goalId: g.id, title: 'b', position: 1, doneAt: null },
    ];
    const ts = [task({ goalId: g.id, status: 'done' }), task({ goalId: g.id }), task({ goalId: g.id }), task({ goalId: g.id })];
    const p = goalProgress(g, ms, ts);
    expect(p.value).toBeCloseTo((0.5 + 0.25) / 2);
    expect(p.source).toBe('computed');
  });
  it('sans données : estimation manuelle signalée, ou null', () => {
    expect(goalProgress(goal({ manualProgress: 0.3 }), [], []).source).toBe('manual');
    expect(goalProgress(goal(), [], []).value).toBeNull();
  });
  it('projet : tâches annulées exclues', () => {
    expect(projectProgress('p', [task({ projectId: 'p', status: 'done' }), task({ projectId: 'p', status: 'skipped' })]).value).toBe(1);
  });
});

describe('statistiques', () => {
  it('pas de double comptage entre tâche et session focus liée', () => {
    const t = task({ categoryId: 'etudes', status: 'done', completedAt: iso(11), actualMin: 60 });
    const linked = session({ taskId: t.id });
    const free = session({ focusedSec: 1800 });
    const m = minutesByCategory([t], [linked, free], DAY, DAY);
    expect(m.get('etudes')).toBe(60);
    expect(m.get(null)).toBe(30);
  });
  it('taux de réalisation null sans tâche', () => {
    expect(completionRate([]).rate).toBeNull();
    expect(completionRate([task({ status: 'done' }), task()]).rate).toBe(0.5);
  });
});

describe('badges', () => {
  const base = { today: DAY, dailyScores: new Map(), regularDays: new Set<string>(), totalFocusSec: 0, readingDays: new Set<string>(), goalsDone: 0, projectsDone: 0 };
  it('aucun badge sans données', () => {
    expect(evaluateBadges(base).filter((b) => b.earned)).toEqual([]);
  });
  it('10 jours de régularité', () => {
    const days = new Set<string>();
    for (let i = 0; i < 10; i++) days.add(addDays('2026-03-01', i));
    const b = evaluateBadges({ ...base, regularDays: days }).find((x) => x.code === 'streak_10')!;
    expect(b.earned).toBe(true);
  });
  it('première semaine disciplinée : 5 jours ≥ 80 sur 7', () => {
    const scores = new Map<string, number | null>();
    ['2026-03-02', '2026-03-03', '2026-03-05', '2026-03-06', '2026-03-08'].forEach((d) => scores.set(d, 90));
    scores.set('2026-03-04', 50);
    expect(evaluateBadges({ ...base, dailyScores: scores }).find((x) => x.code === 'first_week')!.earned).toBe(true);
  });
  it('progression vers 50 h de focus', () => {
    const b = evaluateBadges({ ...base, totalFocusSec: 25 * 3600 }).find((x) => x.code === 'focus_50h')!;
    expect(b.progress).toBe(0.5);
    expect(b.progressLabel).toBe('25 / 50 h');
  });
});
