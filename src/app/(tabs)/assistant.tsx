import { router } from 'expo-router';
import { SendHorizontal, Sparkles } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { moveTask, useAllData } from '@/data/store';
import { getLocal } from '@/db/db';
import type { AllData } from '@/domain/aggregate';
import { answer, type AssistantReply } from '@/domain/assistant';
import { atTime, formatClock, formatDuration, parseDayKey } from '@/domain/dates';
import type { EventDraft } from '@/domain/parseEvent';
import { describeRecurrence } from '@/domain/recurrence';
import { conflictsFor, type Block } from '@/domain/schedule';
import { draftCategoryId, saveDraft } from '@/features/drafts';
import { taskToBlock } from '@/features/tasks';
import { Button, Card, IconButton, List, ListRow, Row, T } from '@/ui/components';
import { family, font, radius, space, useTheme } from '@/ui/theme';

type Message = { id: number; from: 'me'; text: string } | { id: number; from: 'assistant'; reply: AssistantReply; settled?: string };

const EXAMPLES = [
  'Combien de temps libre me reste-t-il aujourd’hui ?',
  'Organise ma journée de demain',
  'Tous les soirs, je veux lire pendant 30 minutes',
  'Pourquoi est-ce que je n’arrive pas à respecter mes objectifs ?',
];

export default function Assistant() {
  const { c } = useTheme();
  const data = useAllData();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const scroll = useRef<ScrollViewInstance>(null);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || !data) return;
    setInput('');
    const focusActive = !!(await getLocal('activeFocus'));
    const reply = answer(q, data, new Date(), focusActive);
    setMessages((m) => [...m, { id: m.length, from: 'me', text: q }, { id: m.length + 1, from: 'assistant', reply }]);
  };
  const settle = (id: number, settled: string) => setMessages((m) => m.map((x) => (x.id === id && x.from === 'assistant' ? { ...x, settled } : x)));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => messages.length && scroll.current?.scrollToEnd({ animated: true })}>
          <Row>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.assistantSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Sparkles color={c.assistant} size={22} />
            </View>
            <View style={{ flex: 1 }}>
              <T size="xl" weight="700">
                Assistant
              </T>
              <T size="xs" muted>
                Fonctionne sur ton téléphone, sans envoyer tes données.
              </T>
            </View>
          </Row>
          {!messages.length ? (
            <>
              <T muted style={{ marginVertical: space.sm }}>
                Écris ce que tu veux faire, comme tu le dirais. Je te demande toujours confirmation avant d’enregistrer.
              </T>
              <List>
                {EXAMPLES.map((e) => (
                  <ListRow key={e} title={e} onPress={() => void send(e)} />
                ))}
              </List>
            </>
          ) : null}
          {messages.map((m) =>
            m.from === 'me' ? (
              <View key={m.id} style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: c.accent, borderRadius: radius.card, padding: space.md }}>
                <T color={c.onAccent}>{m.text}</T>
              </View>
            ) : (
              <Card key={m.id} style={{ marginRight: space.xl }}>
                <T>{m.reply.text}</T>
                {data && m.reply.kind === 'draft' ? <DraftCard draft={m.reply.draft} data={data} settled={m.settled} onSettled={(s) => settle(m.id, s)} /> : null}
                {m.reply.kind === 'plan' ? <PlanCard reply={m.reply} settled={m.settled} onSettled={(s) => settle(m.id, s)} /> : null}
              </Card>
            ),
          )}
        </ScrollView>
        <Row gap={space.sm} style={{ padding: space.md, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
          <TextInput
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => void send(input)}
            returnKeyType="send"
            placeholder="Demain à 9 heures, je dois étudier…"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Message à l’assistant"
            style={{ flex: 1, minHeight: 48, fontSize: font.md, fontFamily: family['400'], color: c.text, backgroundColor: c.surfaceMuted, borderRadius: radius.button, paddingHorizontal: space.md }}
          />
          <IconButton icon={SendHorizontal} label="Envoyer" color={input.trim() ? c.assistant : c.textMuted} onPress={() => void send(input)} />
        </Row>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function DraftCard({ draft, data, settled, onSettled }: { draft: EventDraft; data: AllData; settled?: string; onSettled: (s: string) => void }) {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const category = data.categories.find((x) => x.id === draftCategoryId(draft, data));
  const start = draft.time ? atTime(draft.date, draft.time).getTime() : null;
  const overlaps = start == null || settled ? [] : overlapping(draft, start, data);
  const guess = (k: EventDraft['assumed'][number]) => (draft.assumed.includes(k) ? ' (supposé)' : '');
  const needsTime = !!draft.recurrence && !draft.time;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveDraft(draft, data);
      onSettled('Enregistré dans ton planning.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      <T size="lg" weight="700">
        {draft.title}
      </T>
      <T size="sm">
        {draft.recurrence ? `${describeRecurrence(draft.recurrence)}, à partir du ` : ''}
        {parseDayKey(draft.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
        {guess('date')}
      </T>
      <T size="sm">
        {draft.time ? `À ${draft.time}${guess('time')}` : 'Sans horaire'}
        {draft.isReminder ? ' · simple rappel' : ` · ${formatDuration(draft.durationMin)}${guess('duration')}`}
        {category ? ` · ${category.name}` : ''}
      </T>
      {overlaps.length ? (
        <T size="sm" color={c.warning}>
          Chevauche : {overlaps.join(', ')}
        </T>
      ) : null}
      {error ? (
        <T size="sm" color={c.danger}>
          {error}
        </T>
      ) : null}
      {settled ? (
        <T size="sm" weight="600" color={c.success}>
          {settled}
        </T>
      ) : (
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {!needsTime ? <Button small label="Enregistrer" loading={busy} onPress={() => void confirm()} /> : null}
          <Button
            small
            variant="secondary"
            label={draft.time ? 'Modifier' : 'Choisir l’heure'}
            onPress={() => router.push({ pathname: '/task/[id]', params: { id: 'new', draft: JSON.stringify(draft) } })}
          />
          <Button small variant="ghost" label="Ignorer" onPress={() => onSettled('Ignoré, rien n’a été enregistré.')} />
        </Row>
      )}
    </View>
  );
}

function overlapping(draft: EventDraft, start: number, data: AllData): string[] {
  const cand: Block = { id: 'draft', start, end: start + draft.durationMin * 60_000, isFixed: draft.isFixed, priority: 2, isTop3: false, productive: true };
  const others = data.tasks.filter((t) => t.status !== 'done' && t.status !== 'skipped').map((t) => taskToBlock(t)).filter((b): b is Block => !!b);
  const ids = conflictsFor(cand, others, 0).map((k) => (k.a === 'draft' ? k.b : k.a));
  return ids.map((id) => data.tasks.find((t) => t.id === id)?.title ?? '');
}

function PlanCard({ reply, settled, onSettled }: { reply: Extract<AssistantReply, { kind: 'plan' }>; settled?: string; onSettled: (s: string) => void }) {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    setBusy(true);
    try {
      for (const p of reply.placements) await moveTask(p.taskId, new Date(p.start), new Date(p.end));
      onSettled('Planning mis à jour.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.sm }}>
      {reply.placements.map((p) => (
        <Row key={p.taskId} style={{ justifyContent: 'space-between' }}>
          <T size="sm" style={{ flex: 1 }} numberOfLines={2}>
            {p.title}
          </T>
          <T size="sm" muted tabular>
            {new Date(p.start).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })} {formatClock(new Date(p.start))}–{formatClock(new Date(p.end))}
          </T>
        </Row>
      ))}
      {reply.unplaced.length ? (
        <T size="xs" color={c.warning}>
          Sans créneau, pour te laisser du temps libre : {reply.unplaced.join(', ')}
        </T>
      ) : null}
      {settled ? (
        <T size="sm" weight="600" color={c.success}>
          {settled}
        </T>
      ) : (
        <Row gap={space.sm}>
          <Button small label="Appliquer" loading={busy} onPress={() => void apply()} />
          <Button small variant="ghost" label="Garder mon planning" onPress={() => onSettled('Planning inchangé.')} />
        </Row>
      )}
    </View>
  );
}
