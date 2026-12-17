import { planNotifications } from '../notifications';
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
    const n = planNotifications({ ...base, tasks: [t] }).find((x) => x.key === `task:${t.id}`)!;
    expect(n.at).toBe(at(9, 50));
    expect(n.title).toBe('Dans 10 min : Réseaux');
  });

  it('pas de rappel pour une tâche terminée ou passée', () => {
    const done = task({ plannedStart: iso(10), remindBeforeMin: 5, status: 'done' });
    const past = task({ plannedStart: iso(7), remindBeforeMin: 5 });
    const keys = planNotifications({ ...base, tasks: [done, past] }).map((n) => n.key);
    expect(keys.some((k) => k.includes(done.id) || k.includes(past.id))).toBe(false);
  });

  it('respecte les heures silencieuses', () => {
    const t = task({ plannedStart: iso(23, 30), remindBeforeMin: 0 });
    expect(planNotifications({ ...base, tasks: [t] }).some((n) => n.key.includes(t.id))).toBe(false);
  });

  it('fusionne les rappels à moins de 15 min', () => {
    const a = task({ plannedStart: iso(10), remindBeforeMin: 0, title: 'A' });
    const b = task({ plannedStart: iso(10, 5), remindBeforeMin: 0, title: 'B' });
    const ns = planNotifications({ ...base, tasks: [a, b] }).filter((n) => n.key.includes('task:'));
    expect(ns).toHaveLength(1);
    expect(ns[0].body).toContain('B');
  });

  it('applique le plafond quotidien', () => {
    const tasks = Array.from({ length: 12 }, (_, i) => task({ plannedStart: iso(9 + i), remindBeforeMin: 0 }));
    const ns = planNotifications({ ...base, profile: { ...profile, maxNotifsPerDay: 3 }, tasks });
    const today = ns.filter((n) => new Date(n.at).getDate() === 10);
    expect(today).toHaveLength(3);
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
