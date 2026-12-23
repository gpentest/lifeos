import type { AllData } from '../aggregate';
import { startFocus } from '../focus';
import { planNotifications } from '../notifications';
import { reminder } from '../reminders';
import { DEFAULT_GUARD, defaultCategoryIds, guardPayload, lockState, loosens, restrictionWindows, type GuardSettings } from '../restrictions';
import { DEFAULT_VOICE, phrase, planAnnouncements, samplePhrase, spokenTime, STYLES, type VoiceStyle } from '../voice';
import { at, iso, task } from './fixtures';

const profile = { displayName: 'Alex', wakeTime: '07:00', sleepTime: '22:30', quietStart: null, quietEnd: null, maxNotifsPerDay: 8, defaultBufferMin: 10, aiConsent: false, theme: 'system' as const };
const cats = [
  { id: 'etude', name: 'Études', color: '', icon: '', kind: 'productive' as const, position: 0 },
  { id: 'libre', name: 'Temps libre', color: '', icon: '', kind: 'rest' as const, position: 1 },
];
const data = (tasks = [] as AllData['tasks']): AllData => ({
  categories: cats, tasks, habits: [], habitLogs: [], goals: [], milestones: [], projects: [], skillLogs: [], focusSessions: [], reviews: [], profile,
});
const now = at(8);
const plan = (tasks: AllData['tasks'], s = {}) => planAnnouncements({ now, settings: { ...DEFAULT_VOICE, enabled: true, wake: false, bedtime: false, ...s }, plan: planNotifications({ now, ...data(tasks) }), profile });

describe('voix', () => {
  it('heures dites naturellement', () => {
    expect([spokenTime(new Date(at(0))), spokenTime(new Date(at(1, 5))), spokenTime(new Date(at(12, 30))), spokenTime(new Date(at(21))), spokenTime(new Date(at(14)))]).toEqual(['minuit', 'une heure 5', 'midi 30', 'vingt et une heures', '14 heures']);
  });

  it('chaque style produit une phrase différente', () => {
    expect(new Set((Object.keys(STYLES) as VoiceStyle[]).map(samplePhrase)).size).toBe(5);
  });

  it('annonce les événements réels, avec la phrase personnalisée', () => {
    const t = task({ title: 'Anglais', plannedStart: iso(10), plannedEnd: iso(11), reminders: [reminder(10), { ...reminder(0), message: 'Allez, au travail !' }] });
    expect(plan([t])).toEqual([
      { at: at(9, 50), text: 'Dans 10 minutes : Anglais. Tu peux te préparer doucement.' },
      { at: at(10), text: 'Allez, au travail !' },
    ]);
  });

  it('se tait si la voix est coupée : globalement, par événement ou hors plage', () => {
    const t = (p = {}) => task({ plannedStart: iso(20), plannedEnd: iso(21), reminders: [{ ...reminder(0), ...p }] });
    expect(plan([t()], { enabled: false })).toEqual([]);
    expect(plan([t({ voice: false })])).toEqual([]);
    expect(plan([t()], { to: '19:00' })).toEqual([]);
    expect(plan([t()])).toHaveLength(1);
  });

  it('réunit les annonces de la même minute et répète sur demande', () => {
    const t = (title: string) => task({ title, plannedStart: iso(10), plannedEnd: iso(11), reminders: [reminder(0)] });
    expect(plan([t('A'), t('B')])).toHaveLength(1);
    expect(plan([t('A')], { repeat: 2 })[0].text).toContain('Je répète.');
  });

  it('réveil et coucher progressif', () => {
    const items = planAnnouncements({ now, settings: { ...DEFAULT_VOICE, enabled: true }, plan: [], profile, days: 1 });
    expect(items.slice(0, 4).map((x) => x.at)).toEqual([at(22), at(22, 20), at(22, 30), at(7, 0, 11)]);
    expect(items[3].text).toContain('Bonjour Alex, il est 7 heures.');
  });

  it('phrase de fin', () => {
    expect(phrase({ title: 'Étudier', kind: 'end', minutes: 5, until: null, message: null }, at(10), 'calm')).toBe('Il te reste 5 minutes pour : Étudier.');
  });
});

describe('restrictions', () => {
  const s: GuardSettings = { ...DEFAULT_GUARD, enabled: true, apps: ['com.tiktok'], duringSleep: false };
  const study = task({ title: 'Réviser', categoryId: 'etude', plannedStart: iso(9), plannedEnd: iso(11) });

  it('limite pendant les études, pas pendant le temps libre ni une tâche finie', () => {
    const tasks = [study, task({ categoryId: 'libre', plannedStart: iso(12), plannedEnd: iso(13) }), task({ categoryId: 'etude', plannedStart: iso(14), plannedEnd: iso(15), status: 'done' })];
    expect(restrictionWindows(data(tasks), s, null, now)).toEqual([{ start: at(9), end: at(11), title: 'Tu avais prévu : Réviser' }]);
  });

  it('rien n’est limité si désactivé ou sans application', () => {
    expect(restrictionWindows(data([study]), { ...s, enabled: false }, null, now)).toEqual([]);
    expect(restrictionWindows(data([study]), { ...s, apps: [] }, null, now)).toEqual([]);
  });

  it('sommeil : la nuit en cours compte encore à 5 h', () => {
    const w = restrictionWindows(data(), { ...s, duringSleep: true }, null, at(5));
    expect(w[0]).toMatchObject({ start: at(22, 30, 9), end: at(7) });
  });

  it('coucher après minuit', () => {
    const d = { ...data(), profile: { ...profile, sleepTime: '00:30' } };
    const w = restrictionWindows(d, { ...s, duringSleep: true }, null, at(12));
    expect(w[0]).toMatchObject({ start: at(0, 30, 11), end: at(7, 0, 11) });
  });

  it('concentration : fin automatique, pauses Pomodoro libres', () => {
    const base = { now, taskId: null, goalText: '', deepWork: true };
    expect(restrictionWindows(data(), s, startFocus({ ...base, mode: 'deep_work', plannedMin: 45 }), now)).toMatchObject([{ start: now, end: at(8, 45) }]);
    const p = restrictionWindows(data(), s, startFocus({ ...base, mode: 'pomodoro', plannedMin: null }), now);
    expect(p.slice(0, 2)).toMatchObject([{ start: at(8), end: at(8, 25) }, { start: at(8, 30), end: at(8, 55) }]);
    expect(restrictionWindows(data(), s, startFocus({ ...base, mode: 'stopwatch', plannedMin: null }), now)[0].end).toBe(at(12));
  });

  it('mode flexible seul : prolongation proposée', () => {
    expect(guardPayload(data(), { ...s, mode: 'flexible' }, null, now).allowBypass).toBe(true);
    expect(guardPayload(data(), { ...s, mode: 'strict' }, null, now).allowBypass).toBe(false);
  });

  it('discipline renforcée : délai, puis fenêtre de modification, puis reverrouillage', () => {
    const strict: GuardSettings = { ...s, mode: 'strict' };
    expect(lockState(strict, now)).toBe('locked');
    const asked = { ...strict, unlockAt: at(8, 10) };
    expect([at(8, 5), at(8, 12), at(8, 25)].map((t) => lockState(asked, t))).toEqual(['waiting', 'open', 'locked']);
    expect(lockState({ ...strict, commitUntil: at(7) }, now)).toBe('open');
  });

  it('distingue assouplir et renforcer', () => {
    const d = defaultCategoryIds(data());
    expect(loosens(s, { ...s, apps: ['com.tiktok', 'com.x'] }, d)).toBe(false);
    expect(loosens(s, { ...s, dailyTotalMin: 30 }, d)).toBe(false);
    expect(loosens({ ...s, dailyTotalMin: 30 }, { ...s, dailyTotalMin: 60 }, d)).toBe(true);
    expect(loosens(s, { ...s, apps: [] }, d)).toBe(true);
    expect(loosens(s, { ...s, categoryIds: [] }, d)).toBe(true);
    expect(loosens({ ...s, mode: 'strict' }, s, d)).toBe(true);
  });
});
