import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { SUGGESTED_SKILLS } from '@/db/seed';
import { deleteSkill, loadSkills, logSkill, saveSkill, useAllData } from '@/data/store';
import { softDelete } from '@/db/db';
import { useLive } from '@/db/live';
import { dayKeyOf, formatDuration, parseDayKey } from '@/domain/dates';
import type { AllData } from '@/domain/aggregate';
import type { Skill } from '@/domain/types';
import { Button, Card, Chip, Field, IconButton, ProgressBar, Row, Screen, SectionTitle, Stat, T } from '@/ui/components';
import { space } from '@/ui/theme';

export default function SkillScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useAllData();
  const skills = useLive(['skills'], loadSkills);
  if (!data || !skills) return <Screen>{null}</Screen>;
  const skill = skills.find((s) => s.id === id);
  if (id !== 'new' && !skill) return <Screen><T muted>Cette compétence n’existe plus.</T></Screen>;
  return <SkillForm key={id} data={data} skills={skills} skill={skill ?? null} />;
}

function SkillForm({ data, skills, skill }: { data: AllData; skills: Skill[]; skill: Skill | null }) {
  const isNew = !skill;
  const [name, setName] = useState(skill?.name ?? '');
  const [current, setCurrent] = useState(skill?.currentLevel ?? 0);
  const [target, setTarget] = useState(skill?.targetLevel ?? 5);
  const [nextSteps, setNextSteps] = useState(skill?.nextSteps ?? '');
  const [minutes, setMinutes] = useState('');
  const [exercise, setExercise] = useState('');

  const save = async () => {
    if (!name.trim()) return;
    const sid = await saveSkill({ id: skill?.id, name: name.trim(), currentLevel: current, targetLevel: Math.max(target, current), nextSteps });
    if (isNew) router.replace(`/skill/${sid}`);
  };

  const logs = skill ? data.skillLogs.filter((l) => l.skillId === skill.id).sort((a, b) => b.date.localeCompare(a.date)) : [];
  const linkedTasks = skill ? data.tasks.filter((t) => t.skillId === skill.id && t.status === 'done') : [];
  const totalMin = logs.reduce((a, l) => a + l.minutes, 0) + linkedTasks.reduce((a, t) => a + t.actualMin, 0);
  const minN = Number(minutes);

  return (
    <Screen>
      <Stack.Screen options={{ title: skill ? skill.name : 'Nouvelle compétence' }} />
      {isNew ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {SUGGESTED_SKILLS.filter((s) => !skills.some((k) => k.name === s)).map((s) => (
            <Chip key={s} label={s} selected={name === s} onPress={() => setName(s)} />
          ))}
        </View>
      ) : null}
      <Field label="Nom" value={name} onChangeText={setName} />
      <SectionTitle>Niveau actuel : {current} / 10</SectionTitle>
      <LevelPicker value={current} onChange={setCurrent} />
      <SectionTitle>Niveau souhaité : {target} / 10</SectionTitle>
      <LevelPicker value={target} onChange={setTarget} />
      <ProgressBar value={target > 0 ? Math.min(1, current / target) : null} />
      <Field label="Prochaines étapes" value={nextSteps} onChangeText={setNextSteps} multiline placeholder="ex. Faire la box « Lame » sur HTB, lire le chapitre sur le routage" />
      <Button label={isNew ? 'Ajouter la compétence' : 'Enregistrer'} disabled={!name.trim()} onPress={() => void save()} />

      {skill ? (
        <>
          <Card>
            <Row>
              <Stat label="Temps consacré" value={formatDuration(totalMin)} />
              <Stat label="Exercices" value={String(logs.length)} />
              <Stat label="Tâches liées" value={String(linkedTasks.length)} />
            </Row>
          </Card>
          <SectionTitle>Enregistrer une pratique</SectionTitle>
          <Card>
            <Field label="Exercice réalisé" value={exercise} onChangeText={setExercise} placeholder="ex. TryHackMe – Nmap" />
            <Field label="Durée (minutes)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
            <Button
              small
              icon={Plus}
              label="Ajouter"
              disabled={!(minN > 0 && minN <= 1440)}
              onPress={() => void logSkill(skill.id, Math.round(minN), exercise.trim(), dayKeyOf(new Date())).then(() => { setMinutes(''); setExercise(''); })}
            />
            <Button small variant="ghost" label="Planifier une tâche pour cette compétence" onPress={() => router.push(`/task/new?skillId=${skill.id}`)} />
          </Card>
          {logs.length ? (
            <>
              <SectionTitle>Historique</SectionTitle>
              <Card>
                {logs.map((l) => (
                  <Row key={l.id}>
                    <View style={{ flex: 1 }}>
                      <T>{l.exercise || 'Pratique'}</T>
                      <T size="xs" muted>
                        {parseDayKey(l.date).toLocaleDateString('fr-FR')} · {formatDuration(l.minutes)}
                      </T>
                    </View>
                    <IconButton icon={Trash2} label="Supprimer" onPress={() => void softDelete('skillLogs', l.id)} />
                  </Row>
                ))}
              </Card>
            </>
          ) : null}
          <Button
            variant="danger"
            icon={Trash2}
            label="Supprimer la compétence"
            onPress={() =>
              Alert.alert('Supprimer la compétence ?', skill.name, [
                { text: 'Annuler', style: 'cancel' },
                { text: 'Supprimer', style: 'destructive', onPress: () => void deleteSkill(skill.id).then(() => router.back()) },
              ])
            }
          />
        </>
      ) : null}
    </Screen>
  );
}

function LevelPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {Array.from({ length: 11 }, (_, i) => (
        <Chip key={i} label={String(i)} selected={value === i} onPress={() => onChange(i)} />
      ))}
    </View>
  );
}
