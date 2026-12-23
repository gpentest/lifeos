// Assistant local : répond à partir des données de l'app, sans réseau. Ne modifie rien ; il renvoie
// une réponse ou une proposition que l'écran soumet à confirmation.

import { dayScore, dayWindow, periodSummary, type AllData } from './aggregate';
import { OVERLOAD_RATIO, POSTPONE_REVIEW_THRESHOLD } from './config';
import { addDays, dayKeyOf, formatClock, formatDuration, parseDayKey } from './dates';
import { tasksOfDay } from './discipline';
import { busySlots, freeSlots, freeStatus } from './freeTime';
import { fold, parseEvent, type EventDraft } from './parseEvent';
import { dayCapacityMin, findFreeSlot } from './schedule';
import type { ISODate, Task } from './types';

export interface Placement {
  taskId: string;
  title: string;
  start: number;
  end: number;
}

export type AssistantReply =
  | { kind: 'text'; text: string }
  | { kind: 'draft'; text: string; draft: EventDraft }
  | { kind: 'plan'; text: string; placements: Placement[]; unplaced: string[] };

const MIN = 60_000;
const DEFAULT_TASK_MIN = 30;

const dayLabel = (day: ISODate, today: ISODate) =>
  day === today ? 'aujourd’hui' : day === addDays(today, 1) ? 'demain' : parseDayKey(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

export function answer(input: string, data: AllData, now: Date, focusActive = false): AssistantReply {
  const f = fold(input.normalize('NFC').trim());
  const today = dayKeyOf(now);
  const text = (t: string): AssistantReply => ({ kind: 'text', text: t });
  const create = /^(ajoute|programme[- ]|planifie[- ]|cree|note|mets)|rappelle|previens/.test(f);

  if (!create) {
    if (/\b(bloque|debloque|limite)/.test(f)) {
return text('Va dans Discipline, puis « Distractions » : tu y choisis les applications à limiter et les activités pendant lesquelles elles le sont. Cela fonctionne dans la version installée sur Android, une fois les autorisations accordées.');
    }
    if (/\b(organise|prepare|planifie|repartis)/.test(f) && /\b(journee|planning|semaine|demain|programme)/.test(f)) {
      const first = /\bdemain\b/.test(f) ? addDays(today, 1) : today;
      const days = /\bsemaine\b/.test(f) ? Array.from({ length: 7 }, (_, i) => addDays(today, i)) : [first];
      return organise(data, days, now);
    }
    if (/temps libre|suis[- ]je libre|creneau/.test(f)) return text(freeTimeText(data, /\bdemain\b/.test(f) ? addDays(today, 1) : today, now, focusActive));
    if (/pourquoi|n'arrive pas|mes difficultes|bilan/.test(f)) return text(analysis(data, today));
    if (/\b(score|discipline)\b/.test(f)) {
      const s = dayScore(data, today);
      return text(
        s.score == null
          ? 'Pas encore de score aujourd’hui : il apparaît dès qu’une tâche ou une habitude est prévue.'
          : `Discipline du jour : ${s.score} %. Tâches : ${s.commitments.done} sur ${s.commitments.total}. Habitudes : ${s.habits.done} sur ${s.habits.total}.`,
      );
    }
    if (/\bprochain(e)? (evenement|activite|tache|rendez-vous)|\bensuite\b|qu'est-ce qui m'attend/.test(f)) {
      const next = data.tasks
        .filter((t) => t.plannedStart && t.status !== 'done' && t.status !== 'skipped' && new Date(t.plannedStart) > now)
        .sort((a, b) => a.plannedStart!.localeCompare(b.plannedStart!))[0];
      if (!next) return text('Aucun événement à venir dans ton planning.');
      const at = new Date(next.plannedStart!);
      return text(`Prochain événement : « ${next.title} », ${dayLabel(dayKeyOf(at), today)} à ${formatClock(at)}.`);
    }
    if (/\b(mon planning|mon programme|ma journee|quoi de prevu|ai-je de prevu|j'ai quoi)\b/.test(f)) {
      return text(listDay(data, /\bdemain\b/.test(f) ? addDays(today, 1) : today, today));
    }
    if (/\?\s*$/.test(f) || /^(combien|quand|comment|quel|quelle|est-ce)\b/.test(f)) return text(HELP);
  }

  const draft = parseEvent(input, now);
  // Une phrase sans aucun repère de temps n'est probablement pas un événement.
  if (!draft || (!create && !draft.time && !draft.recurrence && draft.assumed.includes('date'))) return text(HELP);
  return {
    kind: 'draft',
    draft,
    text: draft.time ? 'Voici ce que j’ai compris. Je l’enregistre ?' : 'Je n’ai pas trouvé d’heure. Choisis-la, ou enregistre sans horaire.',
  };
}

export const HELP =
  'Je n’ai pas compris. Tu peux m’écrire par exemple : « Demain à 9 heures, je dois étudier pendant 2 heures », « Organise ma journée de demain » ou « Combien de temps libre me reste-t-il aujourd’hui ? ».';

export function freeTimeText(data: AllData, day: ISODate, now: Date, focusActive: boolean): string {
  const today = dayKeyOf(now);
  const w = dayWindow(data.profile, day);
  const busy = busySlots(data.tasks, data.categories);
  if (day !== today) {
    const slots = freeSlots(busy, w.start.getTime(), w.end.getTime());
    const total = slots.reduce((s, x) => s + x.end - x.start, 0) / MIN;
    return `${dayLabel(day, today).replace(/^./, (x) => x.toUpperCase())}, tu as ${formatDuration(total)} sans activité prévue, entre ${data.profile.wakeTime} et ${data.profile.sleepTime}.`;
  }
  const s = freeStatus({ now: now.getTime(), dayStart: w.start.getTime(), dayEnd: w.end.getTime(), busy, focusActive });
  const total = `Il te reste ${formatDuration(s.totalMin)} de temps libre aujourd’hui.`;
  if (s.state === 'focus') return `Une session de concentration est en cours. ${total}`;
  if (s.state === 'busy') return `Activité en cours jusqu’à ${formatClock(new Date(s.until!))}. ${total}`;
  if (s.state === 'sleep') return s.until ? `Ta journée commence à ${data.profile.wakeTime}. ${total}` : 'Ta journée est terminée : c’est le moment de te reposer.';
  return `Tu es libre pendant ${formatDuration((s.until! - now.getTime()) / MIN)}, jusqu’à ${formatClock(new Date(s.until!))}. ${total}`;
}

function listDay(data: AllData, day: ISODate, today: ISODate): string {
  const tasks = tasksOfDay(data.tasks, day, (d) => dayKeyOf(d)).filter((t) => t.status !== 'skipped');
  if (!tasks.length) return `Rien de prévu ${dayLabel(day, today)}.`;
  const lines = tasks
    .sort((a, b) => (a.plannedStart ?? '9').localeCompare(b.plannedStart ?? '9'))
    .map((t) => `• ${t.plannedStart ? formatClock(new Date(t.plannedStart)) : 'sans horaire'} : ${t.title}${t.status === 'done' ? ' (fait)' : ''}`);
  return `Prévu ${dayLabel(day, today)} :\n${lines.join('\n')}`;
}

/**
 * Place les tâches sans horaire dans les créneaux libres, par priorité, en laissant une marge entre deux activités
 * et sans dépasser le seuil de surcharge (il doit rester du vrai temps libre). Ne touche à aucun événement déjà planifié.
 */
export function organise(data: AllData, days: ISODate[], now: Date): AssistantReply {
  const last = days[days.length - 1];
  const pending = data.tasks
    .filter((t) => !t.plannedStart && t.status === 'todo' && (!t.dueDate || t.dueDate <= last || (t.top3Date !== null && days.includes(t.top3Date))))
    .sort((a, b) => a.priority - b.priority || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  if (!pending.length) return { kind: 'text', text: 'Aucune tâche sans horaire à placer. Ajoute d’abord ce que tu veux faire, je trouverai les créneaux.' };

  const limit = dayCapacityMin(data.profile.wakeTime, data.profile.sleepTime) * OVERLOAD_RATIO;
  const busy = busySlots(data.tasks, data.categories);
  const state = days.map((day) => {
    const w = dayWindow(data.profile, day);
    const occupied = busy.filter((b) => b.end > w.start.getTime() && b.start < w.end.getTime()).map((b) => ({ start: b.start, end: b.end }));
    const step = 5 * MIN;
    const from = Math.ceil(Math.max(w.start.getTime() + 60 * MIN, now.getTime() + step) / step) * step;
    return { day, occupied, from, until: w.end.getTime() - 60 * MIN, load: occupied.reduce((s, b) => s + (b.end - b.start) / MIN, 0) };
  });

  const placements: Placement[] = [];
  const unplaced: string[] = [];
  for (const t of pending) {
    const dur = t.estimatedMin ?? DEFAULT_TASK_MIN;
    let done = false;
    for (const s of [...state].sort((a, b) => (days.length > 1 ? a.load - b.load : 0) || a.day.localeCompare(b.day))) {
      if (t.dueDate && t.dueDate >= days[0] && s.day > t.dueDate) continue;
      if (s.load + dur > limit) continue;
      const slot = findFreeSlot(s.occupied, dur, s.from, s.until, data.profile.defaultBufferMin);
      if (!slot) continue;
      s.occupied.push(slot);
      s.load += dur;
      placements.push({ taskId: t.id, title: t.title, ...slot });
      done = true;
      break;
    }
    if (!done) unplaced.push(t.title);
  }
  if (!placements.length) return { kind: 'text', text: 'Aucun créneau assez long sans surcharger la période. Raccourcis une tâche ou choisis un autre jour.' };
  placements.sort((a, b) => a.start - b.start);
  return { kind: 'plan', text: 'Voici ma proposition. Rien n’est modifié tant que tu ne confirmes pas.', placements, unplaced };
}

/** Constats tirés des 14 derniers jours ; chaque phrase s'appuie sur un chiffre calculé. */
export function analysis(data: AllData, today: ISODate): string {
  const from = addDays(today, -14);
  const to = addDays(today, -1);
  const s = periodSummary(data, from, to, today);
  if (s.tasks.total < 5) return 'Je n’ai pas encore assez de données pour répondre honnêtement : il me faut au moins 5 tâches prévues sur les 14 derniers jours.';
  const facts = [`Sur les 14 derniers jours, tu as terminé ${s.tasks.done} tâches sur ${s.tasks.total}.`];
  const capacity = dayCapacityMin(data.profile.wakeTime, data.profile.sleepTime);
  let overloaded = 0;
  const missed = new Map<string, { n: number; total: number }>();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const tasks = tasksOfDay(data.tasks, d, (x) => dayKeyOf(x)).filter((t) => t.status !== 'skipped');
    const planned = tasks.reduce((n, t) => n + (t.plannedStart && t.plannedEnd ? (Date.parse(t.plannedEnd) - Date.parse(t.plannedStart)) / MIN : 0), 0);
    if (capacity > 0 && planned / capacity > OVERLOAD_RATIO) overloaded++;
    for (const t of tasks) {
      if (!t.plannedStart) continue;
      const h = new Date(t.plannedStart).getHours();
      const part = h < 12 ? 'le matin' : h < 18 ? 'l’après-midi' : 'le soir';
      const x = missed.get(part) ?? { n: 0, total: 0 };
      x.total++;
      if (t.status !== 'done') x.n++;
      missed.set(part, x);
    }
  }
  if (overloaded) facts.push(`${overloaded} journée${overloaded > 1 ? 's étaient surchargées' : ' était surchargée'} : prévois moins, tu tiendras mieux.`);
  const worst = [...missed.entries()].filter(([, x]) => x.total >= 4 && x.n / x.total >= 0.5).sort((a, b) => b[1].n / b[1].total - a[1].n / a[1].total)[0];
  if (worst) facts.push(`Tu tiens moins tes engagements ${worst[0]} (${worst[1].n} non terminés sur ${worst[1].total}) : place l’essentiel à un autre moment.`);
  const postponed = postponedTooOften(data.tasks);
  if (postponed.length) facts.push(`Reportées plusieurs fois : ${postponed.slice(0, 3).map((t) => `« ${t.title} »`).join(', ')}. Découpe-les ou change leur horaire.`);
  if (s.habitsTracked && s.habitsRegular < s.habitsTracked) facts.push(`${s.habitsRegular} habitude${s.habitsRegular > 1 ? 's' : ''} sur ${s.habitsTracked} atteignent 70 % de régularité.`);
  if (facts.length === 1) facts.push((s.tasks.rate ?? 0) >= 0.8 ? 'C’est un bon rythme : je ne vois pas de blocage net.' : 'Je ne vois pas de cause nette dans tes données. La Daily Review du soir t’aidera à noter ce qui t’a freiné.');
  return facts.join('\n');
}

export function postponedTooOften(tasks: Task[]): Task[] {
  return tasks.filter((t) => t.status !== 'done' && t.status !== 'skipped' && (t.postponeCount ?? 0) >= POSTPONE_REVIEW_THRESHOLD);
}
