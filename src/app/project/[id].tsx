import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ExternalLink, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';

import { addResource, deleteProject, deleteResource, loadResources, saveProject, setProjectStatus, useAllData } from '@/data/store';
import { isFutureOccurrence } from '@/domain/recurrence';
import { useLive } from '@/db/live';
import { dayKeyOf, localDateKey } from '@/domain/dates';
import { projectProgress } from '@/domain/goals';
import type { AllData } from '@/domain/aggregate';
import type { Priority, Project, Task } from '@/domain/types';
import { CompleteTaskSheet, TaskRow } from '@/features/tasks';
import { Button, Card, Chip, Field, IconButton, ProgressBar, Row, Screen, SectionTitle, T, pct } from '@/ui/components';
import { space } from '@/ui/theme';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const data = useAllData();
  const project = data?.projects.find((p) => p.id === id);
  const resources = useLive(['project_resources'], () => (isNew ? Promise.resolve([]) : loadResources(id)), [id]);
  const [editing, setEditing] = useState(isNew);
  const [completing, setCompleting] = useState<Task | null>(null);
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [notes, setNotes] = useState<string | null>(null);

  if (!data) return <Screen>{null}</Screen>;
  if (!isNew && !project) return <Screen><T muted>Ce projet n’existe plus.</T></Screen>;
  if (editing || !project) return <ProjectForm projectId={project?.id} onDone={(pid) => (isNew ? router.replace(`/project/${pid}`) : setEditing(false))} />;

  const tasks = data.tasks.filter((t) => t.projectId === project.id && !isFutureOccurrence(t, localDateKey(new Date())));
  const prog = projectProgress(project.id, data.tasks);
  const catById = new Map(data.categories.map((c) => [c.id, c]));
  const day = dayKeyOf(new Date());
  const addRes = async () => {
    if (!resTitle.trim()) return;
    const url = resUrl.trim();
    await addResource(project.id, resTitle.trim(), url ? (/^https?:\/\//i.test(url) ? url : `https://${url}`) : null);
    setResTitle('');
    setResUrl('');
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: project.name, headerRight: () => <Button small variant="ghost" label="Modifier" onPress={() => setEditing(true)} /> }} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T weight="700" size="lg" style={{ flex: 1 }}>
            {project.name}
          </T>
          <T weight="700" size="lg">
            {pct(prog.value)}
          </T>
        </Row>
        <ProgressBar value={prog.value} height={8} />
        {project.description ? <T muted>{project.description}</T> : null}
        <T size="xs" muted>
          {`P${project.priority}`}
          {project.startDate ? ` · début ${new Date(project.startDate).toLocaleDateString('fr-FR')}` : ''}
          {project.deadline ? ` · échéance ${new Date(project.deadline).toLocaleDateString('fr-FR')}` : ''}
          {` · ${prog.done}/${prog.total} tâches`}
        </T>
      </Card>

      <SectionTitle right={<Button small variant="ghost" icon={Plus} label="Tâche" onPress={() => router.push(`/task/new?projectId=${project.id}`)} />}>Tâches</SectionTitle>
      <Card>{tasks.length ? tasks.map((t) => <TaskRow key={t.id} task={t} category={catById.get(t.categoryId ?? '')} day={day} onComplete={setCompleting} />) : <T size="sm" muted>Aucune tâche.</T>}</Card>

      <SectionTitle>Notes</SectionTitle>
      <Field label="Notes du projet" value={notes ?? project.notes} onChangeText={setNotes} multiline onBlur={() => notes !== null && void saveProject({ ...project, notes })} />

      <SectionTitle>Ressources</SectionTitle>
      <Card>
        {(resources ?? []).map((r) => (
          <Row key={r.id}>
            <T style={{ flex: 1 }} numberOfLines={1}>
              {r.title}
            </T>
            {r.url ? <IconButton icon={ExternalLink} label={`Ouvrir ${r.title}`} onPress={() => void Linking.openURL(r.url!)} /> : null}
            <IconButton icon={Trash2} label={`Supprimer ${r.title}`} onPress={() => void deleteResource(r.id)} />
          </Row>
        ))}
        <Field label="Titre de la ressource" value={resTitle} onChangeText={setResTitle} placeholder="ex. Documentation officielle" />
        <Field label="Lien (facultatif)" value={resUrl} onChangeText={setResUrl} autoCapitalize="none" keyboardType="url" />
        <Button small variant="secondary" icon={Plus} label="Ajouter" disabled={!resTitle.trim()} onPress={() => void addRes()} />
      </Card>

      {project.status === 'active' ? <Button label="Marquer le projet comme terminé" onPress={() => void setProjectStatus(project, 'done')} /> : <Button variant="secondary" label="Réactiver" onPress={() => void setProjectStatus(project, 'active')} />}
      {project.status === 'active' ? <Button variant="secondary" label="Mettre en pause" onPress={() => void setProjectStatus(project, 'paused')} /> : null}
      <Button
        variant="danger"
        icon={Trash2}
        label="Supprimer"
        onPress={() =>
          Alert.alert('Supprimer le projet ?', project.name, [
            { text: 'Annuler', style: 'cancel' },
            { text: 'Supprimer', style: 'destructive', onPress: () => void deleteProject(project.id).then(() => router.back()) },
          ])
        }
      />
      <CompleteTaskSheet task={completing} onClose={() => setCompleting(null)} />
    </Screen>
  );
}

function ProjectForm({ projectId, onDone }: { projectId?: string; onDone: (id: string) => void }) {
  const data = useAllData();
  if (!data) return <Screen>{null}</Screen>;
  return <ProjectFormInner key={projectId ?? 'new'} data={data} project={data.projects.find((x) => x.id === projectId) ?? null} onDone={onDone} />;
}

function ProjectFormInner({ data, project: p, onDone }: { data: AllData; project: Project | null; onDone: (id: string) => void }) {
  const [name, setName] = useState(p?.name ?? '');
  const [description, setDescription] = useState(p?.description ?? '');
  const [startDate, setStartDate] = useState(p ? p.startDate ?? '' : dayKeyOf(new Date()));
  const [deadline, setDeadline] = useState(p?.deadline ?? '');
  const [priority, setPriority] = useState<Priority>(p?.priority ?? 2);
  const [goalId, setGoalId] = useState<string | null>(p?.goalId ?? null);
  const [touched, setTouched] = useState(false);
  const errors = {
    name: touched && !name.trim() ? 'Le nom est obligatoire' : null,
    start: startDate && !DATE.test(startDate) ? 'Format AAAA-MM-JJ' : null,
    deadline: deadline && !DATE.test(deadline) ? 'Format AAAA-MM-JJ' : deadline && startDate && deadline < startDate ? 'Avant la date de début' : null,
  };
  const save = async () => {
    setTouched(true);
    if (!name.trim() || errors.start || errors.deadline) return;
    const id = await saveProject({ id: p?.id, name: name.trim(), description, startDate: startDate || null, deadline: deadline || null, priority, goalId, notes: p?.notes ?? '' });
    onDone(id);
  };
  return (
    <Screen>
      <Stack.Screen options={{ title: p ? 'Modifier le projet' : 'Nouveau projet', headerRight: undefined }} />
      <Field label="Nom" value={name} onChangeText={setName} error={errors.name} />
      <Field label="Description" value={description} onChangeText={setDescription} multiline />
      <Row>
        <View style={{ flex: 1 }}>
          <Field label="Début (AAAA-MM-JJ)" value={startDate} onChangeText={setStartDate} error={errors.start} autoCapitalize="none" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Date limite" value={deadline} onChangeText={setDeadline} error={errors.deadline} autoCapitalize="none" />
        </View>
      </Row>
      <SectionTitle>Priorité</SectionTitle>
      <Row gap={space.sm}>
        {([1, 2, 3, 4] as Priority[]).map((x) => (
          <Chip key={x} label={`P${x}`} selected={priority === x} onPress={() => setPriority(x)} />
        ))}
      </Row>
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
      <Button label={p ? 'Enregistrer' : 'Créer le projet'} onPress={() => void save()} />
    </Screen>
  );
}
