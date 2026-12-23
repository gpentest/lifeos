import { router } from 'expo-router';
import { Coffee, RotateCcw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { dayWindow, type AllData } from '@/domain/aggregate';
import { postponedTooOften } from '@/domain/assistant';
import { dayKeyOf, formatClock, formatDuration } from '@/domain/dates';
import type { DisciplineScore } from '@/domain/discipline';
import { busySlots, freeStatus, type FreeStatus } from '@/domain/freeTime';
import type { Task } from '@/domain/types';
import { Card, Row, T, pct } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function currentFreeStatus(data: AllData, now: Date, focusActive: boolean): FreeStatus {
  const w = dayWindow(data.profile, dayKeyOf(now));
  return freeStatus({ now: now.getTime(), dayStart: w.start.getTime(), dayEnd: w.end.getTime(), busy: busySlots(data.tasks, data.categories), focusActive });
}

/** Ce que tu fais maintenant, en une phrase. */
export function nowSentence(data: AllData, now: Date, focusActive: boolean): { title: string; detail: string } {
  const s = currentFreeStatus(data, now, focusActive);
  const until = s.until ? formatClock(new Date(s.until)) : null;
  const left = s.until ? formatDuration((s.until - now.getTime()) / 60_000) : null;
  const total = `${formatDuration(s.totalMin)} de temps libre restant aujourd’hui`;
  switch (s.state) {
    case 'free':
      return { title: `Libre jusqu’à ${until}`, detail: total };
    case 'busy':
      return { title: data.tasks.find((t) => t.id === s.taskId)?.title ?? 'Activité en cours', detail: `Jusqu’à ${until}, encore ${left}` };
    case 'focus':
      return { title: 'Session de concentration', detail: 'En cours en ce moment' };
    default:
      return left ? { title: 'Pas encore commencée', detail: `Ta journée commence dans ${left}` } : { title: 'Journée terminée', detail: 'Repose-toi' };
  }
}

export function FreeTimeCard({ data, now, focusActive }: { data: AllData; now: Date; focusActive: boolean }) {
  const { c } = useTheme();
  const s = currentFreeStatus(data, now, focusActive);
  const left = s.until ? formatDuration((s.until - now.getTime()) / 60_000) : null;
  const activity = data.tasks.find((t) => t.id === s.taskId)?.title;
  const title = {
    free: `Libre pendant ${left}`,
    busy: `${activity ?? 'Activité'} · encore ${left}`,
    focus: 'Session de concentration en cours',
    sleep: s.until ? `Ta journée commence dans ${left}` : 'Journée terminée : repose-toi',
  }[s.state];
  return (
    <Card>
      <Row>
        <Coffee color={s.state === 'free' ? c.success : c.textMuted} size={22} />
        <View style={{ flex: 1 }}>
          <T weight="600">{title}</T>
          <T size="sm" muted>
            {formatDuration(s.totalMin)} de temps libre restant aujourd’hui
          </T>
        </View>
      </Row>
    </Card>
  );
}

/** Tâches reportées plusieurs fois : propose de revoir leur organisation. */
export function PostponedCard({ data }: { data: AllData }) {
  const { c } = useTheme();
  const tasks = postponedTooOften(data.tasks);
  if (!tasks.length) return null;
  return (
    <Card style={{ borderColor: c.warning }}>
      <Row>
        <RotateCcw color={c.warning} size={20} />
        <T weight="600" style={{ flex: 1 }}>
          Et si tu revoyais ton organisation ?
        </T>
      </Row>
      {tasks.map((t) => (
        <Pressable key={t.id} accessibilityRole="button" onPress={() => router.push(`/task/${t.id}`)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T size="sm">
            « {t.title} » reportée {t.postponeCount} fois.{' '}
            <T size="sm" weight="600" color={c.accent}>
              Changer l’horaire ou la durée
            </T>
          </T>
        </Pressable>
      ))}
    </Card>
  );
}

export function ScoreDetail({ score }: { score: DisciplineScore }) {
  return (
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
  );
}

/** La journée entière sur une ligne, du réveil au coucher : chaque bloc est un événement réel, le trait est l'heure actuelle. */
export function DayRibbon({ data, tasks, now }: { data: AllData; tasks: Task[]; now: Date }) {
  const { c } = useTheme();
  const w = dayWindow(data.profile, dayKeyOf(now));
  const from = w.start.getTime();
  const span = Math.max(1, w.end.getTime() - from);
  const pos = (ms: number) => Math.max(0, Math.min(100, ((ms - from) / span) * 100));
  const planned = tasks.filter((t) => t.plannedStart && t.plannedEnd && t.status !== 'skipped');
  const colorOf = (t: Task) => data.categories.find((x) => x.id === t.categoryId)?.color ?? c.accent;
  const at = pos(now.getTime());
  const marks = [0, 0.25, 0.5, 0.75, 1].map((f) => new Date(from + f * span));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ta journée : ${planned.length} événement${planned.length > 1 ? 's' : ''} planifié${planned.length > 1 ? 's' : ''}. Ouvrir le planning`}
      onPress={() => router.push('/(tabs)/planning')}
      style={{ gap: space.sm }}>
      <View style={{ height: 52, justifyContent: 'center' }}>
        <View style={{ height: 40, borderRadius: 8, backgroundColor: c.surfaceMuted, overflow: 'hidden' }}>
          {planned.map((t) => {
            const left = pos(Date.parse(t.plannedStart!));
            return (
              <View
                key={t.id}
                style={{ position: 'absolute', top: 0, bottom: 0, left: `${left}%`, width: `${Math.max(1, pos(Date.parse(t.plannedEnd!)) - left)}%`, backgroundColor: colorOf(t), opacity: t.status === 'done' ? 0.4 : 1, borderRightWidth: 1, borderRightColor: c.bg }}
              />
            );
          })}
        </View>
        {at > 0 && at < 100 ? <View style={{ position: 'absolute', top: 0, bottom: 0, left: `${at}%`, width: 3, marginLeft: -1.5, borderRadius: 2, backgroundColor: c.text }} /> : null}
      </View>
      <Row gap={0} style={{ justifyContent: 'space-between' }}>
        {marks.map((d) => (
          <T key={d.getTime()} size="xs" muted tabular>
            {formatClock(d)}
          </T>
        ))}
      </Row>
    </Pressable>
  );
}
