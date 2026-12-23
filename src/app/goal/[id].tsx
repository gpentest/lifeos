import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { addMilestone, deleteGoal, deleteMilestone, saveGoal, setGoalStatus, toggleMilestone, useAllData } from '@/data/store';
import { isFutureOccurrence } from '@/domain/recurrence';
import { dayKeyOf, localDateKey } from '@/domain/dates';
import { goalProgress } from '@/domain/goals';
import type { Goal, GoalHorizon, Priority, Task } from '@/domain/types';
import { CompleteTaskSheet, TaskRow } from '@/features/tasks';
import { Button, Card, CheckCircle, Chip, Field, IconButton, ProgressBar, Row, Screen, SectionTitle, T, pct } from '@/ui/components';
import { space } from '@/ui/theme';

const SCOPES: Record<GoalHorizon, { key: string; label: string }[]> = {
  short: [
    { key: 'day', label: 'Quotidien' },
    { key: 'week', label: 'Hebdomadaire' },
    { key: 'month', label: 'Mensuel' },
  ],
  medium: [
    { key: 'skill', label: 'Compétence' },
    { key: 'project', label: 'Projet' },
    { key: 'certification', label: 'Certification' },
  ],
  long: [
    { key: 'career', label: 'Carrière' },
    { key: 'business', label: 'Entrepreneuriat' },
    { key: 'personal', label: 'Développement personnel' },
    { key: 'financial', label: 'Financier' },
    { key: 'academic', label: 'Académique' },
  ],
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function GoalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const data = useAllData();
  const goal = data?.goals.find((g) => g.id === id);
  const [editing, setEditing] = useState(isNew);
  const [completing, setCompleting] = useState<Task | null>(null);
  const [newStep, setNewStep] = useState('');

  if (!data) return <Screen>{null}</Screen>;
  if (!isNew && !goal) return <Screen><T muted>Cet objectif n’existe plus.</T></Screen>;
  if (editing || !goal) return <GoalForm goalId={goal?.id} onDone={(gid) => (isNew ? router.replace(`/goal/${gid}`) : setEditing(false))} />;

  const ms = data.milestones.filter((m) => m.goalId === goal.id).sort((a, b) => a.position - b.position);
  const tasks = data.tasks.filter((t) => t.goalId === goal.id && !isFutureOccurrence(t, localDateKey(new Date())));
  const p = goalProgress(goal, data.milestones, data.tasks);
  const catById = new Map(data.categories.map((c) => [c.id, c]));
  const day = dayKeyOf(new Date());

  return (
    <Screen>
      <Stack.Screen options={{ title: goal.title, headerRight: () => <Button small variant="ghost" label="Modifier" onPress={() => setEditing(true)} /> }} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T weight="700" size="lg" style={{ flex: 1 }}>
            {goal.title}
          </T>
          <T weight="700" size="lg">
            {pct(p.value)}
          </T>
        </Row>
        <ProgressBar value={p.value} height={8} />
        {goal.description ? <T muted>{goal.description}</T> : null}
        <T size="xs" muted>
          {`P${goal.priority}`} · {goal.deadline ? `échéance ${new Date(goal.deadline).toLocaleDateString('fr-FR')}` : 'sans échéance'}
          {p.source === 'manual' ? ' · estimation manuelle' : p.source === 'none' ? ' · ajoute des étapes ou des tâches pour mesurer la progression' : ''}
        </T>
      </Card>

      <SectionTitle>Étapes intermédiaires</SectionTitle>
      <Card>
        {ms.map((m) => (
          <Row key={m.id}>
            <CheckCircle checked={!!m.doneAt} onToggle={() => void toggleMilestone(m)} label={m.title} />
            <T style={{ flex: 1, textDecorationLine: m.doneAt ? 'line-through' : 'none' }}>{m.title}</T>
            <IconButton icon={Trash2} label={`Supprimer ${m.title}`} onPress={() => void deleteMilestone(m.id)} />
          </Row>
        ))}
        <Row>
          <View style={{ flex: 1 }}>
            <Field label="Nouvelle étape" value={newStep} onChangeText={setNewStep} placeholder="ex. Terminer le module 2" onSubmitEditing={() => newStep.trim() && void addMilestone(goal.id, newStep.trim(), ms.length).then(() => setNewStep(''))} />
          </View>
          <IconButton icon={Plus} label="Ajouter l’étape" onPress={() => newStep.trim() && void addMilestone(goal.id, newStep.trim(), ms.length).then(() => setNewStep(''))} />
        </Row>
      </Card>

      <SectionTitle right={<Button small variant="ghost" icon={Plus} label="Tâche" onPress={() => router.push(`/task/new?goalId=${goal.id}`)} />}>Tâches associées</SectionTitle>
      <Card>
        {tasks.length ? tasks.map((t) => <TaskRow key={t.id} task={t} category={catById.get(t.categoryId ?? '')} day={day} onComplete={setCompleting} />) : <T size="sm" muted>Aucune tâche liée.</T>}
      </Card>

      {goal.status === 'active' ? <Button label="Marquer l’objectif comme atteint" onPress={() => void setGoalStatus(goal, 'done')} /> : null}
      {goal.status === 'active' ? <Button variant="secondary" label="Mettre en pause" onPress={() => void setGoalStatus(goal, 'paused')} /> : null}
      {goal.status !== 'active' ? <Button variant="secondary" label="Réactiver" onPress={() => void setGoalStatus(goal, 'active')} /> : null}
      <Button
        variant="danger"
        icon={Trash2}
        label="Supprimer"
        onPress={() =>
          Alert.alert('Supprimer l’objectif ?', goal.title, [
            { text: 'Annuler', style: 'cancel' },
            { text: 'Supprimer', style: 'destructive', onPress: () => void deleteGoal(goal.id).then(() => router.back()) },
          ])
        }
      />
      <CompleteTaskSheet task={completing} onClose={() => setCompleting(null)} />
    </Screen>
  );
}

function GoalForm({ goalId, onDone }: { goalId?: string; onDone: (id: string) => void }) {
  const data = useAllData();
  if (!data) return <Screen>{null}</Screen>;
  return <GoalFormInner key={goalId ?? 'new'} goal={data.goals.find((x) => x.id === goalId) ?? null} onDone={onDone} />;
}

function GoalFormInner({ goal: g, onDone }: { goal: Goal | null; onDone: (id: string) => void }) {
  const [title, setTitle] = useState(g?.title ?? '');
  const [description, setDescription] = useState(g?.description ?? '');
  const [horizon, setHorizon] = useState<GoalHorizon>(g?.horizon ?? 'medium');
  const [scope, setScope] = useState(g?.scope ?? 'skill');
  const [deadline, setDeadline] = useState(g?.deadline ?? '');
  const [priority, setPriority] = useState<Priority>(g?.priority ?? 2);
  const [manual, setManual] = useState(g?.manualProgress != null ? String(Math.round(g.manualProgress * 100)) : '');
  const [touched, setTouched] = useState(false);
  const manualN = Number(manual);
  const errors = {
    title: touched && !title.trim() ? 'Le titre est obligatoire' : null,
    deadline: deadline && !DATE.test(deadline) ? 'Format AAAA-MM-JJ' : null,
    manual: manual && !(manualN >= 0 && manualN <= 100) ? 'Entre 0 et 100' : null,
  };
  const save = async () => {
    setTouched(true);
    if (!title.trim() || errors.deadline || errors.manual) return;
    const id = await saveGoal({ id: g?.id, title: title.trim(), description, horizon, scope, deadline: deadline || null, priority, manualProgress: manual ? manualN / 100 : null });
    onDone(id);
  };
  return (
    <Screen>
      <Stack.Screen options={{ title: g ? 'Modifier l’objectif' : 'Nouvel objectif', headerRight: undefined }} />
      <Field label="Titre" value={title} onChangeText={setTitle} error={errors.title} placeholder="ex. Obtenir la certification OSCP" />
      <Field label="Description" value={description} onChangeText={setDescription} multiline />
      <SectionTitle>Horizon</SectionTitle>
      <Row gap={space.sm}>
        {(['short', 'medium', 'long'] as GoalHorizon[]).map((h) => (
          <Chip key={h} label={{ short: 'Court', medium: 'Moyen', long: 'Long' }[h]} selected={horizon === h} onPress={() => { setHorizon(h); setScope(SCOPES[h][0].key); }} />
        ))}
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {SCOPES[horizon].map((s) => (
          <Chip key={s.key} label={s.label} selected={scope === s.key} onPress={() => setScope(s.key)} />
        ))}
      </View>
      <SectionTitle>Priorité</SectionTitle>
      <Row gap={space.sm}>
        {([1, 2, 3, 4] as Priority[]).map((p) => (
          <Chip key={p} label={`P${p}`} selected={priority === p} onPress={() => setPriority(p)} />
        ))}
      </Row>
      <Field label="Date limite (AAAA-MM-JJ, facultatif)" value={deadline} onChangeText={setDeadline} error={errors.deadline} autoCapitalize="none" />
      <Field
        label="Progression estimée en % (seulement s’il n’y a ni étapes ni tâches)"
        value={manual}
        onChangeText={setManual}
        keyboardType="number-pad"
        error={errors.manual}
      />
      <Button label={g ? 'Enregistrer' : 'Créer l’objectif'} onPress={() => void save()} />
    </Screen>
  );
}
