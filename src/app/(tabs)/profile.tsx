import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Award, ChartColumn, Download, LogOut, RefreshCw, ShieldCheck, Target, Trash2, Volume2 } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Platform, View } from 'react-native';

import { saveProfile, useAllData } from '@/data/store';
import { exportAll, pendingSyncCount, setLocal, wipeLocalData } from '@/db/db';
import { useLive } from '@/db/live';
import { progression, type AllData } from '@/domain/aggregate';
import { dayKeyOf } from '@/domain/dates';
import type { Profile } from '@/domain/types';
import { getPermissionStatus, needsExactAlarmPermission, requestExactAlarms, requestPermission, rescheduleAll } from '@/notifications/scheduler';
import { deleteAccount, signOutAndWipe, syncNow, useSyncStatus } from '@/sync/engine';
import { isSupabaseConfigured, useAuth } from '@/sync/supabase';
import { Button, Card, Chip, Field, Header, List, ListRow, ProgressBar, Row, Screen, SectionTitle, T, TextLink } from '@/ui/components';
import { space, useTheme, useThemePref } from '@/ui/theme';

const HM = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export default function ProfileScreen() {
  const data = useAllData();
  const [resetKey, setResetKey] = useState(0);
  if (!data) return <Screen>{null}</Screen>;
  // la clé force la réinitialisation du formulaire après un effacement des données
  return <ProfileForm key={resetKey} data={data} onWiped={() => setResetKey((k) => k + 1)} />;
}

function ProfileForm({ data, onWiped }: { data: AllData; onWiped: () => void }) {
  const { c } = useTheme();
  const pending = useLive(['sync_outbox'], pendingSyncCount);
  const setThemePref = useThemePref((s) => s.setPref);
  const [form, setForm] = useState<Profile>(data.profile);
  const [perm, setPerm] = useState<'granted' | 'denied' | 'undetermined' | null>(null);
  const [scheduled, setScheduled] = useState<number | null>(null);
  const [inexact, setInexact] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const refresh = () => {
      void getPermissionStatus().then(setPerm);
      void needsExactAlarmPermission().then(setInexact);
    };
    refresh();
    // l'autorisation se change dans les réglages du téléphone : on relit au retour
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh());
    return () => sub.remove();
  }, []);

  const prog = useMemo(() => progression(data, dayKeyOf(new Date())), [data]);

  const errors = {
    wake: !HM.test(form.wakeTime) ? 'HH:MM' : null,
    sleep: !HM.test(form.sleepTime) ? 'HH:MM' : null,
    quietStart: form.quietStart && !HM.test(form.quietStart) ? 'HH:MM' : null,
    quietEnd: form.quietEnd && !HM.test(form.quietEnd) ? 'HH:MM' : null,
    max: !(form.maxNotifsPerDay >= 0 && form.maxNotifsPerDay <= 50) ? '0 à 50' : null,
    buffer: !(form.defaultBufferMin >= 0 && form.defaultBufferMin <= 60) ? '0 à 60' : null,
  };
  const valid = Object.values(errors).every((e) => !e);
  const dirty = JSON.stringify(form) !== JSON.stringify(data.profile);

  const save = async () => {
    if (!valid) return;
    await saveProfile(form);
    setThemePref(form.theme);
    if (perm === 'granted') setScheduled(await rescheduleAll());
  };

  const doExport = async () => {
    setBusy(true);
    try {
      const json = JSON.stringify({ exportedAt: new Date().toISOString(), app: 'LIFEOS', data: await exportAll() }, null, 2);
      const file = new File(Paths.cache, `lifeos-export-${dayKeyOf(new Date())}.json`);
      if (file.exists) file.delete();
      file.create();
      await file.write(json);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Exporter mes données LIFEOS' });
      else Alert.alert('Export prêt', file.uri);
    } catch (e) {
      Alert.alert('Export impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const wipe = () =>
    Alert.alert('Effacer toutes les données de cet appareil ?', 'Tâches, habitudes, objectifs, sessions et réglages seront supprimés. Exporte-les d’abord si tu veux les garder.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Tout effacer', style: 'destructive', onPress: () => void wipeLocalData().then(onWiped) },
    ]);

  const earned = prog.badges.filter((b) => b.earned);
  // obtenus d'abord, puis les plus proches
  const badges = [...prog.badges].sort((a, b) => Number(b.earned) - Number(a.earned) || b.progress - a.progress);
  const [allBadges, setAllBadges] = useState(false);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setForm({ ...form, [k]: v });

  return (
    <Screen>
      <Header title="Profil" />
      {/* Progression */}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T size="xl" weight="700">
            Niveau {prog.level.level}
          </T>
          <T muted tabular>
            {prog.level.totalXp} XP
          </T>
        </Row>
        <ProgressBar value={prog.level.progress} height={8} />
        <T size="xs" muted>
          {prog.level.nextLevelXp - prog.level.totalXp} XP avant le niveau {prog.level.level + 1}. L’XP récompense la régularité, les priorités tenues, les bilans et le repos, pas seulement les heures.
        </T>
      </Card>

      <List>
        <ListRow icon={Target} title="Objectifs et habitudes" onPress={() => router.push('/goals')} />
        <ListRow icon={ChartColumn} title="Statistiques" onPress={() => router.push('/stats')} />
        <ListRow icon={Volume2} title="Voix et sons" onPress={() => router.push('/voice')} />
        <ListRow icon={ShieldCheck} title="Distractions" onPress={() => router.push('/distractions')} />
      </List>

      <SectionTitle right={badges.length > 3 ? <TextLink label={allBadges ? 'Réduire' : 'Tout voir'} onPress={() => setAllBadges(!allBadges)} /> : undefined}>
        Badges, {earned.length} sur {prog.badges.length}
      </SectionTitle>
      <Card style={{ gap: space.lg }}>
        {(allBadges ? badges : badges.slice(0, 3)).map((b) => (
          <View key={b.code} style={{ gap: 4, opacity: b.earned ? 1 : 0.75 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={space.sm} style={{ flex: 1 }}>
                {b.earned ? <Award size={18} color={c.warning} /> : null}
                <T weight="600">{b.title}</T>
              </Row>
              <T size="xs" muted>
                {b.progressLabel}
              </T>
            </Row>
            <T size="xs" muted>
              {b.description}
            </T>
            {!b.earned ? <ProgressBar value={b.progress} height={4} /> : null}
          </View>
        ))}
      </Card>

      {/* Réglages */}
      <SectionTitle>Mon rythme</SectionTitle>
      <Card>
        <Field label="Prénom" value={form.displayName} onChangeText={(v) => set('displayName', v)} />
        <Row>
          <View style={{ flex: 1 }}>
            <Field label="Réveil" value={form.wakeTime} onChangeText={(v) => set('wakeTime', v)} error={errors.wake} keyboardType="numbers-and-punctuation" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Coucher" value={form.sleepTime} onChangeText={(v) => set('sleepTime', v)} error={errors.sleep} keyboardType="numbers-and-punctuation" />
          </View>
        </Row>
        <Field
          label="Marge entre deux activités (min)"
          value={String(form.defaultBufferMin)}
          onChangeText={(v) => set('defaultBufferMin', Number(v) || 0)}
          keyboardType="number-pad"
          error={errors.buffer}
        />
      </Card>

      <SectionTitle>Notifications</SectionTitle>
      <Card>
        {Platform.OS === 'web' ? (
          <T size="sm" muted>
            Les rappels sont disponibles dans l’app iOS / Android, pas dans la version web.
          </T>
        ) : perm === 'granted' ? (
          <T size="sm" muted>
            Autorisées{scheduled != null ? ` · ${scheduled} rappel${scheduled > 1 ? 's' : ''} planifié${scheduled > 1 ? 's' : ''} à venir` : ''}.
          </T>
        ) : perm === 'denied' ? (
          <T size="sm" color={c.warning}>
            Refusées : active-les dans les réglages du téléphone pour recevoir les rappels.
          </T>
        ) : (
          <Button small label="Autoriser les rappels" onPress={() => void requestPermission().then(async (ok) => { setPerm(ok ? 'granted' : 'denied'); if (ok) setScheduled(await rescheduleAll()); })} />
        )}
        {perm === 'granted' && inexact ? (
          <>
            <T size="sm" color={c.warning}>
              Android peut retarder tes rappels. Autorise « Alarmes et rappels » pour qu’ils arrivent à l’heure exacte.
            </T>
            <Button small variant="secondary" label="Autoriser les alarmes exactes" onPress={() => void requestExactAlarms()} />
          </>
        ) : null}
        <T size="sm" muted>
          Les réglages ci-dessous concernent les invitations automatiques (préparation du matin, bilan du soir). Les rappels que tu choisis sonnent toujours à l’heure prévue.
        </T>
        <Row>
          <View style={{ flex: 1 }}>
            <Field label="Silence à partir de" value={form.quietStart ?? ''} onChangeText={(v) => set('quietStart', v || null)} error={errors.quietStart} placeholder="22:30" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="jusqu’à" value={form.quietEnd ?? ''} onChangeText={(v) => set('quietEnd', v || null)} error={errors.quietEnd} placeholder="07:00" />
          </View>
        </Row>
        <Field label="Maximum par jour" value={String(form.maxNotifsPerDay)} onChangeText={(v) => set('maxNotifsPerDay', Number(v) || 0)} keyboardType="number-pad" error={errors.max} />
      </Card>

      <SectionTitle>Apparence</SectionTitle>
      <Row gap={space.sm}>
        {(['system', 'light', 'dark'] as const).map((t) => (
          <Chip key={t} label={{ system: 'Système', light: 'Clair', dark: 'Sombre' }[t]} selected={form.theme === t} onPress={() => set('theme', t)} />
        ))}
      </Row>

      {dirty ? <Button label="Enregistrer les réglages" disabled={!valid} onPress={() => void save()} /> : null}

      <AccountSection pending={pending ?? 0} />

      <SectionTitle>Mes données</SectionTitle>
      <Card>
        <T size="sm" muted>
          Tes données sont stockées sur cet appareil et fonctionnent hors ligne.
        </T>
        <Button variant="secondary" icon={Download} label="Exporter mes données (JSON)" loading={busy} onPress={() => void doExport()} />
        <Button variant="danger" icon={Trash2} label="Effacer les données de l’appareil" onPress={wipe} />
      </Card>
    </Screen>
  );
}

function AccountSection({ pending }: { pending: number }) {
  const { c } = useTheme();
  const session = useAuth((s) => s.session);
  const sync = useSyncStatus();
  const [busy, setBusy] = useState<string | null>(null);

  if (!isSupabaseConfigured) {
    return (
      <>
        <SectionTitle>Compte</SectionTitle>
        <Card>
          <T size="sm" muted>
            Synchronisation non configurée sur cette version : les données restent sur cet appareil.
          </T>
        </Card>
      </>
    );
  }

  if (!session) {
    return (
      <>
        <SectionTitle>Compte</SectionTitle>
        <Card>
          <T size="sm" muted>
            Mode hors ligne : tes données ne sont ni sauvegardées ni synchronisées.
            {pending ? ` ${pending} modification${pending > 1 ? 's' : ''} seront envoyées à la connexion.` : ''}
          </T>
          <Button label="Se connecter ou créer un compte" onPress={() => void setLocal('offlineMode', null)} />
        </Card>
      </>
    );
  }

  const status =
    sync.state === 'syncing'
      ? 'Synchronisation en cours…'
      : sync.state === 'offline'
        ? 'Hors ligne : la synchronisation reprendra au retour du réseau.'
        : sync.state === 'error'
          ? `Erreur de synchronisation : ${sync.error}`
          : sync.lastSyncAt
            ? `Synchronisé ${relative(sync.lastSyncAt)}.`
            : 'Pas encore synchronisé.';

  const signOut = async () => {
    setBusy('signout');
    const r = await signOutAndWipe(false);
    setBusy(null);
    if (!r.ok) {
      Alert.alert(
        'Modifications non envoyées',
        `${r.unsent} modification${r.unsent > 1 ? 's' : ''} n’${r.unsent > 1 ? 'ont' : 'a'} pas pu être envoyée${r.unsent > 1 ? 's' : ''} (pas de réseau ?). Si tu te déconnectes maintenant, elles seront perdues.`,
        [
          { text: 'Annuler', style: 'cancel' },
          { text: 'Se déconnecter quand même', style: 'destructive', onPress: () => void signOutAndWipe(true) },
        ],
      );
    }
  };

  const removeAccount = () =>
    Alert.alert(
      'Supprimer définitivement ton compte ?',
      'Toutes tes données seront effacées du serveur et de cet appareil. Cette action est irréversible. Exporte tes données avant si tu veux les garder.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer mon compte',
          style: 'destructive',
          onPress: () => {
            setBusy('delete');
            deleteAccount()
              .catch((e: unknown) => Alert.alert('Suppression impossible', e instanceof Error ? e.message : String(e)))
              .finally(() => setBusy(null));
          },
        },
      ],
    );

  return (
    <>
      <SectionTitle>Compte et synchronisation</SectionTitle>
      <Card>
        <T weight="600">{session.user.email}</T>
        <T size="sm" muted color={sync.state === 'error' ? c.danger : undefined}>
          {status}
          {pending ? ` ${pending} modification${pending > 1 ? 's' : ''} en attente.` : ''}
        </T>
        {sync.rejected.length ? (
          <T size="xs" color={c.warning}>
            {sync.rejected.length} élément{sync.rejected.length > 1 ? 's' : ''} refusé{sync.rejected.length > 1 ? 's' : ''} par le serveur (données invalides) : {sync.rejected[0].message}
          </T>
        ) : null}
        <Button small variant="secondary" icon={RefreshCw} label="Synchroniser maintenant" loading={sync.state === 'syncing'} onPress={() => void syncNow()} />
        <Button small variant="secondary" icon={LogOut} label="Se déconnecter" loading={busy === 'signout'} onPress={() => void signOut()} />
        <Button small variant="danger" label="Supprimer mon compte" loading={busy === 'delete'} onPress={removeAccount} />
      </Card>
    </>
  );
}

function relative(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `il y a ${h} h` : `le ${new Date(iso).toLocaleDateString('fr-FR')}`;
}
