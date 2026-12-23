import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronUp, Moon, Sun, Timer } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { logHabit, startRecovery, useAllData } from '@/data/store';
import { getLocal } from '@/db/db';
import { useLive } from '@/db/live';
import { dayScore } from '@/domain/aggregate';
import { tasksOfDay } from '@/domain/discipline';
import { dayKeyOf, formatClock, formatDuration } from '@/domain/dates';
import { goalProgress } from '@/domain/goals';
import { effectiveTarget, habitsForDay, shouldOfferRecovery } from '@/domain/habits';
import { minutesByCategory } from '@/domain/stats';
import type { Habit, Task } from '@/domain/types';
import { currentFreeStatus, DayRibbon, nowSentence, PostponedCard, ScoreDetail, useNow } from '@/features/day';
import { CompleteTaskSheet, TaskRow } from '@/features/tasks';
import { AddButton, Button, Card, CheckCircle, Chip, Divider, EmptyState, Field, Header, List, ListRow, ProgressBar, ProgressRing, Row, Screen, SectionTitle, Sheet, Stat, T, TextLink, dash, pct } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const greeting = (h: number) => (h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir');

export default function Dashboard() {
  const { c } = useTheme();
  const data = useAllData();
  const { complete } = useLocalSearchParams<{ complete?: string }>(); // bouton « Terminé » d'une notification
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
    const time = [
      { label: 'Travail', min: catByName(/travail|administration/i) },
      { label: 'Études', min: catByName(/études|développement|cyber|lecture/i) },
      { label: 'Sport', min: catByName(/sport/i) },
      { label: 'Repos', min: catByName(/repos/i) },
    ];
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

  const current = nowSentence(data, now, !!activeFocus);
  const currentTaskId = currentFreeStatus(data, now, false).taskId;
  const rest = view.tasks.filter((t) => t.top3Date !== day);
  const measured = view.time.filter((x) => x.min > 0);

  return (
    <Screen>
      <Header
        subtitle={now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (x) => x.toUpperCase())}
        title={`${greeting(h)}${data.profile.displayName ? `, ${data.profile.displayName}` : ''}`}
        right={<AddButton label="Nouvelle tâche" onPress={() => router.push(`/task/new?day=${day}`)} />}
      />

      {/* Maintenant */}
      <Card style={{ gap: space.lg }}>
        <View>
          <T size="xl" weight="700" numberOfLines={2}>
            {current.title}
          </T>
          <T muted>{current.detail}</T>
        </View>
        <DayRibbon data={data} tasks={view.tasks} now={now} />
        {view.next ? (
          <Pressable accessibilityRole="button" onPress={() => router.push(`/task/${view.next!.id}`)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: catById.get(view.next.categoryId ?? '')?.color ?? c.accent }} />
            <View style={{ flex: 1 }}>
              <T size="sm" muted>
                Ensuite, dans {formatDuration((new Date(view.next.plannedStart!).getTime() - now.getTime()) / 60000)}
              </T>
              <T weight="600" numberOfLines={1}>
                {view.next.title}
              </T>
            </View>
            <T weight="600" tabular>
              {formatClock(new Date(view.next.plannedStart!))}
            </T>
          </Pressable>
        ) : null}
        <Button icon={Timer} label={activeFocus ? 'Reprendre la session' : 'Se concentrer'} onPress={() => router.push(currentTaskId && !activeFocus ? `/focus?taskId=${currentTaskId}` : '/focus')} />
      </Card>

      {/* Invitations selon l'heure */}
      {h < 12 && !view.review?.morningDoneAt ? (
        <List>
          <ListRow icon={Sun} tone={c.warning} title="Prépare ta journée" subtitle="Objectifs, planning et 3 priorités, en 2 minutes" onPress={() => router.push('/review?mode=morning')} />
        </List>
      ) : null}
      {h >= 19 && !view.review?.eveningDoneAt ? (
        <List>
          <ListRow icon={Moon} tone={c.assistant} title="Bilan du soir" subtitle="Fais le point et prépare demain" onPress={() => router.push('/review')} />
        </List>
      ) : null}
      <PostponedCard data={data} />

      {/* Discipline du jour */}
      <Card onPress={() => setShowDetail((v) => !v)}>
        <Row gap={space.lg}>
          <ProgressRing value={score.score == null ? null : score.score / 100} size={76} stroke={7}>
            <T size="lg" weight="700" tabular>
              {dash(score.score)}
            </T>
          </ProgressRing>
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="600">Discipline du jour</T>
            {score.score == null ? (
              <T size="sm" muted>
                Le score apparaît dès qu’une tâche ou une habitude est prévue.
              </T>
            ) : (
              <T size="sm" muted>
                {[
                  score.commitments.total ? `${score.commitments.done} tâche${score.commitments.done > 1 ? 's' : ''} sur ${score.commitments.total}` : null,
                  score.habits.total ? `${score.habits.done} habitude${score.habits.done > 1 ? 's' : ''} sur ${score.habits.total}` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </T>
            )}
          </View>
          {score.score != null ? showDetail ? <ChevronUp size={18} color={c.textMuted} /> : <ChevronDown size={18} color={c.textMuted} /> : null}
        </Row>
        {showDetail && score.score != null ? <ScoreDetail score={score} /> : null}
      </Card>

      {/* Tâches : priorités d'abord */}
      <SectionTitle right={<TextLink label="Planning" onPress={() => router.push('/(tabs)/planning')} />}>Tâches du jour</SectionTitle>
      <Card style={{ gap: space.xs }}>
        {view.top3.length ? (
          <>
            <T size="sm" weight="600" color={c.warning}>
              {view.top3.length > 1 ? 'Tes priorités' : 'Ta priorité'}
            </T>
            {view.top3.map((t) => (
              <TaskRow key={t.id} task={t} category={catById.get(t.categoryId ?? '')} day={day} onComplete={setCompleting} showTop3Toggle />
            ))}
            {view.top3.length > 3 ? (
              <T size="xs" color={c.warning}>
                Plus de 3 priorités : choisis l’essentiel pour rester réaliste.
              </T>
            ) : null}
            {rest.length ? <Divider /> : null}
          </>
        ) : null}
        {rest.map((t) => (
          <TaskRow key={t.id} task={t} category={catById.get(t.categoryId ?? '')} day={day} onComplete={setCompleting} showTop3Toggle />
        ))}
        {!view.tasks.length ? <EmptyState title="Rien de prévu aujourd’hui" text="Ajoute une tâche, ou dicte ta journée à l’assistant." action={<Button small variant="secondary" label="Ajouter une tâche" onPress={() => router.push(`/task/new?day=${day}`)} />} /> : null}
        {view.tasks.length && !view.top3.length ? (
          <T size="xs" muted>
            Touche l’étoile des tâches les plus importantes, 3 au maximum.
          </T>
        ) : null}
      </Card>

      {/* Habitudes */}
      <SectionTitle>Habitudes</SectionTitle>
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
          view.habits.map(({ habit, log, done }) => {
            const target = effectiveTarget(habit, day);
            const color = catById.get(habit.categoryId ?? '')?.color ?? c.success;
            const toggle = () => (habit.unit ? setQuantity(habit) : void logHabit(habit, day, done ? 0 : 1));
            return (
              <Row key={habit.id} style={{ minHeight: 44 }}>
                <CheckCircle checked={done} color={color} label={done ? `${habit.title}, fait` : `Valider ${habit.title}`} onToggle={toggle} />
                <Pressable accessibilityRole="button" accessibilityLabel={habit.title} onPress={toggle} style={{ flex: 1, gap: 6 }}>
                  <T weight="500">{habit.title}</T>
                  {habit.unit && target ? <ProgressBar value={(log?.value ?? 0) / target} color={color} height={4} /> : null}
                </Pressable>
                {habit.unit ? (
                  <T size="sm" muted tabular>
                    {log?.value ?? 0} / {target} {habit.unit}
                  </T>
                ) : null}
              </Row>
            );
          })
        ) : (
          <EmptyState title="Aucune habitude pour aujourd’hui" text="Commence par une seule, facile à tenir." action={<Button small variant="secondary" label="Créer une habitude" onPress={() => router.push('/habit/new')} />} />
        )}
      </Card>

      {/* Temps réel du jour : affiché seulement s'il a été mesuré */}
      {measured.length ? (
        <>
          <SectionTitle>Temps passé</SectionTitle>
          <Card>
            <Row>
              {measured.map((x) => (
                <Stat key={x.label} label={x.label} value={formatDuration(x.min)} />
              ))}
            </Row>
          </Card>
        </>
      ) : null}

      <SectionTitle right={<TextLink label="Tout voir" onPress={() => router.push('/goals')} />}>Objectifs</SectionTitle>
      {view.goals.length ? (
        <Card style={{ gap: space.lg }}>
          {view.goals.map((g) => {
            const p = goalProgress(g, data.milestones, data.tasks);
            return (
              <Pressable key={g.id} accessibilityRole="button" onPress={() => router.push(`/goal/${g.id}`)} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T weight="500" style={{ flex: 1 }} numberOfLines={1}>
                    {g.title}
                  </T>
                  <T size="sm" weight="600" tabular>
                    {pct(p.value)}
                  </T>
                </Row>
                <ProgressBar value={p.value} height={4} />
                <T size="xs" muted>
                  {g.deadline ? `Échéance ${new Date(g.deadline).toLocaleDateString('fr-FR')}` : 'Sans échéance'}
                </T>
              </Pressable>
            );
          })}
        </Card>
      ) : (
        <Card>
          <EmptyState title="Aucun objectif actif" text="Un objectif donne un sens à tes journées." action={<Button small variant="secondary" label="Créer un objectif" onPress={() => router.push('/goal/new')} />} />
        </Card>
      )}

      <CompleteTaskSheet
        task={completing ?? data.tasks.find((t) => t.id === complete) ?? null}
        onClose={() => {
          setCompleting(null);
          if (complete) router.setParams({ complete: undefined });
        }}
      />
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
