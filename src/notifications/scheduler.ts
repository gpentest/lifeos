import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { extendTask, loadAll, loadTask, postponeTask, setTaskStatus } from '@/data/store';
import { getLocal, setLocal } from '@/db/db';
import { useLive } from '@/db/live';
import { planNotifications, type PlannedNotification } from '@/domain/notifications';

// Android fixe son et vibration par canal : un canal par combinaison.
type Alert = Pick<PlannedNotification, 'sound' | 'vibrate'>;
const channelId = (a: Alert) => `rappels${a.sound ? '_son' : ''}${a.vibrate ? '_vibration' : ''}`;
const CHANNELS: (Alert & { name: string })[] = [
  { sound: true, vibrate: true, name: 'Rappels : son et vibration' },
  { sound: true, vibrate: false, name: 'Rappels : son seul' },
  { sound: false, vibrate: true, name: 'Rappels : vibration seule' },
  { sound: false, vibrate: false, name: 'Rappels silencieux' },
];
let channelsReady = false; // faux dans Expo Go, où la création de canal échoue : canal par défaut
const channelFor = (a: Alert) => (channelsReady ? channelId(a) : undefined);

const CATEGORY_START = 'lifeos_debut';
const CATEGORY_END = 'lifeos_fin';
// iOS n'accepte que 64 notifications en attente ; on garde de la place pour la fin de session et les reports.
const LIMIT = Platform.OS === 'ios' ? 58 : 200;

let initialized = false;
let suppressed = false; // pendant une session Deep Work

// Les notifications locales planifiées n'existent que sur iOS / Android.
const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

export async function initNotifications(): Promise<void> {
  if (initialized || !SUPPORTED) return;
  initialized = true;
  Notifications.setNotificationHandler({
    handleNotification: async (n) => ({
      shouldShowBanner: !suppressed,
      shouldShowList: !suppressed,
      shouldPlaySound: !suppressed && n.request.content.data?.sound === true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) {
    try {
      for (const ch of CHANNELS) {
        await Notifications.setNotificationChannelAsync(channelId(ch), {
          name: ch.name,
          // eslint-disable-next-line import/namespace -- AndroidImportance est réexporté par expo-notifications (faux positif)
          importance: Notifications.AndroidImportance.HIGH,
          sound: ch.sound ? 'default' : null,
          vibrationPattern: ch.vibrate ? [0, 250, 250, 250] : null,
          enableVibrate: ch.vibrate,
          showBadge: false,
        });
      }
      await Notifications.deleteNotificationChannelAsync('reminders'); // canal unique de la V1
      channelsReady = true;
    } catch (e) {
      console.warn('Canaux de notification non créés, canal par défaut utilisé :', e);
    }
  }
  try {
    // Les actions ouvrent l'app : c'est la seule façon fiable de les traiter quand elle était fermée.
    // Android affiche trois boutons au plus ; toucher la notification ouvre l'activité pour la replanifier.
    await Notifications.setNotificationCategoryAsync(CATEGORY_START, [
      { identifier: 'begin', buttonTitle: 'Commencer' },
      { identifier: 'snooze5', buttonTitle: '+5 min' },
      { identifier: 'snooze15', buttonTitle: '+15 min' },
      ...(Platform.OS === 'ios' ? [{ identifier: 'replan', buttonTitle: 'Replanifier' }] : []),
    ]);
    await Notifications.setNotificationCategoryAsync(CATEGORY_END, [
      { identifier: 'done', buttonTitle: 'Terminé' },
      { identifier: 'extend15', buttonTitle: 'Prolonger 15 min' },
      { identifier: 'replan', buttonTitle: 'Replanifier' },
    ]);
  } catch (e) {
    console.warn('Boutons de notification indisponibles :', e);
  }
}

/** À appeler une fois la navigation prête : traite les touchers, y compris celui qui a lancé l'app. */
export function useNotificationResponses(): void {
  useEffect(() => {
    if (!SUPPORTED) return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => void handleResponse(r));
    const last = Notifications.getLastNotificationResponse();
    if (last) void handleResponse(last);
    return () => sub.remove();
  }, []);
}

let lastHandled: string | null = null;

async function handleResponse(r: Notifications.NotificationResponse): Promise<void> {
  const { request, date } = r.notification;
  // La même réponse peut arriver deux fois (écouteur + réponse de lancement) ou être relue au démarrage suivant.
  const key = `${request.identifier}|${date}|${r.actionIdentifier}`;
  if (lastHandled === key) return;
  lastHandled = key;
  if ((await getLocal('lastNotificationResponse')) === key) return;
  await setLocal('lastNotificationResponse', key);
  Notifications.clearLastNotificationResponse();

  const { route, taskId } = request.content.data ?? {};
  const go = (to: unknown) => typeof to === 'string' && router.push(to as never);
  if (r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER || typeof taskId !== 'string') return void go(route);

  await Notifications.dismissNotificationAsync(request.identifier).catch(() => undefined);
  const task = await loadTask(taskId);
  if (!task) return void go('/(tabs)/planning');
  switch (r.actionIdentifier) {
    case 'begin':
      await setTaskStatus(task, 'in_progress');
      return void go(`/focus?taskId=${task.id}`);
    case 'done':
      if (task.status !== 'done') await setTaskStatus(task, 'done');
      // l'accueil demande ensuite la durée réelle, jamais supposée
      return void go(`/(tabs)?complete=${task.id}`);
    case 'snooze5':
    case 'snooze15': {
      const minutes = r.actionIdentifier === 'snooze5' ? 5 : 15;
      const moved = await postponeTask(task, minutes);
      // Un rendez-vous garde son horaire : on le rappelle simplement plus tard.
      if (!moved) await scheduleSnooze(task.id, task.title, minutes);
      return void go('/(tabs)/planning');
    }
    case 'extend15':
      await extendTask(task, 15);
      return void go('/(tabs)/planning');
    default:
      return void go(route);
  }
}

async function scheduleSnooze(taskId: string, title: string, minutes: number) {
  const alert = { sound: true, vibrate: true };
  await Notifications.scheduleNotificationAsync({
    identifier: `snooze:${taskId}`,
    content: {
      title: `Rappel : ${title}`,
      body: 'Horaire fixe : il n’a pas été déplacé.',
      sound: 'default',
      categoryIdentifier: CATEGORY_START,
      data: { route: `/task/${taskId}`, taskId, kind: 'snooze', sound: true },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + minutes * 60_000), channelId: channelFor(alert) },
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

/** Android 12+ : sans l'autorisation « Alarmes et rappels », un rappel peut arriver en retard. */
export async function needsExactAlarmPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    return !(await Notifications.getExactAlarmPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export async function requestExactAlarms(): Promise<void> {
  try {
    await Notifications.requestExactAlarmPermissionsAsync();
  } catch (e) {
    console.warn('[alarmes exactes]', e);
  }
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
      content: { title: 'Session terminée', body: title || 'Bravo, prends une vraie pause.', sound: 'default', data: { route: '/focus', kind: 'focus', sound: true } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: channelFor({ sound: true, vibrate: true }) },
    });
  } catch (e) {
    console.warn('[focus notification]', e);
  }
}

let running: Promise<number> | null = null;
let again = false; // des données ont changé pendant un calcul

/** Aligne les notifications planifiées sur les données actuelles. Renvoie le nombre de rappels à venir. */
export async function rescheduleAll(): Promise<number> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      let count: number;
      do {
        again = false;
        count = await alignSchedule();
      } while (again);
      return count;
    } finally {
      running = null;
    }
  })();
  return running;
}

async function alignSchedule(): Promise<number> {
  if ((await getPermissionStatus()) !== 'granted') return 0;
  const exact = !(await needsExactAlarmPermission());
  const plan = planNotifications({ now: Date.now(), ...(await loadAll()), limit: LIMIT });
  // La signature couvre tout le contenu : seul ce qui a changé est annulé puis replanifié.
  const wanted = new Map(plan.map((n) => [`rappel:${n.key}`, { n, sig: JSON.stringify([n.at, n.title, n.body, n.sound, n.vibrate, exact]) }]));
  for (const s of await Notifications.getAllScheduledNotificationsAsync()) {
    if (s.content.data?.kind !== 'reminder') continue;
    if (wanted.get(s.identifier)?.sig === s.content.data.sig) wanted.delete(s.identifier);
    else await Notifications.cancelScheduledNotificationAsync(s.identifier);
  }
  for (const [identifier, { n, sig }] of wanted) {
    if (n.at <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: n.title,
        body: n.body,
        sound: n.sound ? 'default' : false,
        ...(n.actions ? { categoryIdentifier: n.actions === 'start' ? CATEGORY_START : CATEGORY_END } : {}),
        data: { route: n.route, taskId: n.taskId, kind: 'reminder', sound: n.sound, sig },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(n.at), channelId: channelFor(n) },
    });
  }
  return plan.length;
}

/** À monter une fois : replanifie les rappels quand les données changent (regroupé sur 1 s) et au retour dans l'app. */
export function useNotificationSync(): void {
  const stamp = useLive(['tasks', 'habits', 'habit_logs', 'daily_reviews', 'profile'], async () => Date.now());
  useEffect(() => {
    if (stamp === undefined) return;
    const id = setTimeout(() => void rescheduleAll().catch((e) => console.warn('[rappels]', e)), 1000);
    return () => clearTimeout(id);
  }, [stamp]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void rescheduleAll().catch((e) => console.warn('[rappels]', e)));
    return () => sub.remove();
  }, []);
}
