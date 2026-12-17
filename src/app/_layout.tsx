import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { loadProfile } from '@/data/store';
import { getDb } from '@/db/db';
import { initNotifications, useNotificationSync } from '@/notifications/scheduler';
import { T } from '@/ui/components';
import { useTheme, useThemePref } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { c, dark } = useTheme();
  const setPref = useThemePref((s) => s.setPref);

  useEffect(() => {
    (async () => {
      try {
        await getDb();
        const p = await loadProfile();
        setPref(p.theme);
        void initNotifications();
        setReady(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        void SplashScreen.hideAsync();
      }
    })();
  }, [setPref]);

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

  return (
    <SafeAreaProvider>
      <NotificationSync />
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
          headerBackButtonDisplayMode: 'minimal',
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="task/[id]" options={{ title: 'Tâche', presentation: 'modal' }} />
        <Stack.Screen name="habit/[id]" options={{ title: 'Habitude', presentation: 'modal' }} />
        <Stack.Screen name="goal/[id]" options={{ title: 'Objectif' }} />
        <Stack.Screen name="project/[id]" options={{ title: 'Projet' }} />
        <Stack.Screen name="skill/[id]" options={{ title: 'Compétence' }} />
        <Stack.Screen name="focus" options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="review" options={{ title: 'Daily Review', presentation: 'modal' }} />
      </Stack>
    </SafeAreaProvider>
  );
}

function NotificationSync() {
  useNotificationSync();
  return null;
}
