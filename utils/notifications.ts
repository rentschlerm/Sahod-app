import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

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
    });
  }
}

export async function hasPermission(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted';
}

export async function requestPermission(): Promise<boolean> {
  await setupChannel();
  if (await hasPermission()) return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

function at(date: Date, hour: number): Date {
  const d = new Date(date);
  d.setHours(hour, 0, 0, 0);
  return d;
}

async function schedule(date: Date, title: string, body: string) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { url: '/' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID },
  });
}

/**
 * Rebuilds all scheduled reminders from the current state:
 *  - Payday reminder at the chosen hour on each upcoming payday.
 *  - Follow-up exactly 24 hours later, ONLY while that cutoff still has unchecked transfers.
 * Because we re-sync whenever a transfer is checked, completing every item cancels the follow-up.
 */
async function doSync() {
  const { settings, buckets, checks, onboarded } = useFinanceStore.getState();
  await Notifications.cancelAllScheduledNotificationsAsync();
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
      await schedule(payTime, 'Payday! 💸', `Split your ${total} into your 5 buckets before you spend anything.`);
    }

    const pending = pendingCount(checks, c.key, allocation);
    const followUp = new Date(payTime.getTime() + 24 * 60 * 60 * 1000);
    if (pending > 0 && followUp > now) {
      await schedule(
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

export async function sendTestNotification() {
  await setupChannel();
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Sahod test 🔔', body: 'Reminders are working. See you on payday!' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL_ID },
  });
}

export async function scheduledCount(): Promise<number> {
  return (await Notifications.getAllScheduledNotificationsAsync()).length;
}
