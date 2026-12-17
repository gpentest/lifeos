import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { loadAll } from '@/data/store';
import { useLive } from '@/db/live';
import { planNotifications } from '@/domain/notifications';

const CHANNEL_ID = 'reminders';
/** Canal Android utilisé ; `undefined` = canal par défaut si la création a échoué (cas observé dans Expo Go). */
let CHANNEL: string | undefined;
let initialized = false;
let suppressed = false; // pendant une session Deep Work

// Les notifications locales planifiées n'existent que sur iOS / Android.
const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

export async function initNotifications(): Promise<void> {
  if (initialized || !SUPPORTED) return;
  initialized = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: !suppressed,
      shouldShowList: !suppressed,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  // Dans Expo Go, la création de canal échoue (erreur native) : on garde le canal par défaut.
  if (Platform.OS === 'android' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) {
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Rappels',
        // eslint-disable-next-line import/namespace -- AndroidImportance est réexporté par expo-notifications (faux positif)
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#4F46E5',
        enableVibrate: true,
        showBadge: false,
      });
      CHANNEL = CHANNEL_ID;
    } catch (e) {
      // Les rappels restent planifiés sur le canal par défaut de l'app.
      console.warn('Canal de notifications non créé, canal par défaut utilisé :', e);
    }
  }
  Notifications.addNotificationResponseReceivedListener((resp) => {
    const route = resp.notification.request.content.data?.route;
    if (typeof route === 'string') router.push(route as never);
  });
}

export async function getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (!SUPPORTED) return 'denied';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestPermission(): Promise<boolean> {
  if (!SUPPORTED) return false;
  const p = await Notifications.requestPermissionsAsync();
  if (p.granted) await rescheduleAll();
  return p.granted;
}

/** Coupe l'affichage des notifications de l'app (mode Deep Work). */
export function setSuppressed(v: boolean) {
  suppressed = v;
}

const FOCUS_END_ID = 'focus-end';

/** Prévient à la fin d'une session minutée, même si l'app est en arrière-plan. */
export async function scheduleFocusEnd(at: Date | null, title: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(FOCUS_END_ID);
    if (!at || at.getTime() <= Date.now() || (await getPermissionStatus()) !== 'granted') return;
    await Notifications.scheduleNotificationAsync({
      identifier: FOCUS_END_ID,
      content: { title: 'Session terminée', body: title || 'Bravo, prends une vraie pause.', data: { route: '/focus', kind: 'focus' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  } catch (e) {
    console.warn('[focus notification]', e);
  }
}

let running: Promise<number> | null = null;

/** Recalcule toutes les notifications planifiées à partir des données actuelles. Renvoie le nombre planifié. */
export async function rescheduleAll(): Promise<number> {
  if (running) return running;
  running = (async () => {
    try {
      if ((await getPermissionStatus()) !== 'granted') return 0;
      const data = await loadAll();
      const plan = planNotifications({ now: Date.now(), ...data });
      // on ne remplace que nos rappels planifiés, pas la notification de fin de session focus
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      for (const s of scheduled) if (s.content.data?.kind === 'reminder') await Notifications.cancelScheduledNotificationAsync(s.identifier);
      for (const n of plan) {
        await Notifications.scheduleNotificationAsync({
          content: { title: n.title, body: n.body, data: { route: n.route, kind: 'reminder' } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(n.at), channelId: CHANNEL },
        });
      }
      return plan.length;
    } finally {
      running = null;
    }
  })();
  return running;
}

/** À monter une fois : replanifie les rappels quand les données changent (regroupé sur 2 s). */
export function useNotificationSync(): void {
  const stamp = useLive(['tasks', 'habits', 'habit_logs', 'daily_reviews', 'profile'], async () => Date.now());
  useEffect(() => {
    if (stamp === undefined) return;
    const id = setTimeout(() => void rescheduleAll(), 2000);
    return () => clearTimeout(id);
  }, [stamp]);
}
