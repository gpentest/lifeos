import { router } from 'expo-router';
import { Play, Star } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { setTaskStatus, setTop3 } from '@/data/store';
import { formatClock, formatDuration, minutesBetween } from '@/domain/dates';
import type { Block } from '@/domain/schedule';
import type { Category, ISODate, Task } from '@/domain/types';
import { Button, CheckCircle, Chip, Field, IconButton, Row, Sheet, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export const PRIORITY_LABEL: Record<number, string> = { 1: 'P1 · Critique', 2: 'P2 · Haute', 3: 'P3 · Normale', 4: 'P4 · Basse' };

export function plannedDuration(t: Task): number | null {
  if (t.plannedStart && t.plannedEnd) return Math.round(minutesBetween(t.plannedStart, t.plannedEnd));
  return t.estimatedMin;
}

export function taskToBlock(t: Task, productive = true): Block | null {
  if (!t.plannedStart || !t.plannedEnd) return null;
  return {
    id: t.id,
    start: new Date(t.plannedStart).getTime(),
    end: new Date(t.plannedEnd).getTime(),
    isFixed: t.isFixed,
    priority: t.priority,
    isTop3: !!t.top3Date,
    productive,
  };
}

export function TaskRow({
  task,
  category,
  day,
  onComplete,
  showTop3Toggle,
}: {
  task: Task;
  category?: Category;
  day: ISODate;
  onComplete: (t: Task) => void;
  showTop3Toggle?: boolean;
}) {
  const { c } = useTheme();
  const done = task.status === 'done';
  const dur = plannedDuration(task);
  const isTop3 = task.top3Date === day;
  return (
    <Row gap={space.md} style={{ paddingVertical: 6 }}>
      <CheckCircle
        checked={done}
        color={category?.color}
        label={done ? `Rouvrir ${task.title}` : `Terminer ${task.title}`}
        onToggle={() => (done ? void setTaskStatus(task, 'todo') : onComplete(task))}
      />
      <Pressable style={{ flex: 1 }} onPress={() => router.push(`/task/${task.id}`)} accessibilityRole="button" accessibilityLabel={`Modifier ${task.title}`}>
        <T weight="500" numberOfLines={2} style={{ textDecorationLine: done ? 'line-through' : 'none', opacity: done ? 0.55 : 1 }}>
          {task.title}
        </T>
        <T size="xs" muted>
          {[
            task.plannedStart ? formatClock(new Date(task.plannedStart)) : null,
            dur ? formatDuration(dur) : null,
            category?.name,
            `P${task.priority}`,
            done && task.actualMin ? `réel ${formatDuration(task.actualMin)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </T>
      </Pressable>
      {showTop3Toggle ? (
        <IconButton
          icon={Star}
          label={isTop3 ? 'Retirer des priorités du jour' : 'Ajouter aux priorités du jour'}
          color={isTop3 ? c.warning : c.textMuted}
          onPress={() => void setTop3(task, isTop3 ? null : day)}
        />
      ) : null}
      {!done ? <IconButton icon={Play} label={`Démarrer le focus sur ${task.title}`} color={c.accent} onPress={() => router.push(`/focus?taskId=${task.id}`)} /> : null}
    </Row>
  );
}

/** Demande le temps réellement passé avant de marquer une tâche terminée (aucune durée inventée). */
export function CompleteTaskSheet({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const [custom, setCustom] = useState('');
  if (!task) return null;
  const planned = plannedDuration(task);
  const fromFocus = task.actualMin > 0 ? task.actualMin : null;
  const finish = async (min: number) => {
    await setTaskStatus(task, 'done', min);
    setCustom('');
    onClose();
  };
  const customMin = Number(custom.replace(',', '.'));
  return (
    <Sheet visible={!!task} onClose={onClose} title="Temps réellement passé">
      <T muted>{task.title}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {fromFocus ? <Chip label={`${formatDuration(fromFocus)} (focus)`} onPress={() => void finish(fromFocus)} /> : null}
        {planned && planned !== fromFocus ? <Chip label={`${formatDuration(planned)} (prévu)`} onPress={() => void finish(planned)} /> : null}
        {[15, 30, 45, 60, 90, 120].filter((m) => m !== planned && m !== fromFocus).map((m) => (
          <Chip key={m} label={formatDuration(m)} onPress={() => void finish(m)} />
        ))}
      </View>
      <Field label="Autre durée (minutes)" keyboardType="number-pad" value={custom} onChangeText={setCustom} placeholder="ex. 50" />
      <Button label="Valider" disabled={!(customMin > 0 && customMin <= 1440)} onPress={() => void finish(Math.round(customMin))} />
      <Button variant="ghost" label="Terminée, sans compter de temps" onPress={() => void finish(0)} />
    </Sheet>
  );
}
