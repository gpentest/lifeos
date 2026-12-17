import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Star } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { saveReview, saveTask, setTop3, useAllData } from '@/data/store';
import { dayScore, type AllData } from '@/domain/aggregate';
import { tasksOfDay } from '@/domain/discipline';
import { addDays, dayKeyOf, formatDuration } from '@/domain/dates';
import { habitsForDay } from '@/domain/habits';
import { minutesByCategory } from '@/domain/stats';
import type { Task } from '@/domain/types';
import { Button, Card, Chip, Field, IconButton, Row, Screen, SectionTitle, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export default function Review() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  return mode === 'morning' ? <Morning /> : <Evening />;
}

function Evening() {
  const data = useAllData();
  if (!data) return <Screen>{null}</Screen>;
  return <EveningForm data={data} />;
}

function EveningForm({ data }: { data: AllData }) {
  const { c } = useTheme();
  const day = dayKeyOf(new Date());
  const tomorrow = addDays(day, 1);
  const review = data.reviews.find((r) => r.date === day);
  const [accomplished, setAccomplished] = useState(review?.accomplished ?? '');
  const [notDoneWhy, setNotDoneWhy] = useState(review?.notDoneWhy ?? '');
  const [improve, setImprove] = useState(review?.improveTomorrow ?? '');
  const [energy, setEnergy] = useState<number | null>(review?.energy ?? null);

  const recap = useMemo(() => {
    const tasks = tasksOfDay(data.tasks, day, (d) => dayKeyOf(d));
    const done = tasks.filter((t) => t.status === 'done');
    const notDone = tasks.filter((t) => t.status === 'todo' || t.status === 'in_progress');
    const byCat = minutesByCategory(data.tasks, data.focusSessions, day, day);
    const catById = new Map(data.categories.map((x) => [x.id, x]));
    const time = [...byCat.entries()].map(([id, m]) => ({ name: id ? catById.get(id)?.name ?? '—' : 'Focus libre', m })).sort((a, b) => b.m - a.m);
    const plannedMin = tasks.filter((t) => t.plannedStart && t.plannedEnd).reduce((s, t) => s + (new Date(t.plannedEnd!).getTime() - new Date(t.plannedStart!).getTime()) / 60000, 0);
    const actualMin = [...byCat.values()].reduce((a, b) => a + b, 0);
    const habits = habitsForDay(data.habits, data.habitLogs, day);
    const tomorrowTasks = tasksOfDay(data.tasks, tomorrow, (d) => dayKeyOf(d)).filter((t) => t.status !== 'done');
    return { tasks, done, notDone, time, plannedMin, actualMin, habits, score: dayScore(data, day), tomorrowTasks };
  }, [data, day, tomorrow]);

  // Pré-remplissage factuel de la première réponse (modifiable)
  const suggestion = recap.done.map((t) => `• ${t.title}`).join('\n');

  const postpone = async (t: Task) => {
    await saveTask({ ...t, plannedStart: null, plannedEnd: null, dueDate: tomorrow, top3Date: null });
  };

  const save = async () => {
    await saveReview(day, { accomplished, notDoneWhy, improveTomorrow: improve, energy, eveningDoneAt: new Date().toISOString() });
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Daily Review' }} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T weight="600">Discipline du jour</T>
          <T weight="700" size="lg">
            {recap.score.score == null ? '—' : `${recap.score.score} %`}
          </T>
        </Row>
        <T size="sm" muted>
          {recap.done.length} tâche{recap.done.length > 1 ? 's' : ''} terminée{recap.done.length > 1 ? 's' : ''} sur {recap.tasks.filter((t) => t.status !== 'skipped').length} · habitudes {recap.habits.filter((h) => h.done).length}/{recap.habits.length}
        </T>
        <T size="sm" muted>
          Temps planifié {formatDuration(recap.plannedMin)} · temps réellement saisi {formatDuration(recap.actualMin)}
        </T>
        {recap.time.map((x) => (
          <Row key={x.name} style={{ justifyContent: 'space-between' }}>
            <T size="sm">{x.name}</T>
            <T size="sm" muted tabular>
              {formatDuration(x.m)}
            </T>
          </Row>
        ))}
      </Card>

      <SectionTitle>1. Qu’est-ce que j’ai accompli aujourd’hui ?</SectionTitle>
      <Field label="Accomplissements" value={accomplished} onChangeText={setAccomplished} multiline placeholder={suggestion || 'Même un petit pas compte.'} />
      {!accomplished && suggestion ? <Button small variant="secondary" label="Reprendre la liste des tâches terminées" onPress={() => setAccomplished(suggestion)} /> : null}

      <SectionTitle>2. Qu’est-ce que je n’ai pas réussi à faire, et pourquoi ?</SectionTitle>
      {recap.notDone.length ? (
        <Card>
          {recap.notDone.map((t) => (
            <Row key={t.id} style={{ justifyContent: 'space-between' }}>
              <T style={{ flex: 1 }} numberOfLines={1}>
                {t.title}
              </T>
              {t.dueDate === tomorrow ? (
                <T size="xs" muted>
                  reporté à demain
                </T>
              ) : (
                <Button small variant="secondary" label="Demain" onPress={() => void postpone(t)} />
              )}
            </Row>
          ))}
        </Card>
      ) : (
        <T size="sm" muted>
          Toutes les tâches prévues ont été traitées.
        </T>
      )}
      <Field label="Ce qui a bloqué" value={notDoneWhy} onChangeText={setNotDoneWhy} multiline placeholder="Imprévu, fatigue, estimation trop optimiste… sans te juger." />

      <SectionTitle>3. Que dois-je améliorer demain ?</SectionTitle>
      <Field label="Une amélioration concrète" value={improve} onChangeText={setImprove} multiline placeholder="ex. Commencer la tâche la plus difficile avant 10 h" />

      <SectionTitle>Énergie</SectionTitle>
      <Row gap={space.sm}>
        {[1, 2, 3, 4, 5].map((e) => (
          <Chip key={e} label={['Épuisé', 'Fatigué', 'Correct', 'Bien', 'Excellent'][e - 1]} selected={energy === e} onPress={() => setEnergy(energy === e ? null : e)} />
        ))}
      </Row>

      <SectionTitle>Préparer demain : choisis tes priorités</SectionTitle>
      <Card>
        {recap.tomorrowTasks.length ? (
          recap.tomorrowTasks.map((t) => (
            <Row key={t.id} style={{ justifyContent: 'space-between' }}>
              <T style={{ flex: 1 }} numberOfLines={1}>
                {t.title}
              </T>
              <IconButton
                icon={Star}
                label={t.top3Date === tomorrow ? 'Retirer des priorités' : 'Priorité de demain'}
                color={t.top3Date === tomorrow ? c.warning : c.textMuted}
                onPress={() => void setTop3(t, t.top3Date === tomorrow ? null : tomorrow)}
              />
            </Row>
          ))
        ) : (
          <T size="sm" muted>
            Rien de prévu demain pour l’instant.
          </T>
        )}
        <Button small variant="secondary" label="Ajouter une tâche pour demain" onPress={() => router.push(`/task/new?day=${tomorrow}`)} />
      </Card>

      <Button label={review?.eveningDoneAt ? 'Mettre à jour le bilan' : 'Terminer la Daily Review'} onPress={() => void save()} />
    </Screen>
  );
}

function Morning() {
  const { c } = useTheme();
  const data = useAllData();
  const day = dayKeyOf(new Date());
  if (!data) return <Screen>{null}</Screen>;
  const tasks = tasksOfDay(data.tasks, day, (d) => dayKeyOf(d)).filter((t) => t.status !== 'skipped');
  const top3 = tasks.filter((t) => t.top3Date === day);
  const goals = data.goals.filter((g) => g.status === 'active').sort((a, b) => a.priority - b.priority).slice(0, 5);
  const yesterday = data.reviews.find((r) => r.date === addDays(day, -1));
  const first = [...top3, ...tasks].find((t) => t.status !== 'done');
  const habits = habitsForDay(data.habits, data.habitLogs, day);

  const finish = async (startFirst: boolean) => {
    await saveReview(day, { morningDoneAt: new Date().toISOString() });
    if (startFirst && first) router.replace(`/focus?taskId=${first.id}`);
    else router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Préparer ma journée' }} />
      {yesterday?.improveTomorrow ? (
        <Card style={{ backgroundColor: c.accentSoft, borderColor: c.accentSoft }}>
          <T size="xs" muted>
            TA RÉSOLUTION D’HIER
          </T>
          <T weight="500">{yesterday.improveTomorrow}</T>
        </Card>
      ) : null}

      <SectionTitle>Tes objectifs</SectionTitle>
      <Card>
        {goals.length ? (
          goals.map((g) => (
            <T key={g.id}>
              • {g.title}
              {g.deadline ? <T size="xs" muted>{`  (échéance ${new Date(g.deadline).toLocaleDateString('fr-FR')})`}</T> : null}
            </T>
          ))
        ) : (
          <T size="sm" muted>
            Aucun objectif actif. Tu peux en créer depuis l’onglet Objectifs.
          </T>
        )}
      </Card>

      <SectionTitle>Planning du jour</SectionTitle>
      <Card>
        <T size="sm" muted>
          {tasks.length} tâche{tasks.length > 1 ? 's' : ''} prévue{tasks.length > 1 ? 's' : ''} · {habits.length} habitude{habits.length > 1 ? 's' : ''}
        </T>
        {tasks.map((t) => (
          <Row key={t.id} style={{ justifyContent: 'space-between' }}>
            <T style={{ flex: 1 }} numberOfLines={1}>
              {t.title}
            </T>
            <IconButton
              icon={Star}
              label={t.top3Date === day ? 'Retirer des priorités' : 'Priorité du jour'}
              color={t.top3Date === day ? c.warning : c.textMuted}
              onPress={() => void setTop3(t, t.top3Date === day ? null : day)}
            />
          </Row>
        ))}
        <Button small variant="secondary" label="Ouvrir le planning" onPress={() => router.push('/(tabs)/planning')} />
      </Card>

      <View style={{ gap: space.sm }}>
        <T size="sm" muted>
          {top3.length === 0 ? 'Choisis jusqu’à 3 priorités avec l’étoile.' : `${top3.length} priorité${top3.length > 1 ? 's' : ''} choisie${top3.length > 1 ? 's' : ''}.`}
          {top3.length > 3 ? ' Plus de 3, c’est souvent trop : garde l’essentiel.' : ''}
        </T>
        {first ? <Button label={`Démarrer : ${first.title}`} onPress={() => void finish(true)} /> : null}
        <Button variant="secondary" label="Journée préparée" onPress={() => void finish(false)} />
      </View>
    </Screen>
  );
}
