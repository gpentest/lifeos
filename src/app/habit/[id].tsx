import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { SUGGESTED_HABITS } from '@/db/seed';
import { deleteHabit, saveHabit, useAllData } from '@/data/store';
import type { AllData } from '@/domain/aggregate';
import type { Habit, HabitFrequency } from '@/domain/types';
import { AppSwitch, Button, Chip, Field, Row, Screen, SectionTitle, T } from '@/ui/components';
import { space } from '@/ui/theme';

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const HM = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export default function HabitEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useAllData();
  if (!data) return <Screen>{null}</Screen>;
  const existing = data.habits.find((h) => h.id === id);
  if (id !== 'new' && !existing) return <Screen><T muted>Cette habitude n’existe plus.</T></Screen>;
  return <HabitForm key={id} data={data} existing={existing ?? null} />;
}

function HabitForm({ data, existing }: { data: AllData; existing: Habit | null }) {
  const isNew = !existing;
  const [title, setTitle] = useState(existing?.title ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [frequency, setFrequency] = useState<HabitFrequency>(existing?.frequency ?? 'daily');
  const [days, setDays] = useState<number[]>(existing?.daysOfWeek ?? []);
  const [perWeek, setPerWeek] = useState(String(existing?.targetPerPeriod ?? 3));
  const [quantified, setQuantified] = useState(existing ? existing.unit != null : false);
  const [unit, setUnit] = useState(existing?.unit ?? 'min');
  const [target, setTarget] = useState(existing?.targetValue != null ? String(existing.targetValue) : '20');
  const [reminder, setReminder] = useState(existing?.reminderTime ?? '');
  const [active, setActive] = useState(existing?.active ?? true);
  const [touched, setTouched] = useState(false);

  const targetN = Number(target.replace(',', '.'));
  const perWeekN = Number(perWeek);
  const errors = {
    title: touched && !title.trim() ? 'Le titre est obligatoire' : null,
    target: quantified && !(targetN > 0) ? 'Nombre positif attendu' : null,
    perWeek: frequency === 'weekly' && !(perWeekN >= 1 && perWeekN <= 7) ? 'Entre 1 et 7' : null,
    reminder: reminder && !HM.test(reminder) ? 'Format HH:MM' : null,
  };
  const valid = title.trim() && !errors.target && !errors.perWeek && !errors.reminder;

  const save = async () => {
    setTouched(true);
    if (!valid) return;
    await saveHabit({
      id: existing?.id,
      title: title.trim(),
      categoryId,
      frequency,
      daysOfWeek: frequency === 'daily' && days.length && days.length < 7 ? [...days].sort() : null,
      targetPerPeriod: frequency === 'weekly' ? perWeekN : 1,
      unit: quantified ? unit.trim() || 'fois' : null,
      targetValue: quantified ? targetN : null,
      reminderTime: reminder || null,
      active,
    });
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'Nouvelle habitude' : 'Modifier l’habitude' }} />
      {isNew ? (
        <>
          <SectionTitle>Suggestions</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {SUGGESTED_HABITS.map((s) => (
              <Chip
                key={s.title}
                label={s.title}
                selected={title === s.title}
                onPress={() => {
                  setTitle(s.title);
                  setQuantified(s.unit != null);
                  if (s.unit) setUnit(s.unit);
                  if (s.targetValue) setTarget(String(s.targetValue));
                }}
              />
            ))}
          </View>
        </>
      ) : null}
      <Field label="Titre" value={title} onChangeText={setTitle} error={errors.title} onBlur={() => setTouched(true)} />

      <SectionTitle>Fréquence</SectionTitle>
      <Row gap={space.sm}>
        <Chip label="Quotidienne" selected={frequency === 'daily'} onPress={() => setFrequency('daily')} />
        <Chip label="Hebdomadaire" selected={frequency === 'weekly'} onPress={() => setFrequency('weekly')} />
      </Row>
      {frequency === 'daily' ? (
        <>
          <T size="sm" muted>
            Jours concernés (aucun = tous les jours)
          </T>
          <Row gap={space.sm}>
            {DAYS.map((d, i) => (
              <Chip key={i} label={d} selected={days.includes(i + 1)} onPress={() => setDays(days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1])} />
            ))}
          </Row>
        </>
      ) : (
        <Field label="Nombre de fois par semaine" value={perWeek} onChangeText={setPerWeek} keyboardType="number-pad" error={errors.perWeek} />
      )}

      <Row style={{ justifyContent: 'space-between' }}>
        <T>Objectif quantifiable</T>
        <AppSwitch label="Mesurer une quantité" value={quantified} onChange={setQuantified} />
      </Row>
      {quantified ? (
        <Row>
          <View style={{ flex: 1 }}>
            <Field label="Cible" value={target} onChangeText={setTarget} keyboardType="decimal-pad" error={errors.target} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Unité" value={unit} onChangeText={setUnit} placeholder="min, pages…" />
          </View>
        </Row>
      ) : null}

      <Field label="Rappel (HH:MM, vide = aucun)" value={reminder} onChangeText={setReminder} placeholder="ex. 20:30" keyboardType="numbers-and-punctuation" error={errors.reminder} />

      <SectionTitle>Catégorie</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {data.categories.map((cat) => (
          <Chip key={cat.id} label={cat.name} color={cat.color} selected={categoryId === cat.id} onPress={() => setCategoryId(categoryId === cat.id ? null : cat.id)} />
        ))}
      </View>

      {!isNew ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T>Active</T>
            <T size="xs" muted>
              Mettre en pause sans perdre l’historique
            </T>
          </View>
          <AppSwitch label="Habitude active" value={active} onChange={setActive} />
        </Row>
      ) : null}

      <Button label={isNew ? 'Créer l’habitude' : 'Enregistrer'} onPress={() => void save()} disabled={!valid && touched} />
      {existing ? (
        <Button
          variant="danger"
          icon={Trash2}
          label="Supprimer"
          onPress={() =>
            Alert.alert('Supprimer l’habitude ?', 'L’historique associé ne sera plus affiché.', [
              { text: 'Annuler', style: 'cancel' },
              { text: 'Supprimer', style: 'destructive', onPress: () => void deleteHabit(existing.id).then(() => router.back()) },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
