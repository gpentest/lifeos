import { parseEvent } from '../parseEvent';

// mardi 10 mars 2026, 10 h
const now = new Date(2026, 2, 10, 10, 0);
const p = (s: string) => parseEvent(s, now)!;
const daily = { frequency: 'daily', interval: 1 };

describe('exemples du cahier des charges', () => {
  it.each([
    ['Demain à 9 heures, je dois étudier pendant 2 heures.', { title: 'Étudier', date: '2026-03-11', time: '09:00', durationMin: 120, recurrence: null, categoryHint: 'Études' }],
    ['Tous les jours à 23 heures, rappelle-moi de dormir.', { title: 'Dormir', date: '2026-03-10', time: '23:00', recurrence: daily, isReminder: true, categoryHint: 'Sommeil' }],
    ['Chaque matin à 7 heures, rappelle-moi de prier.', { title: 'Prier', date: '2026-03-11', time: '07:00', recurrence: daily, categoryHint: 'Prière' }],
    ['Vendredi à 15 heures, j’ai un rendez-vous.', { title: 'Rendez-vous', date: '2026-03-13', time: '15:00', isFixed: true }],
    ['Lundi, mercredi et vendredi, je veux faire du sport.', { title: 'Faire du sport', date: '2026-03-11', time: null, recurrence: { frequency: 'weekly', interval: 1, daysOfWeek: [1, 3, 5] } }],
    ['Dimanche soir, rappelle-moi de préparer ma semaine.', { title: 'Préparer ma semaine', date: '2026-03-15', time: '20:00', recurrence: null, assumed: ['time'] }],
    ['Tous les soirs, je veux lire pendant 30 minutes.', { title: 'Lire', time: '20:00', durationMin: 30, recurrence: daily, categoryHint: 'Lecture' }],
    ['Rappelle-moi de dormir à 23 heures.', { title: 'Dormir', date: '2026-03-10', time: '23:00' }],
    ['Ajoute une heure de sport tous les samedis.', { title: 'Sport', date: '2026-03-14', durationMin: 60, recurrence: { frequency: 'weekly', interval: 1, daysOfWeek: [6] } }],
  ])('%s', (text, expected) => {
    expect(p(text)).toMatchObject(expected);
  });
});

describe('autres formulations', () => {
  it.each([
    ['Réunion de 14h à 15h30 demain', { title: 'Réunion', date: '2026-03-11', time: '14:00', durationMin: 90, isFixed: true }],
    ['Dentiste le 12 avril à 8h30', { title: 'Dentiste', date: '2026-04-12', time: '08:30' }],
    ['Payer le loyer le 05/01', { title: 'Payer le loyer', date: '2027-01-05' }],
    ['Appeler maman dans 30 minutes', { title: 'Appeler maman', date: '2026-03-10', time: '10:30' }],
    ['Courir à 7 heures du soir', { title: 'Courir', time: '19:00', date: '2026-03-10' }],
    ['Réviser 45 min après-demain à 18h', { title: 'Réviser', durationMin: 45, date: '2026-03-12', time: '18:00' }],
    ['Travailler sur mon projet du lundi au vendredi à 14h', { title: 'Travailler sur mon projet', recurrence: { frequency: 'weekly', interval: 1, daysOfWeek: [1, 2, 3, 4, 5] } }],
    ['Yoga à 8h', { title: 'Yoga', date: '2026-03-11', assumed: ['date', 'duration'] }],
    ['Mardi à 9h, piscine', { title: 'Piscine', date: '2026-03-17' }],
    ['Étudier une demi-heure à midi', { title: 'Étudier', durationMin: 30, time: '12:00' }],
  ])('%s', (text, expected) => {
    expect(p(text)).toMatchObject(expected);
  });

  it('ne crée rien sans sujet', () => {
    expect(parseEvent('demain à 9h', now)).toBeNull();
    expect(parseEvent('   ', now)).toBeNull();
  });
});
