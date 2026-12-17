import { computeDiscipline, punctuality } from '../discipline';
import { addDays, dayKeyOf, isInTimeRange, weekStart } from '../dates';
import {
  effectiveTarget,
  habitsForDay,
  isDueOn,
  isValueDone,
  shouldOfferRecovery,
  streak,
  successRate,
} from '../habits';
import { habit, iso, log, task } from './fixtures';

const DAY = '2026-03-10'; // mardi

describe('score de discipline', () => {
  it('journée sans données → pas de score (jamais un faux 0)', () => {
    const s = computeDiscipline({ day: DAY, tasks: [], habits: [], balance: {} });
    expect(s.score).toBeNull();
  });

  it('l’équilibre seul ne suffit pas à produire un score', () => {
    expect(computeDiscipline({ day: DAY, tasks: [], habits: [], balance: { bedtimeRespected: true } }).score).toBeNull();
  });

  it('pondère par priorité et double le top 3', () => {
    const tasks = [
      task({ priority: 1, status: 'done', top3Date: DAY }), // 3×2 = 6 fait
      task({ priority: 4, status: 'todo' }), // 1 non fait
      task({ priority: 2, status: 'todo' }), // 2 non fait
    ];
    const s = computeDiscipline({ day: DAY, tasks, habits: [], balance: {} });
    expect(s.commitments.value).toBeCloseTo(6 / 9);
    expect(s.score).toBe(67);
  });

  it('une tâche reportée consciemment (skipped) ne compte pas comme manquée', () => {
    const s = computeDiscipline({ day: DAY, tasks: [task({ status: 'done' }), task({ status: 'skipped' })], habits: [], balance: {} });
    expect(s.commitments.value).toBe(1);
  });

  it('combine les composantes présentes avec leurs poids', () => {
    const h = habit();
    const s = computeDiscipline({
      day: DAY,
      tasks: [task({ status: 'done' })], // engagements 1
      habits: [{ habit: h, log: null, done: false, weight: 1 }], // habitudes 0
      balance: {},
    });
    // (1×40 + 0×30) / 70
    expect(s.score).toBe(57);
  });

  it('ponctualité : pleine jusqu’à 15 min, nulle à 60 min', () => {
    expect(punctuality(10)).toBe(1);
    expect(punctuality(37.5)).toBeCloseTo(0.5);
    expect(punctuality(90)).toBe(0);
  });

  it('respect du plan pondéré par la durée', () => {
    const tasks = [
      task({ status: 'done', plannedStart: iso(9), plannedEnd: iso(10), startedAt: iso(9, 5), completedAt: iso(10) }),
      task({ status: 'done', plannedStart: iso(14), plannedEnd: iso(17), startedAt: iso(15, 30), completedAt: iso(17) }),
    ];
    const s = computeDiscipline({ day: DAY, tasks, habits: [], balance: {} });
    expect(s.adherence.value).toBeCloseTo((60 * 1 + 180 * 0) / 240);
  });
});

describe('habitudes', () => {
  it('jours prévus selon daysOfWeek et date de création', () => {
    const h = habit({ daysOfWeek: [1, 3, 5] });
    expect(isDueOn(h, '2026-03-09')).toBe(true); // lundi
    expect(isDueOn(h, DAY)).toBe(false); // mardi
    expect(isDueOn(habit(), '2025-12-31')).toBe(false); // avant création
  });

  it('série avec jour de grâce gagné après 7 jours', () => {
    const h = habit();
    const logs = [];
    // 8 jours faits du 1er au 8 mars, manqué le 9, fait le 10
    for (let d = '2026-03-01'; d <= '2026-03-08'; d = addDays(d, 1)) logs.push(log(h.id, d));
    logs.push(log(h.id, DAY));
    const s = streak(h, logs, DAY);
    // on remonte : 10 (1)… 9 manqué : 1 jour de série seulement → pas de grâce → série = 1
    expect(s.current).toBe(1);
    expect(s.best).toBe(8);
  });

  it('le jour de grâce sauve la série quand elle est assez longue', () => {
    const h = habit();
    const logs = [];
    for (let d = '2026-03-02'; d <= '2026-03-08'; d = addDays(d, 1)) logs.push(log(h.id, d)); // 7 jours
    // 9 manqué, 10 fait. En remontant depuis le 10 : 10 → 1, 9 manqué (grâce = floor(1/7) = 0) → stop.
    // Avec 7 jours APRÈS le manque, la grâce s'applique :
    const h2 = habit();
    const logs2 = [log(h2.id, '2026-03-02')];
    for (let d = '2026-03-04'; d <= DAY; d = addDays(d, 1)) logs2.push(log(h2.id, d)); // 7 jours d'affilée
    const s2 = streak(h2, logs2, DAY);
    expect(s2.current).toBe(8); // 7 + grâce sur le 3 + le 2
    expect(s2.graceUsed).toBe(1);
    expect(streak(h, logs, '2026-03-08').current).toBe(7);
  });

  it('aujourd’hui non encore fait ne casse pas la série', () => {
    const h = habit();
    const logs = [log(h.id, '2026-03-08'), log(h.id, '2026-03-09')];
    expect(streak(h, logs, DAY).current).toBe(2);
  });

  it('taux de réussite : null sans occurrence, ignore aujourd’hui non fait', () => {
    const h = habit({ daysOfWeek: [7] });
    expect(successRate(h, [], '2026-03-09', '2026-03-13', '2026-03-13')).toBeNull();
    const h2 = habit();
    const r = successRate(h2, [log(h2.id, '2026-03-08')], '2026-03-08', DAY, DAY);
    expect(r).toBe(0.5); // 8 fait, 9 manqué, 10 pas encore
  });

  it('habitudes hebdomadaires : série en semaines', () => {
    const h = habit({ frequency: 'weekly', targetPerPeriod: 2 });
    const logs = [log(h.id, '2026-03-02'), log(h.id, '2026-03-04'), log(h.id, '2026-02-23'), log(h.id, '2026-02-25')];
    expect(streak(h, logs, DAY)).toMatchObject({ current: 2, unit: 'weeks' });
  });

  it('reprise progressive : proposée après un manque, cible réduite de moitié', () => {
    const h = habit({ unit: 'min', targetValue: 20 });
    expect(shouldOfferRecovery(h, [log(h.id, '2026-03-08')], DAY)).toBe(true); // 9 manqué
    expect(shouldOfferRecovery(h, [log(h.id, '2026-03-09')], DAY)).toBe(false);
    const r = { ...h, recoveryUntil: '2026-03-12' };
    expect(effectiveTarget(r, DAY)).toBe(10);
    expect(isValueDone(r, DAY, 10)).toBe(true);
    expect(effectiveTarget(r, '2026-03-13')).toBe(20);
    expect(shouldOfferRecovery(r, [], DAY)).toBe(false); // déjà en reprise
  });

  it('habitsForDay : hebdo comptée au prorata tant que la semaine n’est pas atteinte', () => {
    const h = habit({ frequency: 'weekly', targetPerPeriod: 2 });
    const items = habitsForDay([h], [log(h.id, '2026-03-09')], DAY);
    expect(items).toHaveLength(1);
    expect(items[0].weight).toBe(0.5);
    const full = habitsForDay([h], [log(h.id, '2026-03-09'), log(h.id, '2026-03-09b')].map((l, i) => ({ ...l, date: i ? '2026-03-10' : '2026-03-09' })), '2026-03-11');
    expect(full).toHaveLength(0); // objectif de la semaine déjà atteint
  });
});

describe('dates', () => {
  it('une session à 0 h 30 compte dans la veille', () => {
    expect(dayKeyOf(new Date(2026, 2, 11, 0, 30))).toBe('2026-03-10');
    expect(dayKeyOf(new Date(2026, 2, 11, 4, 0))).toBe('2026-03-11');
  });
  it('lundi de la semaine', () => {
    expect(weekStart(DAY)).toBe('2026-03-09');
    expect(weekStart('2026-03-15')).toBe('2026-03-09');
  });
  it('heures silencieuses qui passent minuit', () => {
    expect(isInTimeRange('23:00', '22:30', '07:00')).toBe(true);
    expect(isInTimeRange('06:59', '22:30', '07:00')).toBe(true);
    expect(isInTimeRange('12:00', '22:30', '07:00')).toBe(false);
  });
});
