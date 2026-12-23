import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Modal, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ensureOccurrences, loadProfile } from '@/data/store';
import { getDb, getLocal } from '@/db/db';
import { useLive } from '@/db/live';
import { initNotifications, useNotificationResponses, useNotificationSync } from '@/notifications/scheduler';
import { useAssistantServices } from '@/services/assistantServices';
import { linkDeviceToAccount, resetDeviceForAccount, useAutoSync } from '@/sync/engine';
import { isSupabaseConfigured, startAuth, supabase, useAuth } from '@/sync/supabase';
import { Button, T } from '@/ui/components';
import { family, space, useTheme, useThemePref } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [dbReady, setDbReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { c, dark } = useTheme();
  const setPref = useThemePref((s) => s.setPref);
  const auth = useAuth();
  const [fontsLoaded, fontError] = useFonts({ Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold });

  useEffect(() => {
    (async () => {
      try {
        await getDb();
        await ensureOccurrences();
        const p = await loadProfile();
        setPref(p.theme);
        startAuth();
        void initNotifications();
        setDbReady(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [setPref]);

  const offlineMode = useLive(['local_kv'], () => getLocal('offlineMode'), [dbReady]);
  const ready = dbReady && auth.ready && offlineMode !== undefined && (fontsLoaded || !!fontError);

  useEffect(() => {
    if (ready || error) void SplashScreen.hideAsync();
  }, [ready, error]);

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: c.bg }}>
        <T weight="700">Impossible d’ouvrir la base locale</T>
        <T muted center>
          {error}
        </T>
      </View>
    );
  }
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.bg }} />;

  // Sans backend configuré, l'app fonctionne en local uniquement.
  const canUseApp = !isSupabaseConfigured || !!auth.session || offlineMode === '1';

  return (
    <SafeAreaProvider>
      <NotificationSync />
      {auth.session ? <AccountLinker userId={auth.session.user.id} /> : null}
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.text,
          headerTitleStyle: { fontFamily: family['600'] },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
          headerBackButtonDisplayMode: 'minimal',
        }}>
        <Stack.Protected guard={canUseApp}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="task/[id]" options={{ title: 'Tâche', presentation: 'modal' }} />
          <Stack.Screen name="habit/[id]" options={{ title: 'Habitude', presentation: 'modal' }} />
          <Stack.Screen name="voice" options={{ title: '' }} />
          <Stack.Screen name="distractions" options={{ title: '' }} />
          <Stack.Screen name="goals" options={{ title: '' }} />
          <Stack.Screen name="stats" options={{ title: '' }} />
          <Stack.Screen name="goal/[id]" options={{ title: 'Objectif' }} />
          <Stack.Screen name="project/[id]" options={{ title: 'Projet' }} />
          <Stack.Screen name="skill/[id]" options={{ title: 'Compétence' }} />
          <Stack.Screen name="focus" options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }} />
          <Stack.Screen name="review" options={{ title: 'Daily Review', presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Protected guard={!canUseApp}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          <Stack.Screen name="sign-up" options={{ headerShown: false }} />
          <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Screen name="reset-password" options={{ headerShown: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}

function NotificationSync() {
  useNotificationSync();
  useNotificationResponses();
  useOccurrences();
  useAssistantServices();
  useAutoSync();
  return null;
}

/** Prolonge les événements récurrents : au retour dans l'app et quand une série arrive (saisie ou synchronisation). */
function useOccurrences() {
  const stamp = useLive(['event_series'], async () => Date.now());
  useEffect(() => {
    if (stamp !== undefined) void ensureOccurrences().catch((e) => console.warn('[récurrence]', e));
  }, [stamp]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void ensureOccurrences().catch((e) => console.warn('[récurrence]', e)));
    return () => sub.remove();
  }, []);
}

/** Associe l'appareil au compte connecté ; si l'appareil contient les données d'un autre compte, demande quoi faire. */
function AccountLinker({ userId }: { userId: string }) {
  const { c } = useTheme();
  const [conflict, setConflict] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    linkDeviceToAccount(userId)
      .then((r) => setConflict(r === 'other-account'))
      .catch((e: unknown) => setLinkError(e instanceof Error ? e.message : String(e)));
  }, [userId]);

  return (
    <Modal visible={conflict || !!linkError} transparent animationType="fade">
      <View style={{ flex: 1, backgroundColor: '#000a', justifyContent: 'center', padding: space.xl }}>
        <View style={{ backgroundColor: c.surface, borderRadius: 16, padding: space.xl, gap: space.md }}>
          {conflict ? (
            <>
              <T weight="700" size="lg">
                Données d’un autre compte
              </T>
              <T muted>
                Cet appareil contient les données d’un autre compte LIFEOS. Pour éviter de les mélanger, efface-les (elles restent sur l’autre compte si elles ont été synchronisées) ou déconnecte-toi.
              </T>
              <Button variant="danger" label="Effacer cet appareil et continuer" onPress={() => void resetDeviceForAccount(userId).then(() => setConflict(false))} />
              <Button variant="secondary" label="Se déconnecter" onPress={() => void supabase?.auth.signOut().then(() => setConflict(false))} />
            </>
          ) : (
            <>
              <T weight="700" size="lg">
                Connexion au serveur impossible
              </T>
              <T muted>{linkError}</T>
              <T muted size="sm">
                Tu peux continuer : tes données restent sur l’appareil et seront synchronisées plus tard.
              </T>
              <Button
                label="Réessayer"
                onPress={() => {
                  setLinkError(null);
                  linkDeviceToAccount(userId)
                    .then((r) => setConflict(r === 'other-account'))
                    .catch((e: unknown) => setLinkError(e instanceof Error ? e.message : String(e)));
                }}
              />
              <Button variant="ghost" label="Continuer hors ligne" onPress={() => setLinkError(null)} />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}
