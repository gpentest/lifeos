import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { loadSkills, useAllData } from '@/data/store';
import { useLive } from '@/db/live';
import { addDays, dayKeyOf, formatDuration, parseDayKey } from '@/domain/dates';
import { goalProgress, isOverdue, projectProgress } from '@/domain/goals';
import { streak, successRate } from '@/domain/habits';
import type { GoalHorizon } from '@/domain/types';
import { Button, Card, EmptyState, Header, IconButton, ProgressBar, Row, Screen, Segmented, SectionTitle, T, pct } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

type Tab = 'goals' | 'projects' | 'skills' | 'habits';
const HORIZONS: { key: GoalHorizon; label: string; hint: string }[] = [
  { key: 'short', label: 'Court terme', hint: 'jour · semaine · mois' },
  { key: 'medium', label: 'Moyen terme', hint: 'compétences · projets · certifications' },
  { key: 'long', label: 'Long terme', hint: 'carrière · entreprise · finances · études' },
];

export default function Goals() {
  const [tab, setTab] = useState<Tab>('goals');
  const newRoute = { goals: '/goal/new', projects: '/project/new', skills: '/skill/new', habits: '/habit/new' }[tab];
  return (
    <Screen>
      <Header title="Objectifs" right={<IconButton icon={Plus} label="Créer" onPress={() => router.push(newRoute as never)} />} />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'goals', label: 'Objectifs' },
          { value: 'projects', label: 'Projets' },
          { value: 'skills', label: 'Compétences' },
          { value: 'habits', label: 'Habitudes' },
        ]}
      />
      {tab === 'goals' ? <GoalsList /> : tab === 'projects' ? <ProjectsList /> : tab === 'skills' ? <SkillsList /> : <HabitsList />}
    </Screen>
  );
}

function GoalsList() {
  const { c } = useTheme();
  const data = useAllData();
  if (!data) return null;
  const today = dayKeyOf(new Date());
  const visible = data.goals.filter((g) => g.status !== 'dropped');
  if (!visible.length)
    return <EmptyState title="Aucun objectif" text="Un objectif clair, une échéance et des étapes : c’est la base de la progression." action={<Button small label="Créer un objectif" onPress={() => router.push('/goal/new')} />} />;
  return (
    <>
      {HORIZONS.map((h) => {
        const goals = visible.filter((g) => g.horizon === h.key).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.priority - b.priority);
        if (!goals.length) return null;
        return (
          <View key={h.key} style={{ gap: space.md }}>
            <SectionTitle>{`${h.label} · ${h.hint}`}</SectionTitle>
            {goals.map((g) => {
              const p = goalProgress(g, data.milestones, data.tasks);
              const overdue = isOverdue(g.deadline, today, g.status);
              return (
                <Card key={g.id} onPress={() => router.push(`/goal/${g.id}`)}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T weight="600" style={{ flex: 1 }} numberOfLines={2}>
                      {g.title}
                      {g.status === 'done' ? ' · atteint' : ''}
                    </T>
                    <T weight="600" tabular>
                      {pct(p.value)}
                    </T>
                  </Row>
                  <ProgressBar value={p.value} color={g.status === 'done' ? c.success : undefined} />
                  <T size="xs" muted color={overdue ? c.danger : undefined}>
                    {[
                      `P${g.priority}`,
                      g.deadline ? `${overdue ? 'en retard · ' : ''}échéance ${parseDayKey(g.deadline).toLocaleDateString('fr-FR')}` : 'sans échéance',
                      p.milestonesTotal ? `${p.milestonesDone}/${p.milestonesTotal} étapes` : null,
                      p.tasksTotal ? `${p.tasksDone}/${p.tasksTotal} tâches` : null,
                      p.source === 'manual' ? 'estimation manuelle' : null,
                      g.status === 'paused' ? 'en pause' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </T>
                </Card>
              );
            })}
          </View>
        );
      })}
    </>
  );
}

function ProjectsList() {
  const { c } = useTheme();
  const data = useAllData();
  if (!data) return null;
  const projects = data.projects.filter((p) => p.status !== 'dropped').sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.priority - b.priority);
  if (!projects.length) return <EmptyState title="Aucun projet" action={<Button small label="Créer un projet" onPress={() => router.push('/project/new')} />} />;
  const today = dayKeyOf(new Date());
  return (
    <>
      {projects.map((p) => {
        const prog = projectProgress(p.id, data.tasks);
        const overdue = isOverdue(p.deadline, today, p.status);
        return (
          <Card key={p.id} onPress={() => router.push(`/project/${p.id}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T weight="600" style={{ flex: 1 }}>
                {p.name}
                {p.status === 'done' ? ' · terminé' : ''}
              </T>
              <T weight="600">{pct(prog.value)}</T>
            </Row>
            <ProgressBar value={prog.value} color={p.status === 'done' ? c.success : undefined} />
            <T size="xs" muted color={overdue ? c.danger : undefined}>
              {prog.total ? `${prog.done}/${prog.total} tâches` : 'aucune tâche'}
              {p.deadline ? ` · ${overdue ? 'en retard · ' : ''}échéance ${parseDayKey(p.deadline).toLocaleDateString('fr-FR')}` : ''}
            </T>
          </Card>
        );
      })}
    </>
  );
}

function SkillsList() {
  const data = useAllData();
  const skills = useLive(['skills'], loadSkills);
  if (!data || !skills) return null;
  if (!skills.length)
    return <EmptyState title="Learning Tracker vide" text="Ajoute les compétences que tu développes : Linux, réseaux, pentest, cloud…" action={<Button small label="Ajouter une compétence" onPress={() => router.push('/skill/new')} />} />;
  return (
    <>
      {skills.map((s) => {
        const logs = data.skillLogs.filter((l) => l.skillId === s.id);
        const taskMin = data.tasks.filter((t) => t.skillId === s.id && t.status === 'done').reduce((a, t) => a + t.actualMin, 0);
        const total = logs.reduce((a, l) => a + l.minutes, 0) + taskMin;
        const last = logs.map((l) => l.date).sort().pop();
        return (
          <Card key={s.id} onPress={() => router.push(`/skill/${s.id}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T weight="600">{s.name}</T>
              <T size="sm" muted>
                niveau {s.currentLevel} sur {s.targetLevel}
              </T>
            </Row>
            <ProgressBar value={s.targetLevel > 0 ? s.currentLevel / s.targetLevel : null} />
            <T size="xs" muted>
              {formatDuration(total)} pratiquées · {logs.length} exercice{logs.length > 1 ? 's' : ''}
              {last ? ` · dernière pratique ${parseDayKey(last).toLocaleDateString('fr-FR')}` : ''}
            </T>
          </Card>
        );
      })}
    </>
  );
}

function HabitsList() {
  const { c } = useTheme();
  const data = useAllData();
  if (!data) return null;
  const today = dayKeyOf(new Date());
  if (!data.habits.length)
    return <EmptyState title="Aucune habitude" text="Commence petit : une ou deux habitudes tenues valent mieux que dix abandonnées." action={<Button small label="Créer une habitude" onPress={() => router.push('/habit/new')} />} />;
  return (
    <>
      {data.habits.map((h) => {
        const st = streak(h, data.habitLogs, today);
        const rate = successRate(h, data.habitLogs, addDays(today, -29), today, today);
        const doneDays = new Set(data.habitLogs.filter((l) => l.habitId === h.id && l.done).map((l) => l.date));
        return (
          <Card key={h.id} onPress={() => router.push(`/habit/${h.id}`)} style={!h.active ? { opacity: 0.55 } : undefined}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T weight="600" style={{ flex: 1 }}>
                {h.title}
              </T>
              <T size="sm" muted>
                {st.current > 0 ? `série ${st.current} ${st.unit === 'days' ? 'j' : 'sem.'}` : ''}
              </T>
            </Row>
            {/* Calendrier de progression : 5 dernières semaines */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
              {Array.from({ length: 35 }, (_, i) => addDays(today, i - 34)).map((d) => (
                <View
                  key={d}
                  accessibilityLabel={`${d} ${doneDays.has(d) ? 'fait' : 'non fait'}`}
                  style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: doneDays.has(d) ? c.success : c.surfaceMuted, borderWidth: d === today ? 1 : 0, borderColor: c.text }}
                />
              ))}
            </View>
            <T size="xs" muted>
              30 jours : {pct(rate)} · meilleure série {st.best} {st.unit === 'days' ? 'j' : 'sem.'}
              {h.frequency === 'weekly' ? ` · ${h.targetPerPeriod}×/semaine` : ''}
              {h.recoveryUntil && h.recoveryUntil >= today ? ' · reprise en douceur' : ''}
              {!h.active ? ' · en pause' : ''}
            </T>
          </Card>
        );
      })}
    </>
  );
}
