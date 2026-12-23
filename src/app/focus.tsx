import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { Pause, Play, Square, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { saveFocusSession, useAllData } from '@/data/store';
import { getLocal, setLocal } from '@/db/db';
import { addDays, dayKeyOf, formatDuration } from '@/domain/dates';
import { tasksOfDay } from '@/domain/discipline';
import {
  advance,
  expectedEnd,
  focusedMs,
  isComplete,
  pause,
  remainingMs,
  resume,
  skipBreak,
  startFocus,
  toSession,
  type FocusState,
} from '@/domain/focus';
import { focusMinutes } from '@/domain/stats';
import type { FocusMode } from '@/domain/types';
import { scheduleFocusEnd, setSuppressed } from '@/notifications/scheduler';
import { AppSwitch, Button, Card, Chip, Field, IconButton, Row, SectionTitle, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const KEY = 'activeFocus';
const PRESETS: { label: string; mode: FocusMode; min: number | null }[] = [
  { label: 'Pomodoro 25/5', mode: 'pomodoro', min: null },
  { label: '25 min', mode: 'deep_work', min: 25 },
  { label: '45 min', mode: 'deep_work', min: 45 },
  { label: '60 min', mode: 'deep_work', min: 60 },
  { label: '90 min', mode: 'deep_work', min: 90 },
  { label: 'Chronomètre', mode: 'stopwatch', min: null },
];

const mmss = (ms: number) => {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m).padStart(2, '0')) + `:${String(s).padStart(2, '0')}`;
};

export default function FocusScreen() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ taskId?: string }>();
  const data = useAllData();
  const [state, setState] = useState<FocusState | null | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  const [preset, setPreset] = useState(0);
  const [taskId, setTaskId] = useState<string | null>(params.taskId ?? null);
  const [goal, setGoal] = useState('');
  const [deepWork, setDeepWork] = useState(true);
  const [saved, setSaved] = useState<{ min: number; completed: boolean } | null>(null);
  const savingRef = useRef(false);

  // Restaure une session en cours (app tuée ou écran fermé)
  useEffect(() => {
    void getLocal(KEY).then((v) => setState(v ? (JSON.parse(v) as FocusState) : null));
  }, []);

  const persist = useCallback(async (s: FocusState | null) => {
    setState(s);
    await setLocal(KEY, s ? JSON.stringify(s) : null);
    const end = s ? expectedEnd(s, Date.now()) : null;
    await scheduleFocusEnd(end ? new Date(end) : null, s?.goalText ?? '');
  }, []);

  const finish = useCallback(
    async (s: FocusState, at: number) => {
      if (savingRef.current) return;
      savingRef.current = true;
      const session = toSession(s, at);
      if (session.focusedSec >= 30) await saveFocusSession(session); // en dessous de 30 s : session abandonnée, non comptée
      await persist(null);
      setSuppressed(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSaved({ min: session.focusedSec / 60, completed: session.completed });
      savingRef.current = false;
    },
    [persist],
  );

  // Horloge + avancement des phases + fin automatique
  useEffect(() => {
    if (!state) return;
    setSuppressed(state.deepWork);
    const tick = () => {
      const t = Date.now();
      setNow(t);
      const adv = advance(state, t);
      if (adv !== state) {
        if (adv.phase !== state.phase) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        void persist(adv);
      }
      if (isComplete(adv, t)) void finish(adv, t);
    };
    tick();
    const id = setInterval(tick, 500);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && tick());
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [state, persist, finish]);

  if (state === undefined || !data) return <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} />;
  const task = data.tasks.find((t) => t.id === (state?.taskId ?? taskId));

  // ---------------- Résultat
  if (saved) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg, padding: space.xl, justifyContent: 'center', gap: space.lg }}>
        <T size="xl" weight="700" center>
          {saved.min >= 0.5 ? (saved.completed ? 'Session terminée' : 'Session enregistrée') : 'Session trop courte'}
        </T>
        <T center muted>
          {saved.min >= 0.5 ? `${formatDuration(saved.min)} de concentration enregistrées${task ? ` sur « ${task.title} »` : ''}.` : 'Moins de 30 secondes : rien n’a été compté.'}
        </T>
        {saved.min >= 0.5 ? (
          <T center muted size="sm">
            Prends une vraie pause : lève-toi, bois de l’eau, regarde au loin.
          </T>
        ) : null}
        <Button label="Fermer" onPress={() => router.back()} />
        <Button variant="secondary" label="Nouvelle session" onPress={() => setSaved(null)} />
      </SafeAreaView>
    );
  }

  // ---------------- Session en cours
  if (state) {
    const rem = remainingMs(state, now);
    const focused = focusedMs(state, now);
    const paused = !!state.pausedAt;
    const onBreak = state.phase === 'break';
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: state.deepWork ? '#050507' : c.bg, padding: space.xl, justifyContent: 'space-between' }}>
        <View style={{ gap: space.sm }}>
          <T center muted size="sm" color={state.deepWork ? '#9A9AA6' : undefined}>
            {onBreak ? 'Pause' : state.deepWork ? 'Deep Work' : state.mode === 'pomodoro' ? `Pomodoro · cycle ${state.cycles + 1}` : 'Focus'}
          </T>
          <T center size="lg" weight="600" color={state.deepWork ? '#F2F2F5' : undefined}>
            {task?.title ?? 'Session libre'}
          </T>
          {state.goalText ? (
            <T center muted color={state.deepWork ? '#9A9AA6' : undefined}>
              {state.goalText}
            </T>
          ) : null}
        </View>
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <T size="xxl" weight="700" tabular color={state.deepWork ? '#F2F2F5' : undefined} style={{ fontSize: 84, lineHeight: 96, letterSpacing: -3 }}>
            {mmss(rem ?? focused)}
          </T>
          <T muted color={state.deepWork ? '#9A9AA6' : undefined}>
            {paused ? 'En pause' : onBreak ? 'Détends-toi, la session reprend ensuite' : rem == null ? 'Temps écoulé' : 'Temps restant'}
          </T>
          {state.mode !== 'stopwatch' ? (
            <T size="sm" muted color={state.deepWork ? '#9A9AA6' : undefined}>
              Concentration : {formatDuration(focused / 60000)} · pauses : {state.pausesCount}
            </T>
          ) : null}
        </View>
        <View style={{ gap: space.md }}>
          {onBreak ? (
            <Button variant="secondary" label="Passer la pause" onPress={() => void persist(skipBreak(state, Date.now()))} />
          ) : (
            <Button
              icon={paused ? Play : Pause}
              label={paused ? 'Reprendre' : 'Pause'}
              variant="secondary"
              onPress={() => void persist(paused ? resume(state, Date.now()) : pause(state, Date.now()))}
            />
          )}
          <Button icon={Square} label="Terminer et enregistrer" onPress={() => void finish(state, Date.now())} />
          {!state.deepWork ? (
            <Button variant="ghost" label="Réduire (la session continue)" onPress={() => router.back()} />
          ) : (
            <T size="xs" center color="#6B6B76">
              Les notifications de LIFEOS sont coupées pendant le Deep Work. Pour les autres applications, règle la limite dans Discipline, « Distractions », ou active le mode Concentration de ton téléphone.
            </T>
          )}
        </View>
      </SafeAreaView>
    );
  }

  // ---------------- Préparation
  const p = PRESETS[preset];
  const today = dayKeyOf(new Date());
  const candidates = tasksOfDay(data.tasks, today, (d) => dayKeyOf(d)).filter((t) => t.status !== 'done' && t.status !== 'skipped');
  const weekFrom = addDays(today, -6);
  const todayMin = focusMinutes(data.focusSessions, today, today);
  const weekMin = focusMinutes(data.focusSessions, weekFrom, today);

  const start = () =>
    void persist(
      startFocus({ now: Date.now(), taskId, mode: p.mode, plannedMin: p.min, goalText: goal.trim(), deepWork: p.mode === 'stopwatch' ? false : deepWork }),
    );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: space.lg }}>
        <T size="xl" weight="700">
          Focus
        </T>
        <IconButton icon={X} label="Fermer" onPress={() => router.back()} />
      </Row>
      <View style={{ padding: space.lg, gap: space.lg, flex: 1 }}>
        <Card>
          <Row>
            <View style={{ flex: 1 }}>
              <T size="xs" muted>
                Aujourd’hui
              </T>
              <T weight="700" size="lg">
                {formatDuration(todayMin)}
              </T>
            </View>
            <View style={{ flex: 1 }}>
              <T size="xs" muted>
                7 derniers jours
              </T>
              <T weight="700" size="lg">
                {formatDuration(weekMin)}
              </T>
            </View>
          </Row>
        </Card>
        <SectionTitle>Durée</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {PRESETS.map((x, i) => (
            <Chip key={x.label} label={x.label} selected={preset === i} onPress={() => setPreset(i)} />
          ))}
        </View>
        <SectionTitle>Tâche</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Chip label="Session libre" selected={!taskId} onPress={() => setTaskId(null)} />
          {candidates.map((t) => (
            <Chip key={t.id} label={t.title} selected={taskId === t.id} onPress={() => setTaskId(t.id)} />
          ))}
          {task && !candidates.includes(task) ? <Chip label={task.title} selected /> : null}
        </View>
        <Field label="Objectif de la session" value={goal} onChangeText={setGoal} placeholder="ex. Finir l’exercice 3 du TP réseau" />
        {p.mode !== 'stopwatch' ? (
          <Pressable onPress={() => setDeepWork(!deepWork)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T>Mode Deep Work</T>
                <T size="xs" muted>
                  Écran épuré, notifications de l’app coupées
                </T>
              </View>
              <AppSwitch label="Mode Deep Work" value={deepWork} onChange={setDeepWork} />
            </Row>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }} />
        <Button icon={Play} label="Commencer" onPress={start} />
      </View>
    </SafeAreaView>
  );
}
