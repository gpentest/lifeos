import { router } from 'expo-router';
import { ChartColumn, ListChecks, ShieldCheck, ShieldOff, Timer, Volume2 } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';

import { guard } from '../../../modules/lifeos-guard';

import { useAllData } from '@/data/store';
import { getLocal } from '@/db/db';
import { useLive } from '@/db/live';
import { dayScore } from '@/domain/aggregate';
import { addDays, dayKeyOf, daysInRange, formatClock, formatDuration, parseDayKey } from '@/domain/dates';
import { focusMinutes } from '@/domain/stats';
import { restrictionWindows } from '@/domain/restrictions';
import { FreeTimeCard, PostponedCard, ScoreDetail, useNow } from '@/features/day';
import { loadFocus, loadGuard, useGuardStatus } from '@/services/assistantServices';
import { Button, Card, Header, List, ListRow, ProgressBar, ProgressRing, Row, Screen, SectionTitle, T, dash } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export default function Discipline() {
  const { c } = useTheme();
  const data = useAllData();
  const activeFocus = useLive(['local_kv'], () => getLocal('activeFocus'));
  const guardSettings = useLive(['local_kv'], loadGuard);
  const focus = useLive(['local_kv'], loadFocus);
  const status = useGuardStatus();
  const now = useNow();
  const today = dayKeyOf(now);
  const view = useMemo(() => {
    if (!data) return null;
    return {
      score: dayScore(data, today),
      week: daysInRange(addDays(today, -6), today).map((d) => ({ day: d, score: dayScore(data, d).score })),
      focus: focusMinutes(data.focusSessions, today, today),
    };
  }, [data, today]);
  if (!data || !view) return <Screen>{null}</Screen>;
  const { score } = view;
  const allowed = !!status?.usageAccess && !!status.overlay;
  const configured = !!guardSettings?.enabled && guardSettings.apps.length > 0;
  const protecting = !!guard && configured && allowed;
  const current = protecting ? restrictionWindows(data, guardSettings, focus ?? null, now.getTime()).filter((w) => w.start <= now.getTime()).sort((a, b) => b.end - a.end)[0] : undefined;

  return (
    <Screen>
      <Header title="Discipline" subtitle="Tenir ses engagements, sans s’épuiser" />
      <Card>
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <ProgressRing value={score.score == null ? null : score.score / 100} color={(score.score ?? 0) >= 80 ? c.success : c.accent}>
            <T size="xl" weight="700" tabular>
              {dash(score.score, (n) => `${n} %`)}
            </T>
          </ProgressRing>
          <T size="xs" muted center>
            {score.score == null
              ? 'Le score apparaît dès qu’une tâche ou une habitude est prévue aujourd’hui.'
              : 'Calculé à partir de ce que tu as réellement fait. Un critère non mesuré ne compte pas.'}
          </T>
        </View>
        <ScoreDetail score={score} />
      </Card>

      <PostponedCard data={data} />
      <FreeTimeCard data={data} now={now} focusActive={!!activeFocus} />

      <SectionTitle>Concentration</SectionTitle>
      <Card>
        <T size="sm" muted>
          {formatDuration(view.focus)} de concentration aujourd’hui
        </T>
        <Button icon={Timer} label={activeFocus ? 'Reprendre la session' : 'Lancer une session'} onPress={() => router.push('/focus')} />
      </Card>

      <SectionTitle>Contrôle des distractions</SectionTitle>
      <Card style={current ? { borderColor: c.danger } : undefined}>
        <Row>
          {protecting ? <ShieldCheck color={current ? c.danger : c.success} size={22} /> : <ShieldOff color={c.textMuted} size={22} />}
          <View style={{ flex: 1 }}>
            <T weight="600">
              {!guard
                ? 'Aucune application n’est limitée'
                : current
                  ? `Limitées jusqu’à ${formatClock(new Date(current.end))}`
                  : protecting
                    ? 'Protection active, applications accessibles'
                    : configured
                      ? 'Autorisations manquantes : rien n’est limité'
                      : 'Désactivé'}
            </T>
            <T size="sm" muted>
              {!guard
                ? 'Le blocage fonctionne dans l’application Android installée, pas dans Expo Go ni sur iPhone.'
                : current
                  ? current.title
                  : `${guardSettings?.apps.length ?? 0} application${(guardSettings?.apps.length ?? 0) > 1 ? 's' : ''} choisie${(guardSettings?.apps.length ?? 0) > 1 ? 's' : ''}`}
            </T>
          </View>
        </Row>
        <Button variant="secondary" label="Régler les distractions" onPress={() => router.push('/distractions')} />
      </Card>

      <SectionTitle>7 derniers jours</SectionTitle>
      <Card>
        {view.week.map((d) => (
          <Row key={d.day}>
            <T size="sm" muted style={{ width: 64, textTransform: 'capitalize' }}>
              {parseDayKey(d.day).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}
            </T>
            <View style={{ flex: 1 }}>
              <ProgressBar value={d.score == null ? null : d.score / 100} color={(d.score ?? 0) >= 80 ? c.success : c.accent} />
            </View>
            <T size="sm" weight="600" tabular style={{ width: 48, textAlign: 'right' }}>
              {dash(d.score, (n) => `${n} %`)}
            </T>
          </Row>
        ))}
      </Card>
      <List>
        <ListRow icon={ChartColumn} title="Statistiques" onPress={() => router.push('/stats')} />
        <ListRow icon={ListChecks} title="Objectifs et habitudes" onPress={() => router.push('/goals')} />
        <ListRow icon={Volume2} title="Voix et sons" onPress={() => router.push('/voice')} />
      </List>
    </Screen>
  );
}
