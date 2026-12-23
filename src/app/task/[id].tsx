import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { convertToSeries, deleteTask, loadSeries, replaceSeries, saveSeries, saveTask, setTaskStatus, stopSeries, useAllData } from '@/data/store';
import { useLive } from '@/db/live';
import { tasksOfDay } from '@/domain/discipline';
import { addDays, atTime, dayKeyOf, formatClock, formatDuration, isoWeekday, localDateKey } from '@/domain/dates';
import type { EventDraft } from '@/domain/parseEvent';
import { describeRecurrence } from '@/domain/recurrence';
import { DEFAULT_REMINDERS, reminder, reminderKey, reminderLabel, remindersOf } from '@/domain/reminders';
import { conflictsFor, dayCapacityMin, dayLoad, findFreeSlot, type Block } from '@/domain/schedule';
import type { AllData } from '@/domain/aggregate';
import type { EventSeries, Priority, Recurrence, Reminder, Task } from '@/domain/types';
import { loadVoice } from '@/services/assistantServices';
import { draftCategoryId, draftReminders } from '@/features/drafts';
import { plannedDuration, PRIORITY_LABEL, taskToBlock } from '@/features/tasks';
import { AppSwitch, Button, Card, Chip, Field, Row, Screen, SectionTitle, T, Toggle } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const DURATIONS = [15, 25, 30, 45, 60, 90, 120];
const REMINDERS: Reminder[] = [...[60, 30, 15, 10, 5, 0].map((m) => reminder(m)), reminder(5, 'end'), reminder(0, 'end')];
const REPEATS = [
  ['none', 'Jamais'],
  ['daily', 'Tous les jours'],
  ['weekly', 'Certains jours'],
  ['monthly', 'Tous les mois'],
] as const;
type Repeat = (typeof REPEATS)[number][0];
const DAY_LETTERS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const HM = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function TaskEditor() {
  const params = useLocalSearchParams<{ id: string; day?: string; start?: string; goalId?: string; projectId?: string; skillId?: string; draft?: string }>();
  const data = useAllData();
  if (!data) return <Screen>{null}</Screen>;
  const existing = data.tasks.find((t) => t.id === params.id);
  if (existing?.seriesId) return <OccurrenceEditor key={params.id} data={data} existing={existing} params={params} />;
  if (params.id !== 'new' && !existing) {
    return (
      <Screen>
        <T muted>Cette tâche n’existe plus.</T>
      </Screen>
    );
  }
  return <TaskForm key={params.id} data={data} existing={existing ?? null} params={params} />;
}

/** Charge la série avant d'ouvrir le formulaire d'une occurrence. */
function OccurrenceEditor({ data, existing, params }: { data: AllData; existing: Task; params: FormParams }) {
  const series = useLive(['event_series'], () => loadSeries(existing.seriesId!));
  if (series === undefined) return <Screen>{null}</Screen>;
  return <TaskForm data={data} existing={existing} series={series} params={params} />;
}

type FormParams = { day?: string; start?: string; goalId?: string; projectId?: string; skillId?: string; draft?: string };

function readDraft(raw: string | undefined): EventDraft | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as EventDraft;
  } catch {
    return null;
  }
}

function TaskForm({
  data,
  existing,
  series = null,
  params,
}: {
  data: AllData;
  existing: Task | null;
  series?: EventSeries | null;
  params: FormParams;
}) {
  const { c } = useTheme();
  const isNew = !existing;
  const [draft] = useState(() => (existing ? null : readDraft(params.draft)));
  const initDur = existing ? plannedDuration(existing) ?? 30 : draft?.durationMin ?? 30;
  const [title, setTitle] = useState(existing?.title ?? draft?.title ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(existing ? existing.categoryId : draft ? draftCategoryId(draft, data) : null);
  const [priority, setPriority] = useState<Priority>(existing?.priority ?? 2);
  const [day, setDay] = useState<string>(() =>
    existing
      ? existing.plannedStart
        ? localDateKey(new Date(existing.plannedStart))
        : existing.dueDate ?? existing.top3Date ?? dayKeyOf(new Date())
      : draft?.date ?? params.day ?? dayKeyOf(new Date()),
  );
  const [start, setStart] = useState<string>(existing?.plannedStart ? formatClock(new Date(existing.plannedStart)) : draft?.time ?? params.start ?? '');
  const [duration, setDuration] = useState<number>(initDur);
  const [customDur, setCustomDur] = useState(DURATIONS.includes(initDur) ? '' : String(initDur));
  const [isFixed, setFixed] = useState(existing?.isFixed ?? draft?.isFixed ?? false);
  const [top3, setTop3] = useState(!!existing?.top3Date);
  const [reminders, setReminders] = useState<Reminder[]>(() => (existing ? remindersOf(existing) : draft ? draftReminders(draft) : DEFAULT_REMINDERS));
  const sound = reminders.some((r) => r.sound) || !reminders.length;
  const vibrate = reminders.some((r) => r.vibrate) || !reminders.length;
  const speak = reminders.some((r) => r.voice !== false) || !reminders.length;
  const [message, setMessage] = useState(() => (existing ? remindersOf(existing).find((r) => r.message)?.message ?? '' : ''));
  const startReminder = reminders.some((r) => r.anchor === 'start' && r.offsetMin === 0);
  /** La phrase personnalisée est dite au début de l'événement. */
  const finalReminders = reminders.map((r) => ({ ...r, message: r.anchor === 'start' && r.offsetMin === 0 && message.trim() ? message.trim() : undefined }));
  const initRule = draft?.recurrence ?? null;
  const [repeat, setRepeat] = useState<Repeat>(initRule?.frequency ?? 'none');
  const [repeatDays, setRepeatDays] = useState<number[]>(initRule?.frequency === 'weekly' ? initRule.daysOfWeek : []);
  const [until, setUntil] = useState('');
  const [goalId, setGoalId] = useState<string | null>(existing?.goalId ?? params.goalId ?? null);
  const [projectId, setProjectId] = useState<string | null>(existing?.projectId ?? params.projectId ?? null);
  const skillId = existing?.skillId ?? params.skillId ?? null;
  const voiceOn = useLive(['local_kv'], loadVoice)?.enabled;
  const [touched, setTouched] = useState(false);
  const [nowMs] = useState(() => Date.now());

  const validTime = start === '' || HM.test(start);
  const validDay = DATE.test(day);
  const dur = customDur ? Number(customDur) : duration;
  const validDur = Number.isFinite(dur) && dur >= 1 && dur <= 1440;
  const titleError = touched && !title.trim() ? 'Le titre est obligatoire' : null;

  const startDate = validDay && start && HM.test(start) ? atTime(day, start) : null;
  const endDate = startDate && validDur ? new Date(startDate.getTime() + dur * 60_000) : null;

  const startMs = startDate?.getTime() ?? null;
  const endMs = endDate?.getTime() ?? null;
  const existingId = existing?.id;
  const analysis = useMemo(() => {
    if (!validDay) return null;
    const buffer = data.profile.defaultBufferMin;
    const others = tasksOfDay(data.tasks, day, (d) => dayKeyOf(d))
      .filter((t) => t.id !== existingId && t.status !== 'done' && t.status !== 'skipped')
      .map((t) => taskToBlock(t))
      .filter((b): b is Block => !!b);
    const capacity = dayCapacityMin(data.profile.wakeTime, data.profile.sleepTime);
    if (!startDate || !endDate) return { conflicts: [], others, capacity, load: dayLoad(others, capacity), suggestion: null, buffer };
    const cand: Block = { id: existingId ?? 'new', start: startDate.getTime(), end: endDate.getTime(), isFixed, priority, isTop3: top3, productive: true };
    const conflicts = conflictsFor(cand, others, buffer);
    const dayEnd = atTime(day, data.profile.sleepTime).getTime();
    const suggestion = conflicts.length ? findFreeSlot(others, dur, Math.max(startDate.getTime(), nowMs), dayEnd, buffer) : null;
    return { conflicts, others, capacity, load: dayLoad([...others, cand], capacity), suggestion, buffer };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, day, validDay, startMs, endMs, existingId, isFixed, priority, top3, dur, nowMs]);

  const canRepeat = !series && (isNew || existing?.status === 'todo');
  const interval = initRule && initRule.frequency === repeat ? initRule.interval : 1;
  const rule: Recurrence | null =
    !canRepeat || repeat === 'none'
      ? null
      : repeat === 'weekly'
        ? { frequency: 'weekly', interval, daysOfWeek: repeatDays.length ? repeatDays : validDay ? [isoWeekday(day)] : [1] }
        : { frequency: repeat, interval };
  const untilError = rule && until && (!DATE.test(until) || until < day) ? 'Date AAAA-MM-JJ, après le début' : null;
  const timeMissing = !!rule && !startDate;

  const seriesFields = () => ({
    title: title.trim(),
    notes,
    categoryId,
    goalId,
    projectId,
    skillId,
    priority,
    isFixed,
    startTime: formatClock(startDate!),
    durationMin: dur,
    reminders: finalReminders,
  });

  /** Remplace la série à partir de cette occurrence. Le passé et ce qui est déjà fait ne changent pas. */
  const saveFollowing = async () => {
    setTouched(true);
    if (!series || !existing?.occurrenceDate || !title.trim() || !validTime || !validDay || !validDur || !startDate) return;
    const from = existing.status === 'todo' ? existing.occurrenceDate : addDays(existing.occurrenceDate, 1);
    await replaceSeries(series, from, { ...seriesFields(), recurrence: series.recurrence, startDate: day > from ? day : from, endDate: series.endDate });
    router.back();
  };

  const save = async () => {
    setTouched(true);
    if (!title.trim() || !validTime || !validDay || !validDur || timeMissing || untilError) return;
    if (rule) {
      const input = { ...seriesFields(), recurrence: rule, startDate: day, endDate: until || null };
      if (existing) await convertToSeries(existing.id, input);
      else await saveSeries(input);
      router.back();
      return;
    }
    await saveTask({
      id: existing?.id,
      title: title.trim(),
      notes,
      categoryId,
      goalId,
      projectId,
      skillId,
      priority,
      estimatedMin: dur,
      plannedStart: startDate?.toISOString() ?? null,
      plannedEnd: endDate?.toISOString() ?? null,
      dueDate: startDate ? null : day,
      top3Date: top3 ? day : null,
      isFixed,
      remindBeforeMin: null,
      reminders: startDate ? finalReminders : [],
      postponeCount: 0, // l'horaire vient d'être revu
    });
    router.back();
  };

  const remove = () =>
    Alert.alert('Supprimer ?', title, [
      { text: 'Annuler', style: 'cancel' },
      ...(series && existing?.occurrenceDate
        ? [{ text: 'Celle-ci et les suivantes', style: 'destructive' as const, onPress: () => void stopSeries(series, existing.occurrenceDate!).then(() => router.back()) }]
        : []),
      { text: series ? 'Cette fois seulement' : 'Supprimer', style: 'destructive', onPress: () => void deleteTask(existing!.id).then(() => router.back()) },
    ]);

  const today = dayKeyOf(new Date());
  const tight = analysis?.conflicts.filter((k) => k.kind === 'tight') ?? [];
  const overlaps = analysis?.conflicts.filter((k) => k.kind === 'overlap') ?? [];
  const nameOf = (id: string) => data.tasks.find((t) => t.id === id)?.title ?? '';

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'Nouvel événement' : 'Modifier' }} />
      <Field label="Titre" value={title} onChangeText={setTitle} placeholder="ex. Réviser le chapitre 3" autoFocus={isNew} error={titleError} onBlur={() => setTouched(true)} />

      <SectionTitle>Catégorie</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {data.categories.map((cat) => (
          <Chip key={cat.id} label={cat.name} color={cat.color} selected={categoryId === cat.id} onPress={() => setCategoryId(categoryId === cat.id ? null : cat.id)} />
        ))}
      </View>

      <SectionTitle>Priorité</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {([1, 2, 3, 4] as Priority[]).map((p) => (
          <Chip key={p} label={PRIORITY_LABEL[p]} selected={priority === p} onPress={() => setPriority(p)} />
        ))}
      </View>
      {!rule ? (
      <Row style={{ justifyContent: 'space-between' }}>
        <T>Priorité du jour (top 3)</T>
        <AppSwitch label="Priorité du jour" value={top3} onChange={setTop3} />
      </Row>
      ) : null}

      <SectionTitle>Quand</SectionTitle>
      <Row style={{ flexWrap: 'wrap' }} gap={space.sm}>
        <Chip label="Aujourd’hui" selected={day === today} onPress={() => setDay(today)} />
        <Chip label="Demain" selected={day === addDays(today, 1)} onPress={() => setDay(addDays(today, 1))} />
        <Chip label="Dans 7 jours" selected={day === addDays(today, 7)} onPress={() => setDay(addDays(today, 7))} />
      </Row>
      <Row gap={space.md}>
        <View style={{ flex: 1 }}>
          <Field label="Date" value={day} onChangeText={setDay} error={!validDay ? 'Format attendu : 2026-03-10' : null} autoCapitalize="none" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Début (facultatif)" value={start} onChangeText={setStart} placeholder="HH:MM" keyboardType="numbers-and-punctuation" error={!validTime ? 'Format HH:MM' : touched && timeMissing ? 'Nécessaire pour répéter' : null} />
        </View>
      </Row>

      <SectionTitle>Durée estimée</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {DURATIONS.map((d) => (
          <Chip key={d} label={formatDuration(d)} selected={!customDur && duration === d} onPress={() => { setCustomDur(''); setDuration(d); }} />
        ))}
      </View>
      <Field label="Autre durée (minutes)" value={customDur} onChangeText={setCustomDur} keyboardType="number-pad" placeholder="ex. 50" error={customDur && !validDur ? 'Entre 1 et 1440 minutes' : null} />
      {endDate ? (
        <T size="sm" muted>
          De {start} à {formatClock(endDate)}
        </T>
      ) : null}

      {/* Détection des conflits et de la surcharge */}
      {overlaps.length ? (
        <Card style={{ borderColor: c.danger }}>
          <T weight="600" color={c.danger}>
            Conflit horaire
          </T>
          <T size="sm">Chevauche : {overlaps.map((k) => nameOf(k.a === (existing?.id ?? 'new') ? k.b : k.a)).join(', ')}</T>
          {analysis?.suggestion ? (
            <Button
              small
              variant="secondary"
              label={`Déplacer au prochain créneau libre : ${formatClock(new Date(analysis.suggestion.start))}`}
              onPress={() => setStart(formatClock(new Date(analysis.suggestion!.start)))}
            />
          ) : (
            <T size="sm" muted>
              Aucun créneau libre aujourd’hui pour cette durée.
            </T>
          )}
        </Card>
      ) : tight.length ? (
        <Card style={{ borderColor: c.warning }}>
          <T size="sm" color={c.warning}>
            Moins de {analysis?.buffer} min de marge avec : {tight.map((k) => nameOf(k.a === (existing?.id ?? 'new') ? k.b : k.a)).join(', ')}
          </T>
        </Card>
      ) : null}
      {analysis?.load.overloaded ? (
        <Card style={{ borderColor: c.warning }}>
          <T size="sm" color={c.warning}>
            Journée chargée : {formatDuration(analysis.load.plannedMin)} planifiées pour {formatDuration(analysis.capacity)} disponibles. Garde des marges et du repos.
          </T>
        </Card>
      ) : null}

      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T>Horaire fixe</T>
          <T size="xs" muted>
            Cours, rendez-vous : jamais déplacé lors d’une réorganisation
          </T>
        </View>
        <AppSwitch label="Horaire fixe" value={isFixed} onChange={setFixed} />
      </Row>

      {series ? (
        <Card>
          <T size="sm" weight="600">
            Événement récurrent
          </T>
          <T size="sm" muted>
            {describeRecurrence(series.recurrence)}
            {series.endDate ? `, jusqu’au ${series.endDate}` : ''}
          </T>
        </Card>
      ) : canRepeat ? (
        <>
          <SectionTitle>Répéter</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {REPEATS.map(([k, label]) => (
              <Chip
                key={k}
                label={label}
                selected={repeat === k}
                onPress={() => {
                  setRepeat(k);
                  if (k === 'weekly' && !repeatDays.length && validDay) setRepeatDays([isoWeekday(day)]);
                }}
              />
            ))}
          </View>
          {repeat === 'weekly' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {DAY_LETTERS.map((label, i) => (
                <Chip
                  key={label}
                  label={label}
                  selected={repeatDays.includes(i + 1)}
                  onPress={() => setRepeatDays(repeatDays.includes(i + 1) ? repeatDays.filter((d) => d !== i + 1) : [...repeatDays, i + 1])}
                />
              ))}
            </View>
          ) : null}
          {rule ? (
            <>
              <Field label="Jusqu’au (vide = sans fin)" value={until} onChangeText={setUntil} placeholder="AAAA-MM-JJ" autoCapitalize="none" error={untilError} />
              <T size="sm" muted>
                {describeRecurrence(rule)}
              </T>
            </>
          ) : null}
        </>
      ) : null}

      {startDate ? (
        <>
          <SectionTitle>Rappels</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {REMINDERS.concat(reminders.filter((r) => !REMINDERS.some((x) => reminderKey(x) === reminderKey(r)))).map((r) => {
              const on = reminders.some((x) => reminderKey(x) === reminderKey(r));
              return (
                <Chip
                  key={reminderKey(r)}
                  label={reminderLabel(r)}
                  selected={on}
                  onPress={() => setReminders(on ? reminders.filter((x) => reminderKey(x) !== reminderKey(r)) : [...reminders, { ...r, sound, vibrate, voice: speak }])}
                />
              );
            })}
          </View>
          {reminders.length ? (
            <>
              <Row style={{ justifyContent: 'space-between' }}>
                <T>Son</T>
                <AppSwitch label="Son des rappels" value={sound} onChange={(v) => setReminders(reminders.map((r) => ({ ...r, sound: v })))} />
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                <T>Vibration</T>
                <AppSwitch label="Vibration des rappels" value={vibrate} onChange={(v) => setReminders(reminders.map((r) => ({ ...r, vibrate: v })))} />
              </Row>
              <Toggle
                label="Annonce vocale"
                hint={voiceOn ? 'L’assistant lit le rappel à voix haute' : 'La voix est désactivée : active-la dans Profil, « Voix et sons »'}
                value={speak}
                onChange={(v) => setReminders(reminders.map((r) => ({ ...r, voice: v })))}
              />
              {speak && startReminder ? <Field label="Phrase à dire au début (facultatif)" value={message} onChangeText={setMessage} placeholder="ex. Allez, une heure pour ton projet !" /> : null}
            </>
          ) : (
            <T size="sm" muted>
              Aucun rappel pour cet événement.
            </T>
          )}
        </>
      ) : (
        <T size="sm" muted>
          Indique une heure de début pour régler les rappels, le son et la voix.
        </T>
      )}

      {data.goals.filter((g) => g.status === 'active').length ? (
        <>
          <SectionTitle>Objectif lié</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {data.goals.filter((g) => g.status === 'active').map((g) => (
              <Chip key={g.id} label={g.title} selected={goalId === g.id} onPress={() => setGoalId(goalId === g.id ? null : g.id)} />
            ))}
          </View>
        </>
      ) : null}
      {data.projects.filter((p) => p.status === 'active').length ? (
        <>
          <SectionTitle>Projet lié</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {data.projects.filter((p) => p.status === 'active').map((p) => (
              <Chip key={p.id} label={p.name} selected={projectId === p.id} onPress={() => setProjectId(projectId === p.id ? null : p.id)} />
            ))}
          </View>
        </>
      ) : null}

      <Field label="Notes" value={notes} onChangeText={setNotes} multiline />

      <Button
        label={isNew ? 'Créer' : series ? 'Enregistrer cette fois seulement' : 'Enregistrer'}
        onPress={() => void save()}
        disabled={!validTime || !validDay || !validDur || !!untilError}
      />
      {series && startDate ? (
        <Button variant="secondary" label="Appliquer à celle-ci et aux suivantes" onPress={() => void saveFollowing()} disabled={!validTime || !validDay || !validDur} />
      ) : null}
      {existing && existing.status !== 'skipped' && existing.status !== 'done' ? (
        <Button variant="secondary" label="Annuler / reporter sans pénalité" onPress={() => void setTaskStatus(existing, 'skipped').then(() => router.back())} />
      ) : null}
      {existing?.status === 'skipped' ? <Button variant="secondary" label="Réactiver" onPress={() => void setTaskStatus(existing, 'todo')} /> : null}
      {existing ? <Button variant="danger" icon={Trash2} label="Supprimer" onPress={remove} /> : null}
    </Screen>
  );
}
