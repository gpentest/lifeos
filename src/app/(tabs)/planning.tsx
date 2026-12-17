import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus, RotateCcw } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { moveTask, saveTask, setTaskStatus, useAllData } from '@/data/store';
import { dayScore, dayWindow, type AllData } from '@/domain/aggregate';
import { tasksOfDay } from '@/domain/discipline';
import { REPLAN_TRIGGER_MIN } from '@/domain/config';
import { addDays, dayKeyOf, daysInRange, formatClock, formatDuration, isoWeekday, monthStart, parseDayKey, weekStart } from '@/domain/dates';
import { conflictsFor, dayCapacityMin, dayLoad, replanDay, type Block, type ReplanResult } from '@/domain/schedule';
import type { Category, Task } from '@/domain/types';
import { CompleteTaskSheet, taskToBlock, TaskRow } from '@/features/tasks';
import { Button, Card, EmptyState, IconButton, ProgressBar, Row, Segmented, SectionTitle, Sheet, T } from '@/ui/components';
import { radius, space, useTheme } from '@/ui/theme';

type Mode = 'day' | 'week' | 'month';
const HOUR_H = 64; // px par heure
const SNAP_MIN = 5;

export default function Planning() {
  const { c } = useTheme();
  const data = useAllData();
  const [mode, setMode] = useState<Mode>('day');
  const [day, setDay] = useState(() => dayKeyOf(new Date()));
  const [completing, setCompleting] = useState<Task | null>(null);

  if (!data) return <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} />;

  const step = mode === 'day' ? 1 : mode === 'week' ? 7 : 0;
  const shift = (dir: 1 | -1) => {
    if (mode === 'month') {
      const d = parseDayKey(monthStart(day));
      d.setMonth(d.getMonth() + dir);
      setDay(dayKeyOf(new Date(d.getFullYear(), d.getMonth(), 1, 12)));
    } else setDay(addDays(day, dir * step));
  };
  const title =
    mode === 'day'
      ? parseDayKey(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
      : mode === 'week'
        ? `Semaine du ${parseDayKey(weekStart(day)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
        : parseDayKey(day).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <IconButton icon={ChevronLeft} label="Précédent" onPress={() => shift(-1)} />
          <Pressable onPress={() => setDay(dayKeyOf(new Date()))} accessibilityRole="button" accessibilityLabel="Revenir à aujourd’hui">
            <T weight="700" size="lg" center style={{ textTransform: 'capitalize' }}>
              {title}
            </T>
          </Pressable>
          <IconButton icon={ChevronRight} label="Suivant" onPress={() => shift(1)} />
        </Row>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'day', label: 'Jour' },
            { value: 'week', label: 'Semaine' },
            { value: 'month', label: 'Mois' },
          ]}
        />
      </View>
      {mode === 'day' ? <DayView data={data} day={day} onComplete={setCompleting} /> : null}
      {mode === 'week' ? <WeekView data={data} day={day} onPick={(d) => { setDay(d); setMode('day'); }} /> : null}
      {mode === 'month' ? <MonthView data={data} day={day} onPick={(d) => { setDay(d); setMode('day'); }} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nouvelle tâche"
        onPress={() => router.push(`/task/new?day=${day}`)}
        style={{ position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
        <Plus color="#fff" size={26} />
      </Pressable>
      <CompleteTaskSheet task={completing} onClose={() => setCompleting(null)} />
    </SafeAreaView>
  );
}

// ------------------------------------------------------------------ JOUR

function DayView({ data, day, onComplete }: { data: AllData; day: string; onComplete: (t: Task) => void }) {
  const { c } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  const [replan, setReplan] = useState<ReplanResult | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const catById = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const tasks = tasksOfDay(data.tasks, day, (d) => dayKeyOf(d));
  const planned = tasks.filter((t) => t.plannedStart && t.plannedEnd).sort((a, b) => a.plannedStart!.localeCompare(b.plannedStart!));
  const unplanned = tasks.filter((t) => !t.plannedStart).sort((a, b) => a.priority - b.priority);
  const { start: wStart, end: wEnd } = dayWindow(data.profile, day);
  // la grille couvre la journée active, élargie si des blocs débordent
  const gridStart = new Date(Math.min(wStart.getTime(), ...planned.map((t) => new Date(t.plannedStart!).getTime())));
  gridStart.setMinutes(0, 0, 0);
  const gridEnd = new Date(Math.max(wEnd.getTime(), ...planned.map((t) => new Date(t.plannedEnd!).getTime())));
  const hours = Math.ceil((gridEnd.getTime() - gridStart.getTime()) / 3_600_000);
  const yOf = (ms: number) => ((ms - gridStart.getTime()) / 3_600_000) * HOUR_H;

  const blocks = planned.map((t) => taskToBlock(t, catById.get(t.categoryId ?? '')?.kind === 'productive')!).filter(Boolean);
  const active = blocks.filter((b) => planned.find((t) => t.id === b.id)!.status !== 'done' && planned.find((t) => t.id === b.id)!.status !== 'skipped');
  const conflictIds = new Set(active.flatMap((b) => conflictsFor(b, active, 0).flatMap((k) => [k.a, k.b])));
  const capacity = dayCapacityMin(data.profile.wakeTime, data.profile.sleepTime);
  const load = dayLoad(active, capacity);

  // Proposition de réorganisation : une tâche dépasse ou a été manquée de plus de 10 min
  const isToday = day === dayKeyOf(new Date(now));
  const late = isToday
    ? planned.filter(
        (t) =>
          (t.status === 'in_progress' && new Date(t.plannedEnd!).getTime() < now - REPLAN_TRIGGER_MIN * 60_000) ||
          (t.status === 'todo' && !t.isFixed && new Date(t.plannedStart!).getTime() < now - REPLAN_TRIGGER_MIN * 60_000),
      )
    : [];

  const computeReplan = () => {
    const tomorrowKey = addDays(day, 1);
    const tw = dayWindow(data.profile, tomorrowKey);
    const tomorrowBlocks = tasksOfDay(data.tasks, tomorrowKey, (d) => dayKeyOf(d))
      .map((t) => taskToBlock(t))
      .filter((b): b is Block => !!b);
    // tâches pas encore commencées ; les blocs fixes déjà passés ne comptent plus.
    // La tâche en cours qui déborde occupe le temps jusqu'à maintenant (le recalcul part de `now`).
    const remaining = planned
      .filter((t) => t.status === 'todo')
      .map((t) => taskToBlock(t)!)
      .filter((b) => !(b.isFixed && b.end <= now));
    const res = replanDay({
      now,
      dayEnd: wEnd.getTime(),
      bufferMin: data.profile.defaultBufferMin,
      remaining,
      tomorrow: { start: tw.start.getTime() + 60 * 60_000, end: tw.end.getTime() - 60 * 60_000, blocks: tomorrowBlocks, capacityMin: dayCapacityMin(data.profile.wakeTime, data.profile.sleepTime) },
    });
    setReplan(res);
  };

  const applyReplan = async () => {
    if (!replan) return;
    for (const m of replan.moved) await moveTask(m.id, new Date(m.start), new Date(m.end));
    for (const d of replan.deferred) {
      const t = data.tasks.find((x) => x.id === d.id)!;
      if (d.start != null && d.end != null) {
        await saveTask({ ...t, plannedStart: new Date(d.start).toISOString(), plannedEnd: new Date(d.end).toISOString(), top3Date: null, dueDate: null });
      } else {
        await saveTask({ ...t, plannedStart: null, plannedEnd: null, dueDate: addDays(day, 1), top3Date: null });
      }
    }
    setReplan(null);
  };

  const onDrop = async (t: Task, deltaPx: number) => {
    setDragging(null);
    const deltaMin = Math.round(((deltaPx / HOUR_H) * 60) / SNAP_MIN) * SNAP_MIN;
    if (deltaMin === 0) return;
    const s = new Date(new Date(t.plannedStart!).getTime() + deltaMin * 60_000);
    const e = new Date(new Date(t.plannedEnd!).getTime() + deltaMin * 60_000);
    await moveTask(t.id, s, e);
  };

  return (
    <ScrollView scrollEnabled={!dragging} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T size="sm" muted>
          {formatDuration(load.plannedMin)} planifiées · capacité {formatDuration(capacity)}
        </T>
        <T size="sm" weight="600" color={load.overloaded ? c.warning : c.textMuted}>
          {Math.round(load.ratio * 100)} %
        </T>
      </Row>
      <ProgressBar value={Math.min(1, load.ratio)} color={load.overloaded ? c.warning : c.accent} />
      {load.overloaded ? (
        <T size="xs" color={c.warning}>
          Journée surchargée : déplace ou reporte une tâche pour garder des pauses.
        </T>
      ) : null}

      {late.length ? (
        <Card style={{ borderColor: c.warning }}>
          <T weight="600">La journée a pris du retard</T>
          <T size="sm" muted>
            {late.map((t) => t.title).join(', ')} {late.length > 1 ? 'ont' : 'a'} dépassé l’horaire prévu.
          </T>
          <Button small icon={RotateCcw} label="Proposer une réorganisation" onPress={computeReplan} />
        </Card>
      ) : null}

      {/* Grille horaire */}
      <View style={{ height: hours * HOUR_H, marginTop: space.sm }}>
        {Array.from({ length: hours + 1 }, (_, i) => {
          const d = new Date(gridStart.getTime() + i * 3_600_000);
          return (
            <View key={i} style={{ position: 'absolute', top: i * HOUR_H, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start' }}>
              <T size="xs" muted style={{ width: 44, marginTop: -7 }} tabular>
                {formatClock(d)}
              </T>
              <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
            </View>
          );
        })}
        {isToday && now >= gridStart.getTime() && now <= gridEnd.getTime() ? (
          <View style={{ position: 'absolute', top: yOf(now), left: 40, right: 0, height: 2, backgroundColor: c.danger }} />
        ) : null}
        {planned.map((t) => (
          <DraggableBlock
            key={t.id}
            task={t}
            category={catById.get(t.categoryId ?? '')}
            top={yOf(new Date(t.plannedStart!).getTime())}
            height={Math.max(24, yOf(new Date(t.plannedEnd!).getTime()) - yOf(new Date(t.plannedStart!).getTime()))}
            conflict={conflictIds.has(t.id)}
            dragging={dragging === t.id}
            onStartDrag={() => setDragging(t.id)}
            onDrop={(dy) => void onDrop(t, dy)}
          />
        ))}
      </View>
      <T size="xs" muted center>
        Appui long sur un bloc puis glisser pour le déplacer · toucher pour le modifier
      </T>

      <SectionTitle>Non planifiées ({unplanned.length})</SectionTitle>
      <Card>
        {unplanned.length ? (
          unplanned.map((t) => <TaskRow key={t.id} task={t} category={catById.get(t.categoryId ?? '')} day={day} onComplete={onComplete} showTop3Toggle />)
        ) : (
          <EmptyState title="Tout est planifié" />
        )}
      </Card>

      <Sheet visible={!!replan} onClose={() => setReplan(null)} title="Réorganiser la journée">
        {replan ? (
          <>
            {replan.moved.length === 0 && replan.deferred.length === 0 ? <T muted>Rien à déplacer : le reste de la journée tient déjà.</T> : null}
            {replan.moved.map((m) => {
              const t = data.tasks.find((x) => x.id === m.id)!;
              return (
                <Row key={m.id} style={{ justifyContent: 'space-between' }}>
                  <T style={{ flex: 1 }} numberOfLines={1}>
                    {t.title}
                  </T>
                  <T size="sm" muted tabular>
                    {formatClock(new Date(t.plannedStart!))} → {formatClock(new Date(m.start))}
                  </T>
                </Row>
              );
            })}
            {replan.deferred.length ? (
              <>
                <SectionTitle>Reporté à demain</SectionTitle>
                {replan.deferred.map((d) => (
                  <Row key={d.id} style={{ justifyContent: 'space-between' }}>
                    <T style={{ flex: 1 }} numberOfLines={1}>
                      {data.tasks.find((x) => x.id === d.id)?.title}
                    </T>
                    <T size="sm" muted>
                      {d.start ? formatClock(new Date(d.start)) : 'sans horaire'}
                    </T>
                  </Row>
                ))}
                <T size="xs" muted>
                  Les tâches de plus faible priorité sont reportées en premier. Demain n’est pas rempli au-delà de 85 % de ta capacité.
                </T>
              </>
            ) : null}
            <Button label="Appliquer" onPress={() => void applyReplan()} disabled={!replan.moved.length && !replan.deferred.length} />
            <Button variant="ghost" label="Garder le planning actuel" onPress={() => setReplan(null)} />
            {late.filter((t) => t.status === 'todo').length ? (
              <Button
                variant="secondary"
                label="Marquer les tâches manquées comme reportées"
                onPress={() => void Promise.all(late.filter((t) => t.status === 'todo').map((t) => setTaskStatus(t, 'skipped'))).then(() => setReplan(null))}
              />
            ) : null}
          </>
        ) : null}
      </Sheet>
    </ScrollView>
  );
}

function DraggableBlock({
  task,
  category,
  top,
  height,
  conflict,
  dragging,
  onStartDrag,
  onDrop,
}: {
  task: Task;
  category?: Category;
  top: number;
  height: number;
  conflict: boolean;
  dragging: boolean;
  onStartDrag: () => void;
  onDrop: (dy: number) => void;
}) {
  const { c } = useTheme();
  const [dy, setDy] = useState(0);
  const draggingRef = useRef(false);
  const grantedRef = useRef(false);
  const onDropRef = useRef(onDrop);
  useEffect(() => {
    draggingRef.current = dragging;
    onDropRef.current = onDrop;
  });
  // Les refs ne sont lues que dans les gestionnaires du geste (jamais pendant le rendu).
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: () => draggingRef.current,
      onMoveShouldSetPanResponder: () => draggingRef.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        grantedRef.current = true;
      },
      onPanResponderMove: (_, g) => setDy(g.dy),
      onPanResponderRelease: (_, g) => {
        grantedRef.current = false;
        setDy(0);
        onDropRef.current(g.dy);
      },
      onPanResponderTerminate: () => {
        grantedRef.current = false;
        setDy(0);
        onDropRef.current(0);
      },
    }),
  );
  const color = category?.color ?? c.accent;
  const done = task.status === 'done' || task.status === 'skipped';
  const shiftMin = Math.round(((dy / HOUR_H) * 60) / SNAP_MIN) * SNAP_MIN;

  return (
    <View
      {...responder.panHandlers}
      style={{ position: 'absolute', left: 48, right: 0, top: top + dy, height, zIndex: dragging ? 10 : 1 }}>
      <Pressable
        onPress={() => router.push(`/task/${task.id}`)}
        onLongPress={onStartDrag}
        delayLongPress={300}
        onPressOut={() => {
          // appui long relâché sans glisser : on annule le mode déplacement
          setTimeout(() => {
            if (draggingRef.current && !grantedRef.current) onDropRef.current(0);
          }, 80);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${task.title}, ${formatClock(new Date(task.plannedStart!))}`}
        accessibilityHint="Appui long pour déplacer"
        style={{
          flex: 1,
          borderRadius: radius.button - 4,
          backgroundColor: color + (done ? '22' : '33'),
          borderLeftWidth: 4,
          borderLeftColor: color,
          borderWidth: conflict || dragging ? 1.5 : 0,
          borderColor: dragging ? c.accent : c.danger,
          paddingHorizontal: 8,
          paddingVertical: 4,
          opacity: dragging ? 0.9 : 1,
        }}>
        <T size="sm" weight="600" numberOfLines={1} style={{ textDecorationLine: task.status === 'done' ? 'line-through' : 'none' }}>
          {task.isFixed ? '📌 ' : ''}
          {task.title}
        </T>
        {height > 36 ? (
          <T size="xs" muted numberOfLines={1}>
            {formatClock(new Date(new Date(task.plannedStart!).getTime() + shiftMin * 60_000))}–{formatClock(new Date(new Date(task.plannedEnd!).getTime() + shiftMin * 60_000))}
            {conflict ? ' · conflit' : ''}
          </T>
        ) : null}
      </Pressable>
    </View>
  );
}

// ------------------------------------------------------------------ SEMAINE

function WeekView({ data, day, onPick }: { data: AllData; day: string; onPick: (d: string) => void }) {
  const { c } = useTheme();
  const start = weekStart(day);
  const capacity = dayCapacityMin(data.profile.wakeTime, data.profile.sleepTime);
  const today = dayKeyOf(new Date());
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120 }}>
      {daysInRange(start, addDays(start, 6)).map((d) => {
        const tasks = tasksOfDay(data.tasks, d, (x) => dayKeyOf(x));
        const blocks = tasks.filter((t) => t.status !== 'skipped').map((t) => taskToBlock(t)).filter((b): b is Block => !!b);
        const load = dayLoad(blocks, capacity);
        const done = tasks.filter((t) => t.status === 'done').length;
        const score = d <= today ? dayScore(data, d).score : null;
        return (
          <Card key={d} onPress={() => onPick(d)} style={d === today ? { borderColor: c.accent } : undefined}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T weight="600" style={{ textTransform: 'capitalize' }}>
                {parseDayKey(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}
              </T>
              <T size="sm" muted>
                {tasks.length ? `${done}/${tasks.length} tâches` : 'libre'}
                {score != null ? ` · ${score} %` : ''}
              </T>
            </Row>
            <ProgressBar value={Math.min(1, load.ratio)} color={load.overloaded ? c.warning : c.accent} />
            <T size="xs" muted>
              {formatDuration(load.plannedMin)} planifiées{load.overloaded ? ' · surcharge' : ''}
            </T>
            {tasks.slice(0, 4).map((t) => (
              <T key={t.id} size="sm" numberOfLines={1} muted={t.status === 'done'}>
                {t.plannedStart ? formatClock(new Date(t.plannedStart)) + '  ' : '•  '}
                {t.title}
              </T>
            ))}
            {tasks.length > 4 ? (
              <T size="xs" muted>
                + {tasks.length - 4} autres
              </T>
            ) : null}
          </Card>
        );
      })}
    </ScrollView>
  );
}

// ------------------------------------------------------------------ MOIS

function MonthView({ data, day, onPick }: { data: AllData; day: string; onPick: (d: string) => void }) {
  const { c } = useTheme();
  const first = monthStart(day);
  const firstDate = parseDayKey(first);
  const daysInMonth = new Date(firstDate.getFullYear(), firstDate.getMonth() + 1, 0).getDate();
  const lead = isoWeekday(first) - 1;
  const today = dayKeyOf(new Date());
  const cells: (string | null)[] = [...Array(lead).fill(null), ...daysInRange(first, addDays(first, daysInMonth - 1))];
  while (cells.length % 7) cells.push(null);
  const scoreColor = (s: number | null) => (s == null ? 'transparent' : s >= 80 ? c.success : s >= 50 ? c.warning : c.danger);

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 120 }}>
      <Row gap={0}>
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <T key={i} size="xs" muted center style={{ flex: 1 }}>
            {d}
          </T>
        ))}
      </Row>
      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <Row key={w} gap={4}>
          {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
            if (!d) return <View key={i} style={{ flex: 1, aspectRatio: 0.8 }} />;
            const n = tasksOfDay(data.tasks, d, (x) => dayKeyOf(x)).filter((t) => t.status !== 'skipped').length;
            const s = d <= today ? dayScore(data, d).score : null;
            return (
              <Pressable
                key={i}
                onPress={() => onPick(d)}
                accessibilityRole="button"
                accessibilityLabel={`${d}, ${n} tâches${s != null ? `, discipline ${s} %` : ''}`}
                style={{ flex: 1, aspectRatio: 0.8, borderRadius: 10, backgroundColor: c.surface, borderWidth: d === today ? 1.5 : 0, borderColor: c.accent, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
                <T size="sm" weight={d === today ? '700' : '500'}>
                  {Number(d.slice(8))}
                </T>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: scoreColor(s) }} />
                {n ? (
                  <T size="xs" muted>
                    {n}
                  </T>
                ) : null}
              </Pressable>
            );
          })}
        </Row>
      ))}
      <T size="xs" muted center>
        Pastille : discipline ≥ 80 % (vert), ≥ 50 % (orange), &lt; 50 % (rouge) · chiffre : tâches prévues
      </T>
    </ScrollView>
  );
}
