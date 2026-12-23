import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { guard, type InstalledApp } from '../../modules/lifeos-guard';

import { useAllData } from '@/data/store';
import { useLive } from '@/db/live';
import type { AllData } from '@/domain/aggregate';
import { formatClock, formatDuration } from '@/domain/dates';
import { fold } from '@/domain/parseEvent';
import { defaultCategoryIds, lockState, loosens, UNLOCK_DELAY_MIN, type GuardMode, type GuardSettings } from '@/domain/restrictions';
import { useNow } from '@/features/day';
import { loadGuard, saveGuard, useGuardStatus } from '@/services/assistantServices';
import { Button, Card, CheckCircle, Chip, Choices, Field, Header, Row, Screen, SectionTitle, T, Toggle } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const LIMITS = [0, 15, 30, 45, 60, 90, 120].map((m) => ({ value: m, label: m ? formatDuration(m) : 'Aucune' }));
const MODES: { value: GuardMode; label: string; hint: string }[] = [
  { value: 'flexible', label: 'Flexible', hint: 'L’écran de rappel propose de continuer 5 minutes.' },
  { value: 'discipline', label: 'Discipline', hint: 'Pas de prolongation depuis l’écran de rappel. Tu peux changer tes règles ici à tout moment.' },
  { value: 'strict', label: 'Renforcée', hint: `Assouplir une règle demande ${UNLOCK_DELAY_MIN} minutes de réflexion. Tu peux toujours revenir en arrière.` },
];

export default function Distractions() {
  const data = useAllData();
  const settings = useLive(['local_kv'], loadGuard);
  if (!data || !settings) return <Screen>{null}</Screen>;
  return <DistractionsForm data={data} s={settings} />;
}

function DistractionsForm({ data, s }: { data: AllData; s: GuardSettings }) {
  const { c } = useTheme();
  const status = useGuardStatus();
  const now = useNow(5_000).getTime();
  const [apps, setApps] = useState<InstalledApp[] | null>(null);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [alternative, setAlternative] = useState(s.alternative);
  const usageAccess = !!status?.usageAccess;

  useEffect(() => {
    void guard?.getInstalledApps().then(setApps).catch(() => setApps([]));
  }, []);
  useEffect(() => {
    if (usageAccess) void guard?.getUsageToday().then(setUsage).catch(() => undefined);
  }, [usageAccess]);

  const defaults = useMemo(() => defaultCategoryIds(data), [data]);
  const categories = s.categoryIds ?? defaults;
  const lock = lockState(s, now);
  const allowed = usageAccess && !!status?.overlay;

  const update = (changes: Partial<GuardSettings>) => {
    const next = { ...s, ...changes };
    if (loosens(s, next, defaults) && lockState(s, Date.now()) !== 'open') {
      if (lock === 'waiting') {
        Alert.alert('Encore un peu de patience', `Tu pourras modifier tes règles à partir de ${formatClock(new Date(s.unlockAt!))}.`);
        return;
      }
      Alert.alert('Discipline renforcée', `Tu as choisi de te protéger des changements impulsifs. Demander l’accès ? Tes règles seront modifiables dans ${UNLOCK_DELAY_MIN} minutes.`, [
        { text: 'Garder mes règles', style: 'cancel' },
        { text: 'Demander', onPress: () => void saveGuard({ ...s, unlockAt: Date.now() + UNLOCK_DELAY_MIN * 60_000 }) },
      ]);
      return;
    }
    void saveGuard(next);
  };
  const chooseMode = (mode: GuardMode) => {
    if (mode !== 'strict' || s.mode === 'strict') return update({ mode, ...(mode === 'strict' ? {} : { commitUntil: null, unlockAt: null }) });
    Alert.alert('Activer la discipline renforcée ?', `Pour désactiver ou assouplir une règle, il faudra attendre ${UNLOCK_DELAY_MIN} minutes. Les appels, les SMS et les réglages du téléphone restent toujours accessibles.`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Activer', onPress: () => update({ mode: 'strict', unlockAt: null, commitUntil: null }) },
    ]);
  };
  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  if (!guard) {
    return (
      <Screen>
        <Header title="Distractions" />
        <Card style={{ borderColor: c.warning }}>
          <T weight="600">Il faut l’application Android installée</T>
          <T size="sm">
            Limiter TikTok, Instagram ou d’autres applications demande un composant Android qui n’existe pas dans Expo Go. Cet écran affichera tes applications dès que LIFEOS sera installé avec son propre fichier APK.
          </T>
          <T size="sm" muted>
            Sur iPhone, Apple exige une autorisation spéciale : la fonction n’y est pas disponible.
          </T>
        </Card>
      </Screen>
    );
  }

  const shown = (apps ?? [])
    .filter((a) => !query || fold(a.label).includes(fold(query)))
    .sort((a, b) => Number(s.apps.includes(b.packageName)) - Number(s.apps.includes(a.packageName)) || (usage[b.packageName] ?? 0) - (usage[a.packageName] ?? 0));
  const total = s.apps.reduce((n, p) => n + (usage[p] ?? 0), 0) / 60_000;

  return (
    <Screen>
      <Header title="Distractions" />
      {status && !allowed ? (
        <Card style={{ borderColor: c.warning }}>
          <T weight="600">Deux autorisations sont nécessaires</T>
          <T size="sm" muted>
            LIFEOS regarde seulement quelle application est ouverte et combien de temps. Ces informations restent sur ton téléphone.
          </T>
          {!status.usageAccess ? <Button small label="1. Accès aux données d’utilisation" onPress={() => void guard?.openSettings('usageAccess')} /> : null}
          {!status.overlay ? <Button small label="2. Affichage par-dessus les autres applis" onPress={() => void guard?.openSettings('overlay')} /> : null}
          <T size="xs" muted>
            Si Android grise l’autorisation : Réglages, Applications, LIFEOS, menu ⋮, puis « Autoriser les paramètres restreints ».
          </T>
        </Card>
      ) : null}
      {status && !status.exactAlarms ? (
        <Card style={{ borderColor: c.warning }}>
          <T size="sm">Autorise « Alarmes et rappels » pour que les limites démarrent à l’heure, même app fermée.</T>
          <Button small variant="secondary" label="Autoriser" onPress={() => void guard?.openSettings('exactAlarms')} />
        </Card>
      ) : null}
      {status?.lastError ? (
        <T size="xs" color={c.warning}>
          Dernière erreur du téléphone : {status.lastError}
        </T>
      ) : null}

      <Card>
        <Toggle
          label="Limiter mes distractions"
          hint={!allowed ? 'Accorde d’abord les autorisations' : !s.apps.length ? 'Choisis d’abord des applications' : undefined}
          value={s.enabled}
          disabled={!s.enabled && (!allowed || !s.apps.length)}
          onChange={(enabled) => update({ enabled })}
        />
        {lock === 'waiting' ? (
          <T size="sm" color={c.warning}>
            Règles modifiables à partir de {formatClock(new Date(s.unlockAt!))}
          </T>
        ) : s.mode === 'strict' && s.enabled && lock === 'open' ? (
          <T size="sm" color={c.success}>
            Tes règles sont modifiables en ce moment.
          </T>
        ) : null}
        {usageAccess && s.apps.length ? (
          <T size="sm" muted>
            {formatDuration(total)} passées aujourd’hui sur les applications choisies
          </T>
        ) : null}
      </Card>

      <SectionTitle>Mode</SectionTitle>
      <Choices options={MODES} value={s.mode} onChange={chooseMode} />
      <T size="sm" muted>
        {MODES.find((m) => m.value === s.mode)!.hint}
      </T>
      {s.mode === 'strict' ? (
        <View style={{ gap: space.sm }}>
          <T size="sm">{s.commitUntil && s.commitUntil > now ? `Engagement jusqu’au ${new Date(s.commitUntil).toLocaleDateString('fr-FR')}` : 'M’engager pendant'}</T>
          <Row gap={space.sm}>
            {[7, 14, 30].map((d) => (
              <Chip key={d} label={`${d} jours`} onPress={() => update({ commitUntil: Date.now() + d * 86_400_000 })} />
            ))}
          </Row>
        </View>
      ) : null}

      <SectionTitle>Applications ({s.apps.length})</SectionTitle>
      <Card>
        <Field label="Rechercher" value={query} onChangeText={setQuery} placeholder="TikTok, Instagram…" autoCapitalize="none" />
        {apps === null ? <T muted>Lecture des applications…</T> : null}
        {shown.map((a) => {
          const on = s.apps.includes(a.packageName);
          const min = (usage[a.packageName] ?? 0) / 60_000;
          return (
            <Row key={a.packageName} style={{ minHeight: 44 }}>
              {a.icon ? <Image source={a.icon} style={{ width: 36, height: 36 }} /> : <View style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: c.surfaceMuted }} />}
              <View style={{ flex: 1 }}>
                <T numberOfLines={1}>{a.label}</T>
                {min >= 1 ? (
                  <T size="xs" muted>
                    {formatDuration(min)} aujourd’hui
                  </T>
                ) : null}
              </View>
              <CheckCircle checked={on} color={c.danger} label={on ? `Ne plus limiter ${a.label}` : `Limiter ${a.label}`} onToggle={() => update({ apps: toggleIn(s.apps, a.packageName) })} />
            </Row>
          );
        })}
        <T size="xs" muted>
          Le téléphone, les SMS et les réglages n’apparaissent pas : ils ne sont jamais limités. Si tu choisis une messagerie comme WhatsApp, ses appels seront aussi cachés pendant les périodes limitées.
        </T>
      </Card>

      <SectionTitle>Limiter pendant</SectionTitle>
      <Card>
        <Toggle label="Les sessions de concentration" value={s.duringFocus} onChange={(duringFocus) => update({ duringFocus })} />
        <Toggle label="Le sommeil" hint={`De ${data.profile.sleepTime} à ${data.profile.wakeTime}`} value={s.duringSleep} onChange={(duringSleep) => update({ duringSleep })} />
        <T size="sm" muted>
          Et les événements de ces catégories :
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {data.categories.map((cat) => (
            <Chip key={cat.id} label={cat.name} color={cat.color} selected={categories.includes(cat.id)} onPress={() => update({ categoryIds: toggleIn(categories, cat.id) })} />
          ))}
        </View>
      </Card>

      <SectionTitle>Limite totale par jour</SectionTitle>
      <Choices options={LIMITS} value={s.dailyTotalMin} onChange={(dailyTotalMin) => update({ dailyTotalMin })} />
      <SectionTitle>Limite par application et par jour</SectionTitle>
      <Choices options={LIMITS} value={s.dailyPerAppMin} onChange={(dailyPerAppMin) => update({ dailyPerAppMin })} />
      <T size="xs" muted>
        Un rappel arrive 5 minutes avant la fin de ton temps libre.
      </T>

      <Field label="Que faire à la place ?" value={alternative} onChangeText={setAlternative} onEndEditing={() => update({ alternative: alternative.trim() })} />
      <T size="xs" muted>
        Cette protection t’aide, elle n’est pas infranchissable : retirer ses autorisations dans Android ou forcer l’arrêt de LIFEOS la désactive.
      </T>
    </Screen>
  );
}
