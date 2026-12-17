import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, Switch, View } from 'react-native';

import { deleteTask, saveTask, setTaskStatus, useAllData } from '@/data/store';
import { tasksOfDay } from '@/domain/discipline';
import { addDays, atTime, dayKeyOf, formatClock, formatDuration } from '@/domain/dates';
import { conflictsFor, dayCapacityMin, dayLoad, findFreeSlot, type Block } from '@/domain/schedule';
import type { AllData } from '@/domain/aggregate';
import type { Priority, Task } from '@/domain/types';
import { plannedDuration, PRIORITY_LABEL, taskToBlock } from '@/features/tasks';
import { Button, Card, Chip, Field, Row, Screen, SectionTitle, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const DURATIONS = [15, 25, 30, 45, 60, 90, 120];
const REMINDERS: (number | null)[] = [null, 0, 5, 10, 15, 30];
const HM = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function TaskEditor() {
  const params = useLocalSearchParams<{ id: string; day?: string; start?: string; goalId?: string; projectId?: string; skillId?: string }>();
  const data = useAllData();
  if (!data) return <Screen>{null}</Screen>;
  const existing = data.tasks.find((t) => t.id === params.id);
  if (params.id !== 'new' && !existing) {
    return (
      <Screen>
        <T muted>Cette tâche n’existe plus.</T>
      </Screen>
    );
  }
  return <TaskForm key={params.id} data={data} existing={existing ?? null} params={params} />;
}

function TaskForm({
  data,
  existing,
  params,
}: {
  data: AllData;
  existing: Task | null;
  params: { day?: string; start?: string; goalId?: string; projectId?: string; skillId?: string };
}) {
  const { c } = useTheme();
  const isNew = !existing;
  const initDur = existing ? plannedDuration(existing) ?? 30 : 30;
  const [title, setTitle] = useState(existing?.title ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [priority, setPriority] = useState<Priority>(existing?.priority ?? 2);
  const [day, setDay] = useState<string>(() =>
    existing
      ? existing.plannedStart
        ? dayKeyOf(new Date(existing.plannedStart))
        : existing.dueDate ?? existing.top3Date ?? dayKeyOf(new Date())
      : params.day ?? dayKeyOf(new Date()),
  );
  const [start, setStart] = useState<string>(existing?.plannedStart ? formatClock(new Date(existing.plannedStart)) : params.start ?? '');
  const [duration, setDuration] = useState<number>(initDur);
  const [customDur, setCustomDur] = useState(DURATIONS.includes(initDur) ? '' : String(initDur));
  const [isFixed, setFixed] = useState(existing?.isFixed ?? false);
  const [top3, setTop3] = useState(!!existing?.top3Date);
  const [remind, setRemind] = useState<number | null>(existing ? existing.remindBeforeMin : 10);
  const [goalId, setGoalId] = useState<string | null>(existing?.goalId ?? params.goalId ?? null);
  const [projectId, setProjectId] = useState<string | null>(existing?.projectId ?? params.projectId ?? null);
  const skillId = existing?.skillId ?? params.skillId ?? null;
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

  const save = async () => {
    setTouched(true);
    if (!title.trim() || !validTime || !validDay || !validDur) return;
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
      remindBeforeMin: startDate ? remind : null,
    });
    router.back();
  };

  const remove = () =>
    Alert.alert('Supprimer la tâche ?', title, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => void deleteTask(existing!.id).then(() => router.back()) },
    ]);

  const today = dayKeyOf(new Date());
  const tight = analysis?.conflicts.filter((k) => k.kind === 'tight') ?? [];
  const overlaps = analysis?.conflicts.filter((k) => k.kind === 'overlap') ?? [];
  const nameOf = (id: string) => data.tasks.find((t) => t.id === id)?.title ?? '';

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'Nouvelle tâche' : 'Modifier la tâche' }} />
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
      <Row style={{ justifyContent: 'space-between' }}>
        <T>Priorité du jour (top 3)</T>
        <Switch value={top3} onValueChange={setTop3} />
      </Row>

      <SectionTitle>Quand</SectionTitle>
      <Row style={{ flexWrap: 'wrap' }} gap={space.sm}>
        <Chip label="Aujourd’hui" selected={day === today} onPress={() => setDay(today)} />
        <Chip label="Demain" selected={day === addDays(today, 1)} onPress={() => setDay(addDays(today, 1))} />
        <Chip label="Dans 7 jours" selected={day === addDays(today, 7)} onPress={() => setDay(addDays(today, 7))} />
      </Row>
      <Row gap={space.md}>
        <View style={{ flex: 1 }}>
          <Field label="Date (AAAA-MM-JJ)" value={day} onChangeText={setDay} error={!validDay ? 'Format attendu : 2026-03-10' : null} autoCapitalize="none" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Heure de début (vide = non planifiée)" value={start} onChangeText={setStart} placeholder="HH:MM" keyboardType="numbers-and-punctuation" error={!validTime ? 'Format HH:MM' : null} />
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
        <Switch value={isFixed} onValueChange={setFixed} />
      </Row>

      {startDate ? (
        <>
          <SectionTitle>Rappel</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {REMINDERS.map((r) => (
              <Chip key={String(r)} label={r == null ? 'Aucun' : r === 0 ? 'À l’heure' : `${r} min avant`} selected={remind === r} onPress={() => setRemind(r)} />
            ))}
          </View>
        </>
      ) : null}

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

      <Button label={isNew ? 'Créer la tâche' : 'Enregistrer'} onPress={() => void save()} disabled={!validTime || !validDay || !validDur} />
      {existing && existing.status !== 'skipped' && existing.status !== 'done' ? (
        <Button variant="secondary" label="Annuler / reporter sans pénalité" onPress={() => void setTaskStatus(existing, 'skipped').then(() => router.back())} />
      ) : null}
      {existing?.status === 'skipped' ? <Button variant="secondary" label="Réactiver" onPress={() => void setTaskStatus(existing, 'todo')} /> : null}
      {existing ? <Button variant="danger" icon={Trash2} label="Supprimer" onPress={remove} /> : null}
    </Screen>
  );
}
