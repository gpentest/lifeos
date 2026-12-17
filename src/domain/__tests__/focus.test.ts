import { advance, focusedMs, isComplete, pause, remainingMs, resume, skipBreak, startFocus, toSession } from '../focus';

const M = 60_000;
const T0 = 1_000_000_000_000;

describe('minuteur focus', () => {
  it('session minutée : temps restant et fin', () => {
    const s = startFocus({ now: T0, taskId: null, mode: 'deep_work', plannedMin: 45, goalText: '', deepWork: true });
    expect(remainingMs(s, T0 + 10 * M)).toBe(35 * M);
    expect(isComplete(s, T0 + 45 * M)).toBe(true);
  });

  it('les pauses manuelles ne comptent pas comme concentration', () => {
    let s = startFocus({ now: T0, taskId: null, mode: 'deep_work', plannedMin: 60, goalText: '', deepWork: false });
    s = pause(s, T0 + 10 * M);
    expect(focusedMs(s, T0 + 30 * M)).toBe(10 * M);
    s = resume(s, T0 + 30 * M);
    expect(focusedMs(s, T0 + 40 * M)).toBe(20 * M);
    expect(s.pausesCount).toBe(1);
  });

  it('reste juste après une suspension (calcul par horodatage)', () => {
    const s = startFocus({ now: T0, taskId: null, mode: 'stopwatch', plannedMin: null, goalText: '', deepWork: false });
    expect(focusedMs(s, T0 + 3 * 60 * M)).toBe(3 * 60 * M);
    expect(remainingMs(s, T0)).toBeNull();
  });

  it('pomodoro : enchaîne travail et pause, la pause ne compte pas', () => {
    let s = startFocus({ now: T0, taskId: null, mode: 'pomodoro', plannedMin: null, goalText: '', deepWork: false });
    s = advance(s, T0 + 27 * M);
    expect(s.phase).toBe('break');
    expect(s.cycles).toBe(1);
    expect(focusedMs(s, T0 + 27 * M)).toBe(25 * M);
    s = advance(s, T0 + 31 * M);
    expect(s.phase).toBe('work');
    expect(s.pausesCount).toBe(1);
    expect(focusedMs(s, T0 + 31 * M)).toBe(26 * M);
  });

  it('pomodoro : rattrape plusieurs cycles après fermeture de l’app', () => {
    let s = startFocus({ now: T0, taskId: null, mode: 'pomodoro', plannedMin: null, goalText: '', deepWork: false });
    s = advance(s, T0 + 65 * M); // 25 + 5 + 25 + 5 + 5 de travail
    expect(s.cycles).toBe(2);
    expect(focusedMs(s, T0 + 65 * M)).toBe(55 * M);
  });

  it('pomodoro avec objectif : s’arrête quand il est atteint', () => {
    let s = startFocus({ now: T0, taskId: null, mode: 'pomodoro', plannedMin: 50, goalText: '', deepWork: false });
    s = advance(s, T0 + 200 * M);
    expect(s.cycles).toBe(2);
    expect(isComplete(s, T0 + 200 * M)).toBe(true);
  });

  it('passer la pause relance le travail', () => {
    let s = startFocus({ now: T0, taskId: null, mode: 'pomodoro', plannedMin: null, goalText: '', deepWork: false });
    s = skipBreak(advance(s, T0 + 26 * M), T0 + 26 * M);
    expect(s.phase).toBe('work');
    expect(focusedMs(s, T0 + 30 * M)).toBe(29 * M);
  });

  it('conversion en session enregistrée', () => {
    const s = startFocus({ now: T0, taskId: 't1', mode: 'deep_work', plannedMin: 60, goalText: 'Chapitre 4', deepWork: true });
    const r = toSession(s, T0 + 58 * M);
    expect(r).toMatchObject({ taskId: 't1', mode: 'deep_work', focusedSec: 58 * 60, completed: true, goalText: 'Chapitre 4' });
    expect(toSession(s, T0 + 20 * M).completed).toBe(false);
  });
});
