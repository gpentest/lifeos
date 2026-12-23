import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useAllData } from '@/data/store';
import { dayScore, periodSummary, weeklyInsights } from '@/domain/aggregate';
import { addDays, dayKeyOf, daysInRange, formatDuration, monthStart, parseDayKey, weekStart } from '@/domain/dates';
import { goalProgress } from '@/domain/goals';
import { focusByHour, minutesByCategory, productiveMinutes } from '@/domain/stats';
import { BarChart, BreakdownBars } from '@/ui/charts';
import { Card, EmptyState, Header, IconButton, ProgressBar, Row, Screen, Segmented, SectionTitle, Stat, T, pct } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

type Period = 'day' | 'week' | 'month';

export default function Stats() {
  const { c } = useTheme();
  const data = useAllData();
  const [period, setPeriod] = useState<Period>('week');
  const [offset, setOffset] = useState(0);
  const today = dayKeyOf(new Date());

  const range = useMemo(() => {
    if (period === 'day') {
      const d = addDays(today, offset);
      return { from: d, to: d, label: parseDayKey(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) };
    }
    if (period === 'week') {
      const from = addDays(weekStart(today), offset * 7);
      return { from, to: addDays(from, 6), label: `Semaine du ${parseDayKey(from).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` };
    }
    const m = parseDayKey(monthStart(today));
    m.setMonth(m.getMonth() + offset);
    const from = dayKeyOf(new Date(m.getFullYear(), m.getMonth(), 1, 12));
    const to = dayKeyOf(new Date(m.getFullYear(), m.getMonth() + 1, 0, 12));
    return { from, to, label: m.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) };
  }, [period, offset, today]);

  const view = useMemo(() => {
    if (!data) return null;
    const to = range.to > today ? today : range.to;
    const summary = periodSummary(data, range.from, range.to, today);
    const days = daysInRange(range.from, range.to);
    const prodBars = days.map((d) => {
      const m = productiveMinutes(minutesByCategory(data.tasks, data.focusSessions, d, d), data.categories);
      return {
        key: d,
        label: period === 'week' ? parseDayKey(d).toLocaleDateString('fr-FR', { weekday: 'narrow' }) : String(Number(d.slice(8))),
        detail: parseDayKey(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }),
        value: d > today ? null : m,
      };
    });
    const scoreBars = days.map((d) => ({
      key: d,
      label: period === 'week' ? parseDayKey(d).toLocaleDateString('fr-FR', { weekday: 'narrow' }) : String(Number(d.slice(8))),
      detail: parseDayKey(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }),
      value: d > today ? null : dayScore(data, d).score,
    }));
    // bilan de la dernière semaine complète, comparé à la précédente
    const lastWeek = addDays(weekStart(today), -7);
    const lw = periodSummary(data, lastWeek, addDays(lastWeek, 6), today);
    const pw = periodSummary(data, addDays(lastWeek, -7), addDays(lastWeek, -1), today);
    const insights = weeklyInsights(lw, pw);
    const since = addDays(today, -27);
    const recent = data.focusSessions.filter((s) => dayKeyOf(new Date(s.startedAt)) >= since);
    const hours = focusByHour(recent);
    return { summary, prodBars, scoreBars, lw, insights, hours, to };
  }, [data, range, period, today]);

  if (!data || !view) return <Screen>{null}</Screen>;
  const { summary } = view;
  const hasAny = summary.productiveMin > 0 || summary.tasks.total > 0 || summary.focusMin > 0 || summary.habitsTracked > 0;
  const bestHours = view.hours
    .map((m, h) => ({ h, m }))
    .filter((x) => x.m > 0)
    .sort((a, b) => b.m - a.m)
    .slice(0, 3);

  return (
    <Screen>
      <Header title="Statistiques" />
      <Segmented
        value={period}
        onChange={(p) => {
          setPeriod(p);
          setOffset(0);
        }}
        options={[
          { value: 'day', label: 'Jour' },
          { value: 'week', label: 'Semaine' },
          { value: 'month', label: 'Mois' },
        ]}
      />
      <Row style={{ justifyContent: 'space-between' }}>
        <IconButton icon={ChevronLeft} label="Période précédente" onPress={() => setOffset(offset - 1)} />
        <T weight="600">
          {range.label.charAt(0).toUpperCase() + range.label.slice(1)}
        </T>
        <IconButton icon={ChevronRight} label="Période suivante" onPress={() => offset < 0 && setOffset(offset + 1)} color={offset < 0 ? undefined : c.border} />
      </Row>

      {/* Bilan de la semaine (dernière semaine complète) */}
      {period === 'week' && offset === 0 && (view.lw.productiveMin > 0 || view.lw.tasks.total > 0) ? (
        <Card style={{ backgroundColor: c.accentSoft }}>
          <T weight="600">
            Bilan de la semaine dernière
          </T>
          <T size="sm">{formatDuration(view.lw.productiveMin)} productives</T>
          <T size="sm">{formatDuration(view.lw.learningMin)} d’apprentissage</T>
          <T size="sm">{view.lw.sportSessions} séance{view.lw.sportSessions > 1 ? 's' : ''} de sport</T>
          {view.lw.priorityTasks.rate != null ? <T size="sm">{pct(view.lw.priorityTasks.rate)} des tâches prioritaires terminées</T> : null}
          {view.lw.habitsTracked ? <T size="sm">{view.lw.habitsRegular} habitude{view.lw.habitsRegular > 1 ? 's' : ''} sur {view.lw.habitsTracked} suivie{view.lw.habitsRegular > 1 ? 's' : ''} régulièrement</T> : null}
          {view.insights.strengths.length ? (
            <>
              <T size="sm" weight="600" style={{ marginTop: space.sm }}>
                Points forts
              </T>
              {view.insights.strengths.map((s) => (
                <T key={s} size="sm">
                  {s}
                </T>
              ))}
            </>
          ) : null}
          {view.insights.improvements.length ? (
            <>
              <T size="sm" weight="600" style={{ marginTop: space.sm }}>
                À améliorer
              </T>
              {view.insights.improvements.map((s) => (
                <T key={s} size="sm">
                  {s}
                </T>
              ))}
            </>
          ) : null}
        </Card>
      ) : null}

      {!hasAny ? (
        <EmptyState title="Pas encore de données sur cette période" text="Les statistiques se construisent à partir de tes tâches terminées, sessions focus et habitudes." />
      ) : (
        <>
          <Card>
            <Row style={{ alignItems: 'flex-start' }}>
              <Stat label="Temps productif" value={formatDuration(summary.productiveMin)} />
              <Stat label="Concentration" value={formatDuration(summary.focusMin)} />
              <Stat label="Discipline moy." value={summary.avgScore == null ? '—' : `${summary.avgScore} %`} hint={summary.daysWithScore ? `${summary.daysWithScore} j mesurés` : undefined} />
            </Row>
            <Row style={{ alignItems: 'flex-start' }}>
              <Stat label="Tâches faites" value={pct(summary.tasks.rate)} hint={`${summary.tasks.done}/${summary.tasks.total}`} />
              <Stat label="Prioritaires" value={pct(summary.priorityTasks.rate)} hint={`${summary.priorityTasks.done}/${summary.priorityTasks.total}`} />
              <Stat label="Habitudes" value={summary.habitsTracked ? `${summary.habitsRegular}/${summary.habitsTracked}` : '—'} hint="régulières" />
            </Row>
          </Card>

          {period !== 'day' ? (
            <>
              <SectionTitle>Temps productif par jour</SectionTitle>
              <Card>
                <BarChart bars={view.prodBars} format={formatDuration} />
              </Card>
              <SectionTitle>Évolution de la discipline</SectionTitle>
              <Card>
                <BarChart bars={view.scoreBars.map((b) => ({ ...b, color: b.value == null ? undefined : b.value >= 80 ? c.success : b.value >= 50 ? c.warning : c.danger }))} format={(v) => `${v} %`} max={100} />
              </Card>
            </>
          ) : null}

          {summary.byCategory.length ? (
            <>
              <SectionTitle>Temps par catégorie</SectionTitle>
              <Card>
                <BreakdownBars items={summary.byCategory.map((b) => ({ key: b.categoryId ?? 'free', label: b.name, value: b.minutes, color: b.color }))} format={formatDuration} />
              </Card>
            </>
          ) : null}
        </>
      )}

      {bestHours.length ? (
        <>
          <SectionTitle>Périodes de productivité (28 jours)</SectionTitle>
          <Card>
            <BarChart
              height={90}
              bars={view.hours.slice(6, 24).map((m, i) => ({ key: String(i + 6), label: i % 3 === 0 ? `${i + 6}h` : '', detail: `${i + 6} h – ${i + 7} h`, value: m || null }))}
              format={formatDuration}
            />
            <T size="sm" muted>
              Tes créneaux les plus concentrés : {bestHours.map((b) => `${b.h} h`).join(', ')}. Place-y tes tâches les plus exigeantes.
            </T>
          </Card>
        </>
      ) : null}

      {data.goals.filter((g) => g.status === 'active').length ? (
        <>
          <SectionTitle>Progression des objectifs</SectionTitle>
          <Card>
            {data.goals
              .filter((g) => g.status === 'active')
              .map((g) => {
                const p = goalProgress(g, data.milestones, data.tasks);
                return (
                  <View key={g.id} style={{ gap: 4 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T size="sm" style={{ flex: 1 }} numberOfLines={1}>
                        {g.title}
                      </T>
                      <T size="sm" weight="600">
                        {pct(p.value)}
                      </T>
                    </Row>
                    <ProgressBar value={p.value} />
                  </View>
                );
              })}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
