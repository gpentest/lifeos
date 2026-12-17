import { router } from 'expo-router';
import { Moon, Plus, Sun, Timer } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { logHabit, startRecovery, useAllData } from '@/data/store';
import { getLocal } from '@/db/db';
import { useLive } from '@/db/live';
import { dayScore } from '@/domain/aggregate';
import { tasksOfDay } from '@/domain/discipline';
import { dayKeyOf, formatClock, formatDuration } from '@/domain/dates';
import { effectiveTarget, habitsForDay, shouldOfferRecovery } from '@/domain/habits';
import { minutesByCategory } from '@/domain/stats';
import type { Habit, Task } from '@/domain/types';
import { CompleteTaskSheet, TaskRow } from '@/features/tasks';
import { Button, Card, Chip, EmptyState, Field, ProgressRing, Row, Screen, SectionTitle, Sheet, Stat, T, dash, pct } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const greeting = (h: number) => (h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir');

export default function Dashboard() {
  const { c } = useTheme();
  const data = useAllData();
  const activeFocus = useLive(['local_kv'], () => getLocal('activeFocus'));
  const now = useNow();
  const day = dayKeyOf(now);
  const [completing, setCompleting] = useState<Task | null>(null);
  const [quantity, setQuantity] = useState<Habit | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  const view = useMemo(() => {
    if (!data) return null;
    const score = dayScore(data, day);
    const tasks = tasksOfDay(data.tasks, day, (d) => dayKeyOf(d)).sort(
      (a, b) => (a.plannedStart ?? '9').localeCompare(b.plannedStart ?? '9') || a.priority - b.priority,
    );
    const top3 = tasks.filter((t) => t.top3Date === day);
    const byCat = minutesByCategory(data.tasks, data.focusSessions, day, day);
    const catByName = (re: RegExp) => data.categories.filter((cat) => re.test(cat.name)).reduce((s, cat) => s + (byCat.get(cat.id) ?? 0), 0);
    const time = {
      work: catByName(/travail|administration/i),
      study: catByName(/études|développement|cyber|lecture/i),
      sport: catByName(/sport/i),
      rest: catByName(/repos/i),
    };
    const habits = habitsForDay(data.habits, data.habitLogs, day);
    const recovery = data.habits.filter((h) => shouldOfferRecovery(h, data.habitLogs, day));
    const next = tasks.find((t) => t.status !== 'done' && t.plannedStart && new Date(t.plannedStart) > now);
    const review = data.reviews.find((r) => r.date === day);
    const goals = data.goals.filter((g) => g.status === 'active').sort((a, b) => a.priority - b.priority).slice(0, 3);
    return { score, tasks, top3, time, habits, recovery, next, review, goals };
  }, [data, day, now]);

  if (!data || !view) return <Screen>{null}</Screen>;
  const catById = new Map(data.categories.map((cat) => [cat.id, cat]));
  const h = now.getHours();
  const { score } = view;

  return (
    <Screen>
      <View>
        <T muted size="sm">
          {now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · {formatClock(now)}
        </T>
        <T size="xl" weight="700">
          {greeting(h)}
          {data.profile.displayName ? `, ${data.profile.displayName}` : ''}
        </T>
      </View>

      {activeFocus ? (
        <Card onPress={() => router.push('/focus')} style={{ borderColor: c.accent }}>
          <Row>
            <Timer color={c.accent} size={22} />
            <View style={{ flex: 1 }}>
              <T weight="600">Session focus en cours</T>
              <T size="sm" muted>
                Toucher pour la reprendre ou la terminer.
              </T>
            </View>
          </Row>
        </Card>
      ) : null}

      {/* Préparation du matin / Daily Review selon l'heure */}
      {h < 12 && !view.review?.morningDoneAt ? (
        <Card onPress={() => router.push('/review?mode=morning')} style={{ backgroundColor: c.accentSoft, borderColor: c.accentSoft }}>
          <Row>
            <Sun color={c.accent} size={22} />
            <View style={{ flex: 1 }}>
              <T weight="600">Prépare ta journée</T>
              <T size="sm" muted>
                Objectifs, planning et tes 3 priorités : 2 minutes.
              </T>
            </View>
          </Row>
        </Card>
      ) : null}
      {h >= 19 && !view.review?.eveningDoneAt ? (
        <Card onPress={() => router.push('/review')} style={{ backgroundColor: c.accentSoft, borderColor: c.accentSoft }}>
          <Row>
            <Moon color={c.accent} size={22} />
            <View style={{ flex: 1 }}>
              <T weight="600">Daily Review</T>
              <T size="sm" muted>
                Fais le bilan et prépare demain.
              </T>
            </View>
          </Row>
        </Card>
      ) : null}

      {/* Discipline du jour */}
      <Card onPress={() => setShowDetail((v) => !v)}>
        <Row gap={space.lg}>
          <ProgressRing value={score.score == null ? null : score.score / 100} size={112} stroke={11}>
            <T size="xl" weight="700" tabular>
              {dash(score.score, (n) => `${n}`)}
            </T>
            <T size="xs" muted>
              {score.score == null ? 'pas encore' : '%'}
            </T>
          </ProgressRing>
          <View style={{ flex: 1, gap: 4 }}>
            <T size="sm" weight="600" muted>
              DISCIPLINE DU JOUR
            </T>
            <T size="sm">
              {score.commitments.total ? `${score.commitments.done} tâche${score.commitments.done > 1 ? 's' : ''} sur ${score.commitments.total}` : 'Aucune tâche prévue'}
            </T>
            <T size="sm">{score.habits.total ? `${score.habits.done} habitude${score.habits.done > 1 ? 's' : ''} sur ${score.habits.total}` : 'Aucune habitude prévue'}</T>
            {score.score == null ? (
              <T size="xs" muted>
                Le score apparaît dès qu’une tâche ou une habitude est prévue aujourd’hui.
              </T>
            ) : (
              <T size="xs" muted>
                Toucher pour le détail
              </T>
            )}
          </View>
        </Row>
        {showDetail && score.score != null ? (
          <View style={{ gap: 4 }}>
            {(
              [
                ['Engagements (40)', score.commitments],
                ['Habitudes (30)', score.habits],
                ['Respect du plan (15)', score.adherence],
                ['Équilibre (15)', score.balance],
              ] as const
            ).map(([label, comp]) => (
              <Row key={label} style={{ justifyContent: 'space-between' }}>
                <T size="sm" muted>
                  {label}
                </T>
                <T size="sm" weight="600" tabular>
                  {comp.value == null ? 'non mesuré' : pct(comp.value)}
                </T>
              </Row>
            ))}
          </View>
        ) : null}
      </Card>

      {/* Priorités */}
      <SectionTitle>Ta priorité aujourd’hui</SectionTitle>
      <Card>
        {view.top3.length ? (
          view.top3.map((t) => <TaskRow key={t.id} task={t} category={catById.get(t.categoryId ?? '')} day={day} onComplete={setCompleting} />)
        ) : (
          <EmptyState
            title="Aucune priorité choisie"
            text={view.tasks.length ? 'Touche l’étoile d’une tâche ci-dessous pour en faire une priorité (3 maximum conseillées).' : 'Ajoute les tâches importantes de ta journée.'}
          />
        )}
        {view.top3.length > 3 ? (
          <T size="xs" color={c.warning}>
            Plus de 3 priorités : choisis l’essentiel pour rester réaliste.
          </T>
        ) : null}
      </Card>

      {/* Temps du jour */}
      <Card>
        <Row>
          <Stat label="Travail" value={formatDuration(view.time.work)} />
          <Stat label="Études" value={formatDuration(view.time.study)} />
          <Stat label="Sport" value={formatDuration(view.time.sport)} />
          <Stat label="Repos" value={formatDuration(view.time.rest)} />
        </Row>
        <T size="xs" muted>
          Temps réel saisi à la fin des tâches et des sessions focus.
        </T>
      </Card>

      {view.next ? (
        <Card onPress={() => router.push(`/task/${view.next!.id}`)}>
          <T size="xs" muted>
            PROCHAINE ACTIVITÉ · dans {formatDuration((new Date(view.next.plannedStart!).getTime() - now.getTime()) / 60000)}
          </T>
          <T weight="600">{view.next.title}</T>
        </Card>
      ) : null}

      {/* Habitudes */}
      <SectionTitle>Habitudes du jour</SectionTitle>
      {view.recovery.map((hb) => (
        <Card key={hb.id}>
          <T size="sm">
            Hier, « {hb.title} » n’a pas pu être fait. C’est normal, ça arrive. Reprendre en douceur avec {Math.ceil((hb.targetValue ?? 0) / 2)} {hb.unit} pendant 3 jours ?
          </T>
          <Button small variant="secondary" label="Reprendre en douceur" onPress={() => void startRecovery(hb, day)} />
        </Card>
      ))}
      <Card>
        {view.habits.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {view.habits.map(({ habit, log, done }) => {
              const target = effectiveTarget(habit, day);
              const label = habit.unit ? `${habit.title} · ${log?.value ?? 0}/${target} ${habit.unit}` : habit.title;
              return (
                <Chip
                  key={habit.id}
                  label={done ? `✓ ${label}` : label}
                  selected={done}
                  color={catById.get(habit.categoryId ?? '')?.color ?? c.success}
                  onPress={() => (habit.unit ? setQuantity(habit) : void logHabit(habit, day, done ? 0 : 1))}
                />
              );
            })}
          </View>
        ) : (
          <EmptyState title="Aucune habitude pour aujourd’hui" action={<Button small variant="secondary" label="Créer une habitude" onPress={() => router.push('/habit/new')} />} />
        )}
      </Card>

      {/* Tâches du jour */}
      <SectionTitle right={<Pressable onPress={() => router.push('/(tabs)/planning')}><T size="sm" color={c.accent}>Planning</T></Pressable>}>
        Tâches du jour
      </SectionTitle>
      <Card>
        {view.tasks.length ? (
          view.tasks.map((t) => <TaskRow key={t.id} task={t} category={catById.get(t.categoryId ?? '')} day={day} onComplete={setCompleting} showTop3Toggle />)
        ) : (
          <EmptyState title="Rien de prévu aujourd’hui" />
        )}
      </Card>

      {view.goals.length ? (
        <>
          <SectionTitle>Objectifs prioritaires</SectionTitle>
          <Card>
            {view.goals.map((g) => (
              <Pressable key={g.id} onPress={() => router.push(`/goal/${g.id}`)}>
                <T weight="500">{g.title}</T>
                <T size="xs" muted>
                  {g.deadline ? `Échéance ${new Date(g.deadline).toLocaleDateString('fr-FR')}` : 'Sans échéance'}
                </T>
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      <Row>
        <Button style={{ flex: 1 }} icon={Plus} label="Tâche" onPress={() => router.push(`/task/new?day=${day}`)} />
        <Button style={{ flex: 1 }} variant="secondary" icon={Timer} label="Focus" onPress={() => router.push('/focus')} />
      </Row>

      <CompleteTaskSheet task={completing} onClose={() => setCompleting(null)} />
      <HabitQuantitySheet habit={quantity} day={day} onClose={() => setQuantity(null)} current={data.habitLogs.find((l) => l.habitId === quantity?.id && l.date === day)?.value ?? 0} />
    </Screen>
  );
}

function HabitQuantitySheet({ habit, day, current, onClose }: { habit: Habit | null; day: string; current: number; onClose: () => void }) {
  const [value, setValue] = useState('');
  if (!habit) return null;
  const target = effectiveTarget(habit, day);
  const n = Number(value.replace(',', '.'));
  const save = async (v: number) => {
    await logHabit(habit, day, v);
    setValue('');
    onClose();
  };
  return (
    <Sheet visible onClose={onClose} title={habit.title}>
      <T muted>
        Aujourd’hui : {current} / {target} {habit.unit}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {target ? <Chip label={`Objectif atteint (${target})`} onPress={() => void save(target)} /> : null}
        {[5, 10, 15, 30].map((add) => (
          <Chip key={add} label={`+${add}`} onPress={() => void save(current + add)} />
        ))}
      </View>
      <Field label={`Valeur totale (${habit.unit})`} keyboardType="decimal-pad" value={value} onChangeText={setValue} placeholder={String(current)} />
      <Button label="Enregistrer" disabled={!(n >= 0) || value === ''} onPress={() => void save(n)} />
      {current > 0 ? <Button variant="ghost" label="Remettre à zéro" onPress={() => void save(0)} /> : null}
    </Sheet>
  );
}
