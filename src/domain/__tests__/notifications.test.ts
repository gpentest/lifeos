import { planNotifications } from '../notifications';
import { reminder } from '../reminders';
import type { Profile } from '../types';
import { at, habit, iso, log, task } from './fixtures';

const profile: Profile = {
  displayName: '', wakeTime: '07:00', sleepTime: '23:00', quietStart: '22:30', quietEnd: '07:00',
  maxNotifsPerDay: 8, defaultBufferMin: 10, aiConsent: false, theme: 'system',
};
const base = { now: at(8), profile, tasks: [], habits: [], habitLogs: [], reviews: [] };

describe('planNotifications', () => {
  it('rappel X min avant une activité', () => {
    const t = task({ plannedStart: iso(10), plannedEnd: iso(11), remindBeforeMin: 10, title: 'Réseaux' });
    const n = planNotifications({ ...base, tasks: [t] }).find((x) => x.key === `task:${t.id}:start10`)!;
    expect(n.at).toBe(at(9, 50));
    expect(n.title).toBe('Dans 10 min : Réseaux');
  });

  it('pas de rappel pour une tâche terminée ou passée', () => {
    const done = task({ plannedStart: iso(10), remindBeforeMin: 5, status: 'done' });
    const past = task({ plannedStart: iso(7), remindBeforeMin: 5 });
    const keys = planNotifications({ ...base, tasks: [done, past] }).map((n) => n.key);
    expect(keys.some((k) => k.includes(done.id) || k.includes(past.id))).toBe(false);
  });

  it('un rappel choisi sonne même pendant les heures silencieuses', () => {
    const t = task({ plannedStart: iso(23, 30), plannedEnd: iso(23, 45), reminders: [reminder(0)] });
    expect(planNotifications({ ...base, tasks: [t] }).some((n) => n.taskId === t.id)).toBe(true);
  });

  it('les invitations automatiques respectent les heures silencieuses et le plafond', () => {
    const quiet = planNotifications({ ...base, profile: { ...profile, quietStart: '21:00' } });
    expect(quiet.some((n) => n.key.startsWith('review:'))).toBe(false);
    expect(planNotifications({ ...base, profile: { ...profile, maxNotifsPerDay: 0 } })).toHaveLength(0);
  });

  it('ni fusion ni plafond pour les rappels choisis', () => {
    const tasks = Array.from({ length: 12 }, (_, i) => task({ plannedStart: iso(10, i), plannedEnd: iso(11), remindBeforeMin: 0 }));
    const ns = planNotifications({ ...base, profile: { ...profile, maxNotifsPerDay: 3 }, tasks });
    expect(ns.filter((n) => n.taskId)).toHaveLength(12);
  });

  it('plusieurs rappels par événement, avec les bons boutons', () => {
    const t = task({ plannedStart: iso(15), plannedEnd: iso(16), reminders: [reminder(30), reminder(10), reminder(0), reminder(0, 'end')] });
    const ns = planNotifications({ ...base, tasks: [t] }).filter((n) => n.taskId === t.id);
    expect(ns.map((n) => n.at)).toEqual([at(14, 30), at(14, 50), at(15), at(16)]);
    expect(ns.map((n) => n.actions)).toEqual(['start', 'start', 'start', 'end']);
  });

  it('activité en cours : il ne reste que le rappel de fin', () => {
    const t = task({ plannedStart: iso(9), plannedEnd: iso(11), status: 'in_progress', reminders: [reminder(0), reminder(0, 'end')] });
    expect(planNotifications({ ...base, tasks: [t] }).filter((n) => n.taskId).map((n) => n.actions)).toEqual(['end']);
  });

  it('garde les plus proches quand la limite du système est atteinte', () => {
    const tasks = Array.from({ length: 9 }, (_, i) => task({ plannedStart: iso(10 + i), plannedEnd: iso(11 + i), reminders: [reminder(0)] }));
    const ns = planNotifications({ ...base, tasks, limit: 4 });
    expect(ns.map((n) => n.at)).toEqual([at(10), at(11), at(12), at(13)]);
  });

  it('pas de rappel d’habitude déjà faite aujourd’hui', () => {
    const h = habit({ reminderTime: '18:00' });
    const ns = planNotifications({ ...base, habits: [h], habitLogs: [log(h.id, '2026-03-10')] });
    expect(ns.some((n) => n.key === `habit:${h.id}:2026-03-10`)).toBe(false);
    expect(ns.some((n) => n.key === `habit:${h.id}:2026-03-11`)).toBe(true);
  });

  it('Daily Review du soir planifiée si non faite', () => {
    const ns = planNotifications(base);
    expect(ns.find((n) => n.key === 'review:2026-03-10')?.at).toBe(at(21, 30));
  });
});
