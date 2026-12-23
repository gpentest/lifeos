// Compréhension locale (sans réseau ni IA) d'un événement écrit en français.
// Ne crée rien : renvoie un brouillon que l'utilisateur confirme.

import { addDays, isoWeekday, localDateKey } from './dates';
import type { ISODate, Recurrence } from './types';

export interface EventDraft {
  title: string;
  date: ISODate;
  time: string | null; // 'HH:MM' ; null = aucune heure comprise
  durationMin: number;
  recurrence: Recurrence | null;
  categoryHint: string | null; // nom de catégorie à rechercher
  isFixed: boolean;
  isReminder: boolean; // « rappelle-moi de… »
  /** Valeurs supposées, à signaler avant confirmation. */
  assumed: ('date' | 'time' | 'duration')[];
}

const DAYS: Record<string, number> = { lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6, dimanche: 7 };
const DAY = '(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?';
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const NUMBERS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50 };
const NUM = `(\\d{1,3}|${Object.keys(NUMBERS).join('|')})`;
const num = (s: string) => NUMBERS[s] ?? Number(s);

const PART_TIME: Record<string, string> = { matin: '08:00', midi: '12:00', 'apres-midi': '14:00', soir: '20:00', nuit: '22:00' };

const CATEGORY_WORDS: [RegExp, string][] = [
  [/\b(prier|prieres?|priere)\b/, 'Prière'],
  [/\b(dormir|coucher|sommeil|sieste)\b/, 'Sommeil'],
  [/\b(sport|courir|footing|musculation|gym|marche|natation|football|velo|yoga)\b/, 'Sport'],
  [/\b(lire|lecture|livre)\b/, 'Lecture'],
  [/\b(etudier|etudes?|reviser|revisions?|cours|examen|devoirs?|apprendre|apprentissage|formation)\b/, 'Études'],
  [/\b(rendez-vous|rdv|medecin|dentiste|docteur|entretien)\b/, 'Rendez-vous'],
  [/\b(reunion|travail|travailler|bureau|boulot)\b/, 'Travail'],
  [/\b(projet|projets)\b/, 'Projets personnels'],
  [/\b(pause|repos|reposer)\b/, 'Repos'],
];

/** Minuscules sans accents, MÊME LONGUEUR que l'entrée (les positions restent valables pour le titre). */
export function fold(s: string): string {
  return [...s.replace(/[’‘]/g, "'")]
    .map((ch) => {
      const f = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      return f.length === ch.length ? f : ch.toLowerCase().length === ch.length ? ch.toLowerCase() : ch;
    })
    .join('');
}

const hm = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

export function parseEvent(input: string, now: Date): EventDraft | null {
  const text = input.normalize('NFC').trim();
  let f = fold(text);
  if (!f) return null;
  const whole = f;
  const today = localDateKey(now);

  /** Trouve un motif, efface sa zone (remplacée par des '\0' de même longueur) et renvoie la correspondance. */
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(f);
    if (m) f = f.slice(0, m.index) + '\0'.repeat(m[0].length) + f.slice(m.index + m[0].length);
    return m;
  };

  const assumed: EventDraft['assumed'] = [];
  let date: ISODate | null = null;
  let time: string | null = null;
  let durationMin: number | null = null;
  let recurrence: Recurrence | null = null;
  let part: string | null = null;
  let byWeekday = false;
  let m: RegExpExecArray | null;

  // --- « dans 30 minutes », « dans 2 heures », « dans 3 jours »
  if ((m = take(new RegExp(`\\bdans ${NUM} ?(minutes?|mins?|heures?|h|jours?|semaines?)\\b`)))) {
    const n = num(m[1]);
    if (/^(j|s)/.test(m[2])) date = addDays(today, m[2][0] === 's' ? n * 7 : n);
    else {
      const at = new Date(now.getTime() + n * (m[2][0] === 'h' ? 60 : 1) * 60_000);
      date = localDateKey(at);
      time = hm(at.getHours(), at.getMinutes());
    }
  }

  // --- récurrence
  const weekly = (days: number[], interval = 1): Recurrence => ({ frequency: 'weekly', interval, daysOfWeek: [...new Set(days)].sort((a, b) => a - b) });
  if (take(/\b(du lundi au vendredi|en semaine|(tous )?les jours de (la )?semaine)\b/)) recurrence = weekly([1, 2, 3, 4, 5]);
  else if (take(/\b(tous les|chaque) week-?ends?\b/)) recurrence = weekly([6, 7]);
  else if ((m = take(new RegExp(`\\btous les ${NUM} jours\\b`)))) recurrence = { frequency: 'daily', interval: Math.max(1, num(m[1])) };
  else if (take(/\b(tous les jours|chaque jour|quotidiennement)\b/)) recurrence = { frequency: 'daily', interval: 1 };
  else if ((m = take(/\b(?:tous les|toutes les|chaque) (matin|midi|apres-midi|soir|nuit)s?\b/))) {
    recurrence = { frequency: 'daily', interval: 1 };
    part = m[1];
  } else if (take(/\b(tous les|chaque) mois\b/)) recurrence = { frequency: 'monthly', interval: 1 };

  if (!recurrence) {
    const list = `${DAY}(?:(?:\\s*,\\s*(?:et )?|\\s+et\\s+)(?:les? |tous les )?${DAY})*`;
    const every = take(new RegExp(`\\b(?:tous les|chaque|les) (?:${list})`)) ?? take(new RegExp(`\\b${DAY}(?:(?:\\s*,\\s*(?:et )?|\\s+et\\s+)(?:le )?${DAY})+`));
    if (every) recurrence = weekly([...every[0].matchAll(new RegExp(DAY, 'g'))].map((x) => DAYS[x[1]]));
    else if (take(/\b(toutes les semaines|chaque semaine)\b/)) recurrence = weekly([]); // jour précisé plus bas
  }

  // --- plage « de 14h à 16h30 », « entre 14h et 16h »
  const CLOCK = '(\\d{1,2})\\s?(?:heures?|h|:)\\s?([0-5]\\d)?';
  if ((m = take(new RegExp(`\\b(?:de|entre) ${CLOCK}\\s?(?:a|et|jusqu'a) ${CLOCK}(?!\\d)`)))) {
    const a = Number(m[1]) * 60 + Number(m[2] ?? 0);
    const b = Number(m[3]) * 60 + Number(m[4] ?? 0);
    if (a < 1440 && b <= 1440) {
      time = hm(Math.floor(a / 60), a % 60);
      durationMin = b > a ? b - a : b + 1440 - a;
    }
  }

  // --- durée
  if (durationMin == null) {
    if (take(/\b(pendant |durant |pour )?(une )?demi-?\s?heure( de| d')?\b/)) durationMin = 30;
    else if ((m = take(new RegExp(`\\b(?:pendant|durant|pour|duree(?: de)?) ${NUM}\\s?(?:heures?|h)(?:\\s?([0-5]\\d)\\b| (et demie))?`)))) durationMin = num(m[1]) * 60 + (m[2] ? Number(m[2]) : m[3] ? 30 : 0);
    else if ((m = take(new RegExp(`\\b(?:pendant |durant |pour )?${NUM}\\s?(?:minutes?|mins?|mn)\\b(?: de | d')?`)))) durationMin = num(m[1]);
    // « une heure de sport », « 2 heures d'étude » (mais pas « à 9 heures de… »)
    else if ((m = take(new RegExp(`(?<!\\ba )(?<!\\bvers )\\b${NUM}\\s?(?:heures?|h)(?: et (demie))? (?:de |d')(?!l')`)))) durationMin = num(m[1]) * 60 + (m[2] ? 30 : 0);
    if (durationMin != null && (durationMin < 1 || durationMin > 1440)) durationMin = null;
  }

  // --- heure
  if (!time) {
    if ((m = take(/(?:\b(?:a|vers|des|pour) )?\b(\d{1,2})\s?(?:heures?|h|:)(?:\s?([0-5]\d)(?!\d)| (et demie|et quart))?(?: (?:du |de l')(matin|soir|apres-midi))?/))) {
      let h = Number(m[1]);
      const min = m[2] ? Number(m[2]) : m[3] === 'et demie' ? 30 : m[3] ? 15 : 0;
      if ((m[4] === 'soir' || m[4] === 'apres-midi') && h < 12) h += 12;
      if (h === 24) h = 0;
      if (h < 24) time = hm(h, min);
    } else if (take(/\b(a |vers )?midi\b/)) time = '12:00';
    else if (take(/\b(a |vers )?minuit\b/)) time = '00:00';
  }

  // --- date
  if (!date) {
    if (take(/\bapres-?\s?demain\b/)) date = addDays(today, 2);
    else if (take(/\bdemain\b/)) date = addDays(today, 1);
    else if (take(/\baujourd'hui\b/)) date = today;
    else if ((m = take(/\b(?:ce|cet|cette) (matin|midi|apres-midi|soir|nuit)\b/))) {
      date = today;
      part = m[1];
    } else if ((m = take(new RegExp(`\\b(?:le )?(?:${DAY} )?(\\d{1,2})(?:er)? (${MONTHS.join('|')})(?: (\\d{4}))?\\b`)))) {
      date = futureDate(Number(m[2]), MONTHS.indexOf(m[3]), m[4] ? Number(m[4]) : null, today);
    } else if ((m = take(/\b(?:le )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/))) {
      date = futureDate(Number(m[1]), Number(m[2]) - 1, m[3] ? Number(m[3]) : null, today);
    } else if ((m = take(new RegExp(`\\b(?:le |ce )?${DAY}(?: prochain)?\\b`)))) {
      const wd = DAYS[m[1]];
      if (recurrence?.frequency === 'weekly' && !recurrence.daysOfWeek.length) recurrence = weekly([wd]);
      else {
        date = addDays(today, (wd - isoWeekday(today) + 7) % 7);
        byWeekday = true;
      }
    }
  }

  // --- moment de la journée (« dimanche soir », « demain matin »)
  if (!part && (m = take(/\b(?:le |au |en |dans la )?(matin|apres-midi|soir)(?:ee)?\b/))) part = m[1];
  if (!time && part) {
    time = PART_TIME[part];
    assumed.push('time');
  }

  if (recurrence?.frequency === 'weekly' && !recurrence.daysOfWeek.length) recurrence = weekly([isoWeekday(date ?? today)]);

  // --- premier jour : jamais dans le passé
  const passed = time !== null && time <= hm(now.getHours(), now.getMinutes());
  if (recurrence) {
    let d = date ?? today;
    if (d === today && passed) d = addDays(d, 1);
    if (recurrence.frequency === 'weekly') while (!recurrence.daysOfWeek.includes(isoWeekday(d))) d = addDays(d, 1);
    date = d;
  } else if (date === today && passed && byWeekday) {
    date = addDays(today, 7);
  } else if (!date) {
    date = passed ? addDays(today, 1) : today;
    assumed.push('date');
  }

  const isReminder = /\b(rappelle|rappeler|rappel|previens|n'oublie)/.test(whole);
  if (durationMin == null) {
    durationMin = isReminder ? 5 : 30;
    if (!isReminder) assumed.push('duration');
  }

  const title = extractTitle(text, f);
  if (!title) return null;
  const foldedTitle = fold(title);
  const categoryHint = CATEGORY_WORDS.find(([re]) => re.test(foldedTitle))?.[1] ?? null;
  return {
    title,
    date,
    time,
    durationMin,
    recurrence,
    categoryHint,
    isFixed: !isReminder && (categoryHint === 'Rendez-vous' || /\b(cours|examen|reunion)\b/.test(foldedTitle)),
    isReminder,
    assumed,
  };
}

/** Jour/mois dans l'avenir le plus proche ; null si la date n'existe pas. */
function futureDate(d: number, month: number, year: number | null, today: ISODate): ISODate | null {
  const y = year ?? Number(today.slice(0, 4));
  const make = (yy: number) => {
    const x = new Date(yy, month, d);
    return x.getMonth() === month && x.getDate() === d ? localDateKey(x) : null;
  };
  const k = make(y);
  return k && year == null && k < today ? make(y + 1) : k;
}

const FILLER =
  /^(?:(?:s'il te plait|stp|et|puis|alors|que|de|d'|a|le|la|les|pour|pendant|je dois|je veux|je voudrais|j'aimerais|je vais|j'ai prevu(?: de)?|j'ai|il faut(?: que je)?|(?:peux-tu |tu peux )?(?:me rappeler|rappelle-moi|rappelle moi|previens-moi|n'oublie pas)(?: de| d')?|ajoute(?:r|-moi)?|programme(?:r|-moi)?|planifie(?:r|-moi)?|cree(?:r|-moi)?|note(?:r)?|mets(?:-moi)?|un rappel(?: pour)?|un evenement(?: pour)?|un|une|du|des)(?=[\s,.:]|$|(?<='))|[\s,.:;!\-])+/;

/** Ce qui reste du texte une fois retirés date, heure, durée, récurrence et formules d'usage. */
function extractTitle(text: string, folded: string): string {
  let t = '';
  let ft = '';
  for (let i = 0; i < folded.length; i++) {
    const hole = folded[i] === '\0';
    if (hole && ft.endsWith(' ')) continue;
    t += hole ? ' ' : text[i];
    ft += hole ? ' ' : folded[i];
  }
  const lead = FILLER.exec(ft)?.[0].length ?? 0;
  t = t.slice(lead).replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
  t = t.replace(/(?:[\s,.;:!\-]|\s(?:à|a|de|pendant|pour|le|et|vers|dès|en))+$/i, '').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
