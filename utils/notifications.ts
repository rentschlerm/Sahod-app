import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import {
  allocate,
  currentCutoff,
  cutoffTotal,
  formatDate,
  formatPeso,
  pendingCount,
  upcomingCutoffs,
} from '../lib/finance';
import { useFinanceStore } from '../store/useFinanceStore';

const CHANNEL_ID = 'payday';
/** How many future paydays to keep scheduled. Re-synced every time the app opens. */
const LOOKAHEAD = 6;
/** Payday reminders use this prefix so a re-sync never cancels anything else (like a test). */
const REMINDER_PREFIX = 'sahod-reminder-';
const TEST_PREFIX = 'sahod-test-';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function setupChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Payday reminders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#0F766E',
      sound: 'default',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
}

export type PermissionState = 'granted' | 'undetermined' | 'blocked';

export async function getPermissionState(): Promise<PermissionState> {
  const p = await Notifications.getPermissionsAsync();
  if (p.status === 'granted') return 'granted';
  return p.canAskAgain ? 'undetermined' : 'blocked';
}

export async function hasPermission(): Promise<boolean> {
  return (await getPermissionState()) === 'granted';
}

/** Asks for permission if possible. Returns the resulting state. */
export async function requestPermission(): Promise<PermissionState> {
  // Android 13+ only shows the prompt once a channel exists.
  await setupChannel();
  const state = await getPermissionState();
  if (state !== 'undetermined') return state;
  await Notifications.requestPermissionsAsync();
  return getPermissionState();
}

export const openPhoneSettings = () => Linking.openSettings();

function at(date: Date, hour: number): Date {
  const d = new Date(date);
  d.setHours(hour, 0, 0, 0);
  return d;
}

async function schedule(identifier: string, date: Date, title: string, body: string) {
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: { title, body, data: { url: '/' }, sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID },
  });
}

/** Cancels payday reminders only; test notifications are left alone. */
async function cancelReminders() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter((n) => !n.identifier.startsWith(TEST_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/**
 * Rebuilds all payday reminders from the current state:
 *  - Payday reminder at the chosen hour on each upcoming payday.
 *  - Follow-up exactly 24 hours later, ONLY while that cutoff still has unchecked transfers.
 * Because we re-sync whenever a transfer is checked, completing every item cancels the follow-up.
 */
async function doSync() {
  const { settings, buckets, checks, onboarded } = useFinanceStore.getState();
  await cancelReminders();
  if (!onboarded || !settings.remindersEnabled) return;
  if (!(await hasPermission())) return;
  await setupChannel();

  const now = new Date();
  const allocation = allocate(settings, buckets);
  const total = formatPeso(cutoffTotal(settings));
  const cutoffs = [currentCutoff(now, settings), ...upcomingCutoffs(now, settings, LOOKAHEAD)];

  for (const c of cutoffs) {
    const payTime = at(c.date, settings.reminderHour);
    if (payTime > now) {
      await schedule(
        `${REMINDER_PREFIX}${c.key}-payday`,
        payTime,
        'Payday! 💸',
        `Split your ${total} into your 5 buckets before you spend anything.`,
      );
    }

    const pending = pendingCount(checks, c.key, allocation);
    const followUp = new Date(payTime.getTime() + 24 * 60 * 60 * 1000);
    if (pending > 0 && followUp > now) {
      await schedule(
        `${REMINDER_PREFIX}${c.key}-followup`,
        followUp,
        `${pending} transfer${pending > 1 ? 's' : ''} still pending`,
        `Finish your ${formatDate(c.date)} split to keep your streak alive. 🔥`,
      );
    }
  }
}

let chain: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Debounced, serialized re-sync. Safe to call often. */
export function requestSync(delay = 400) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    chain = chain.then(doSync).catch((e) => console.warn('[notifications] sync failed', e));
  }, delay);
}

/** Resolves once any pending re-sync has finished. */
export async function syncNow() {
  if (timer) clearTimeout(timer);
  chain = chain.then(doSync).catch((e) => console.warn('[notifications] sync failed', e));
  await chain;
}

export async function sendTestNotification(seconds = 5) {
  await setupChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: `${TEST_PREFIX}${Date.now()}`,
    content: { title: 'Sahod test 🔔', body: 'Reminders are working. See you on payday!', sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: CHANNEL_ID },
  });
}

/** Number of payday reminders currently scheduled (tests excluded). */
export async function scheduledCount(): Promise<number> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.filter((n) => n.identifier.startsWith(REMINDER_PREFIX)).length;
}
