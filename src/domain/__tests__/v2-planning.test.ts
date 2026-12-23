import { answer, organise } from '../assistant';
import type { AllData } from '../aggregate';
import { busySlots, freeSlots, freeStatus } from '../freeTime';
import { describeRecurrence, missingOccurrences, occurrenceId, occursOn } from '../recurrence';
import { reminder } from '../reminders';
import type { EventSeries } from '../types';
import { at, iso, task } from './fixtures';

const series = (p: Partial<EventSeries> = {}): EventSeries => ({
  id: '0b7f3c1e-1111-4222-8333-abcdefabcdef', title: 'Sport', notes: '', categoryId: null, goalId: null, projectId: null, skillId: null,
  priority: 2, isFixed: false, startTime: '18:00', durationMin: 60, recurrence: { frequency: 'daily', interval: 1 },
  startDate: '2026-03-10', endDate: null, reminders: [reminder(0)], ...p,
});
const data = (p: Partial<AllData> = {}): AllData => ({
  categories: [], tasks: [], habits: [], habitLogs: [], goals: [], milestones: [], projects: [], skillLogs: [], focusSessions: [], reviews: [],
  profile: { displayName: '', wakeTime: '07:00', sleepTime: '23:00', quietStart: null, quietEnd: null, maxNotifsPerDay: 8, defaultBufferMin: 10, aiConsent: false, theme: 'system' },
  ...p,
});

describe('récurrence', () => {
  it('jours choisis, intervalle et fin', () => {
    const s = series({ recurrence: { frequency: 'weekly', interval: 2, daysOfWeek: [2, 5] }, endDate: '2026-03-27' });
    const days = missingOccurrences(s, new Set(), '2026-03-01', '2026-04-30').map((t) => t.occurrenceDate);
    expect(days).toEqual(['2026-03-10', '2026-03-13', '2026-03-24', '2026-03-27']);
  });

  it('tous les mois : le 31 devient le dernier jour des mois courts', () => {
    const s = series({ startDate: '2026-01-31', recurrence: { frequency: 'monthly', interval: 1 } });
    expect(['2026-02-28', '2026-03-31', '2026-04-30'].every((d) => occursOn(s, d))).toBe(true);
    expect(occursOn(s, '2026-03-28')).toBe(false);
  });

  it('identifiants valides, stables, et occurrence supprimée non recréée', () => {
    const s = series();
    const id = occurrenceId(s.id, '2026-03-11');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    const ts = missingOccurrences(s, new Set([id]), '2026-03-10', '2026-03-12');
    expect(ts.map((t) => t.occurrenceDate)).toEqual(['2026-03-10', '2026-03-12']);
  });

  it('garde la même heure locale au changement d’heure', () => {
    const ts = missingOccurrences(series(), new Set(), '2026-03-27', '2026-03-31');
    expect(ts.map((t) => new Date(t.plannedStart!).getHours())).toEqual([18, 18, 18, 18, 18]);
  });

  it('description lisible', () => {
    expect(describeRecurrence({ frequency: 'weekly', interval: 1, daysOfWeek: [5, 1, 3] })).toBe('Chaque lundi, mercredi et vendredi');
    expect(describeRecurrence({ frequency: 'weekly', interval: 1, daysOfWeek: [1, 2, 3, 4, 5] })).toBe('Du lundi au vendredi');
  });
});

describe('temps libre', () => {
  it('ignore les chevauchements et les trous trop courts', () => {
    const slots = freeSlots([{ start: at(9), end: at(11) }, { start: at(10), end: at(10, 30) }, { start: at(11, 5), end: at(12) }], at(8), at(13));
    expect(slots).toEqual([{ start: at(8), end: at(9) }, { start: at(12), end: at(13) }]);
  });

  it('un événement « Temps libre » n’occupe pas, une tâche faite non plus', () => {
    const cats = [{ id: 'l', name: 'Temps libre', color: '', icon: '', kind: 'rest' as const, position: 0 }];
    const t = (p = {}) => task({ plannedStart: iso(9), plannedEnd: iso(10), ...p });
    expect(busySlots([t({ categoryId: 'l' }), t({ status: 'done' }), t()], cats)).toHaveLength(1);
  });

  it('état courant : libre, occupé, concentration, sommeil', () => {
    const base = { dayStart: at(7), dayEnd: at(23), busy: [{ taskId: 'a', start: at(14), end: at(15) }], focusActive: false };
    expect(freeStatus({ ...base, now: at(13, 15) })).toMatchObject({ state: 'free', until: at(14), totalMin: 45 + 8 * 60 });
    expect(freeStatus({ ...base, now: at(14, 30) })).toMatchObject({ state: 'busy', until: at(15), taskId: 'a' });
    expect(freeStatus({ ...base, now: at(13), focusActive: true }).state).toBe('focus');
    expect(freeStatus({ ...base, now: at(6) })).toMatchObject({ state: 'sleep', until: at(7) });
    expect(freeStatus({ ...base, now: at(23, 30) }).state).toBe('sleep');
  });
});

describe('assistant', () => {
  const now = new Date(at(10));
  it('distingue une question d’un événement', () => {
    expect(answer('Combien de temps libre me reste-t-il aujourd’hui ?', data(), now)).toEqual({ kind: 'text', text: 'Tu es libre pendant 13 h, jusqu’à 23:00. Il te reste 13 h de temps libre aujourd’hui.' });
    expect(answer('Dimanche soir, rappelle-moi de préparer ma semaine', data(), now).kind).toBe('draft');
    expect(answer('Ajoute une heure de sport tous les samedis', data(), now).kind).toBe('draft');
    expect(answer('bla bla', data(), now).kind).toBe('text');
  });

  it('oriente vers le réglage des distractions sans prétendre avoir bloqué', () => {
    expect(answer('Bloque mes applications distrayantes pendant ma séance d’étude', data(), now)).toMatchObject({ kind: 'text', text: expect.stringContaining('Discipline') });
  });

  it('organise : par priorité, autour des événements existants', () => {
    const tasks = [
      task({ title: 'Basse', priority: 4, estimatedMin: 60, dueDate: '2026-03-10' }),
      task({ title: 'Haute', priority: 1, estimatedMin: 60, dueDate: '2026-03-10' }),
      task({ title: 'Cours', plannedStart: iso(11, 30), plannedEnd: iso(13), isFixed: true }),
    ];
    const r = organise(data({ tasks }), ['2026-03-10'], now);
    expect(r).toMatchObject({ kind: 'plan', placements: [{ title: 'Haute', start: at(10, 5) }, { title: 'Basse', start: at(13, 10) }] });
  });

  it('analyse : refuse de conclure sans données suffisantes', () => {
    expect(answer('Pourquoi est-ce que je n’arrive pas à respecter mes objectifs ?', data(), now)).toMatchObject({ text: expect.stringContaining('pas encore assez de données') });
  });
});
