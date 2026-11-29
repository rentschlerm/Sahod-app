import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius } from '../../components/theme';
import { Button, Card, Divider, Field, Screen, SectionTitle, ToggleRow, useRevealOnFocus } from '../../components/ui';
import { BUCKET_META } from '../../lib/defaults';
import { allocate, currentCutoff, cutoffTotal, formatDate, formatHour, formatPeso, nextCutoff, ordinal, parseAmount } from '../../lib/finance';
import { useAllocation, useFinanceStore } from '../../store/useFinanceStore';
import { Bucket, BucketId, BUCKET_ORDER } from '../../types/finance';
import {
  getPermissionState,
  openPhoneSettings,
  PermissionState,
  requestPermission,
  scheduledCount,
  sendTestNotification,
  syncNow,
} from '../../utils/notifications';

export default function SettingsScreen() {
  return (
    <Screen title="Settings" subtitle="Your salary, split and accounts">
      <SettingsBody />
    </Screen>
  );
}

function SettingsBody() {
  const { settings, buckets, updateSettings, updateBucket, setPercents, resetAll } = useFinanceStore();
  const reveal = useRevealOnFocus();
  const allocation = useAllocation();

  // Salary
  const [salary, setSalary] = useState(String(settings.monthlySalary));
  useEffect(() => setSalary(String(settings.monthlySalary)), [settings.monthlySalary]);
  const commitSalary = () => {
    const n = parseAmount(salary);
    if (Number.isFinite(n) && n > 0) updateSettings({ monthlySalary: Math.round(n * 100) / 100 });
    else setSalary(String(settings.monthlySalary));
  };

  // Paydays
  const [d1, setD1] = useState(String(settings.paydays[0]));
  const [d2, setD2] = useState(String(settings.paydays[1]));
  useEffect(() => {
    setD1(String(settings.paydays[0]));
    setD2(String(settings.paydays[1]));
  }, [settings.paydays]);
  const commitPaydays = () => {
    const a = parseInt(d1, 10);
    const b = parseInt(d2, 10);
    if ([a, b].every((d) => d >= 1 && d <= 31) && a !== b) updateSettings({ paydays: [a, b] });
    else {
      setD1(String(settings.paydays[0]));
      setD2(String(settings.paydays[1]));
      Alert.alert('Check your paydays', 'Use two different days between 1 and 31.');
    }
  };

  // Split percentages (edited as a draft, then applied together)
  const [pct, setPct] = useState<Record<BucketId, string>>(() => percentDraft(buckets));
  const savedPctKey = BUCKET_ORDER.map((id) => buckets[id].percent).join(',');
  useEffect(() => setPct(percentDraft(useFinanceStore.getState().buckets)), [savedPctKey]);
  const pctNums = useMemo(
    () => Object.fromEntries(BUCKET_ORDER.map((id) => [id, parseInt(pct[id], 10) || 0])) as Record<BucketId, number>,
    [pct],
  );
  const pctTotal = BUCKET_ORDER.reduce((s, id) => s + pctNums[id], 0);
  const pctChanged = BUCKET_ORDER.some((id) => pctNums[id] !== buckets[id].percent);
  const draftAlloc = useMemo(
    () => allocate(settings, Object.fromEntries(BUCKET_ORDER.map((id) => [id, { ...buckets[id], percent: pctNums[id] }])) as Record<BucketId, Bucket>),
    [settings, buckets, pctNums],
  );

  // Reminders: permission status + how many are scheduled.
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const refreshStatus = async () => {
    try {
      setPermission(await getPermissionState());
      setCount(await scheduledCount());
    } catch {}
  };
  useEffect(() => {
    // Wait for the debounced re-sync triggered by the change, then read the result.
    const t = setTimeout(() => syncNow().then(refreshStatus), 600);
    return () => clearTimeout(t);
  }, [settings, buckets]);
  useEffect(() => {
    // Re-check when coming back from the phone's settings app.
    const sub = AppState.addEventListener('change', (st) => st === 'active' && syncNow().then(refreshStatus));
    return () => sub.remove();
  }, []);

  const explainBlocked = () =>
    Alert.alert(
      'Notifications are blocked',
      'Sahod is not allowed to send notifications. Open your phone settings, tap Notifications, and turn them on for Sahod.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open settings', onPress: openPhoneSettings },
      ],
    );

  /** Makes sure we can notify; prompts or explains if not. */
  const ensurePermission = async (): Promise<boolean> => {
    const state = await requestPermission();
    setPermission(state);
    if (state === 'granted') return true;
    explainBlocked();
    return false;
  };

  const toggleReminders = async (on: boolean) => {
    if (on && !(await ensurePermission())) return;
    updateSettings({ remindersEnabled: on });
  };

  const testNotification = async () => {
    if (!(await ensurePermission())) return;
    await syncNow(); // schedule payday reminders in case permission was just granted
    await sendTestNotification(5);
    await refreshStatus();
    Alert.alert('Test on the way', 'It should arrive in about 5 seconds — try locking your phone now.');
  };

  const now = new Date();
  const thisPayday = currentCutoff(now, settings).date;
  const thisPaydayAt = new Date(thisPayday);
  thisPaydayAt.setHours(settings.reminderHour, 0, 0, 0);
  const nextReminder = thisPaydayAt > now ? thisPayday : nextCutoff(now, settings).date;

  return (
    <>
      <SectionTitle>Income</SectionTitle>
      <Card>
        <Field
          label="Monthly take-home pay"
          prefix="₱"
          keyboardType="decimal-pad"
          value={salary}
          onChangeText={setSalary}
          onBlur={commitSalary}
          onSubmitEditing={commitSalary}
          returnKeyType="done"
          hint={`${formatPeso(cutoffTotal(settings))} per payday`}
        />
        <Divider />
        <Text style={s.label}>Paydays</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field keyboardType="number-pad" value={d1} onChangeText={setD1} onBlur={commitPaydays} maxLength={2} prefix="Day" />
          </View>
          <View style={{ flex: 1 }}>
            <Field keyboardType="number-pad" value={d2} onChangeText={setD2} onBlur={commitPaydays} maxLength={2} prefix="Day" />
          </View>
        </View>
        <Text style={s.hint}>
          Every {ordinal(Math.min(...settings.paydays))} and {ordinal(Math.max(...settings.paydays))}. Short months use their last day.
        </Text>
        <ToggleRow
          label="Weekend paydays move to Friday"
          hint="Turn on if your employer pays early when payday falls on a weekend."
          value={settings.weekendAdjust}
          onChange={(v) => updateSettings({ weekendAdjust: v })}
        />
      </Card>

      <SectionTitle>Split</SectionTitle>
      <Card>
        {BUCKET_ORDER.map((id) => (
          <View key={id} style={s.pctRow}>
            <View style={[s.dot, { backgroundColor: BUCKET_META[id].color }]} />
            <Text style={s.pctName} numberOfLines={1}>{buckets[id].name}</Text>
            <Text style={s.pctAmt}>{formatPeso(draftAlloc[id])}</Text>
            <View style={s.pctBox}>
              <TextInput
                value={pct[id]}
                onChangeText={(t) => setPct((p) => ({ ...p, [id]: t.replace(/[^0-9]/g, '') }))}
                keyboardType="number-pad"
                maxLength={3}
                onFocus={reveal}
                style={s.pctInput}
              />
              <Text style={s.pctSign}>%</Text>
            </View>
          </View>
        ))}
        <View style={s.totalRow}>
          <Text style={[s.hint, { marginTop: 0 }]}>Total</Text>
          <Text style={[s.total, { color: pctTotal === 100 ? colors.success : colors.danger }]}>
            {pctTotal}% {pctTotal === 100 ? '✓' : `(needs ${100 - pctTotal > 0 ? '+' : ''}${100 - pctTotal}%)`}
          </Text>
        </View>
        {pctChanged && (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
            <Button label="Reset" variant="secondary" onPress={() => setPct(percentDraft(buckets))} style={{ flex: 1 }} />
            <Button label="Save split" onPress={() => setPercents(pctNums)} disabled={pctTotal !== 100} style={{ flex: 2 }} />
          </View>
        )}
        <Divider />
        <ToggleRow
          label="Whole-peso rounding"
          hint="No centavos. Amounts still add up exactly to your paycheck."
          value={settings.roundWholePeso}
          onChange={(v) => updateSettings({ roundWholePeso: v })}
        />
      </Card>

      <SectionTitle>Accounts</SectionTitle>
      {BUCKET_ORDER.map((id) => (
        <BucketAccount key={id} bucket={buckets[id]} amount={allocation[id]} onSave={(p) => updateBucket(id, p)} />
      ))}

      <SectionTitle>Reminders</SectionTitle>
      <Card>
        <ToggleRow
          label="Payday reminders"
          hint="On each payday, plus a follow-up 24 hours later only if transfers are still unchecked."
          value={settings.remindersEnabled}
          onChange={toggleReminders}
        />
        <Divider />
        <Pressable
          onPress={permission === 'granted' ? undefined : () => ensurePermission().then((ok) => {
                  if (ok) refreshStatus();
                })}
          style={s.statusRow}
        >
          <View
            style={[
              s.statusDot,
              { backgroundColor: permission === 'granted' ? colors.success : permission === null ? colors.faint : colors.danger },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>
              {permission === 'granted'
                ? 'Notifications allowed'
                : permission === 'blocked'
                  ? 'Notifications blocked'
                  : permission === 'undetermined'
                    ? 'Notifications not allowed yet'
                    : 'Checking…'}
            </Text>
            <Text style={[s.hint, { marginTop: 2, marginBottom: 0 }]}>
              {permission === 'granted'
                ? settings.remindersEnabled
                  ? `${count ?? 0} reminder${count === 1 ? '' : 's'} scheduled · next ${formatDate(nextReminder)}, ${formatHour(settings.reminderHour)}`
                  : 'Reminders are turned off.'
                : 'Tap to allow notifications.'}
            </Text>
          </View>
          {permission !== 'granted' && permission !== null && <Ionicons name="chevron-forward" size={18} color={colors.faint} />}
        </Pressable>
        {settings.remindersEnabled && (
          <>
            <Divider />
            <View style={s.stepper}>
              <Text style={s.rowLabel}>Reminder time</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Stepper icon="remove" onPress={() => updateSettings({ reminderHour: (settings.reminderHour + 23) % 24 })} />
                <Text style={s.stepValue}>{formatHour(settings.reminderHour)}</Text>
                <Stepper icon="add" onPress={() => updateSettings({ reminderHour: (settings.reminderHour + 1) % 24 })} />
              </View>
            </View>
            <Button
              label="Send a test notification"
              variant="secondary"
              icon="notifications-outline"
              style={{ marginTop: 8 }}
              onPress={testNotification}
            />
            <Text style={[s.hint, { marginTop: 10, marginBottom: 0 }]}>
              Not getting them? On Xiaomi, Oppo, Vivo, Realme, Huawei and some Samsung phones, set Sahod's battery
              usage to "No restrictions" / "Unrestricted" and allow Autostart, or the phone may block scheduled reminders.
            </Text>
          </>
        )}
      </Card>

      <SectionTitle>Impulse check</SectionTitle>
      <Card>
        <Field
          label="Work hours per month"
          keyboardType="number-pad"
          defaultValue={String(settings.workHoursPerMonth)}
          onEndEditing={(e) => {
            const n = parseInt(e.nativeEvent.text, 10);
            if (n > 0 && n <= 744) updateSettings({ workHoursPerMonth: n });
          }}
          hint={`Your time is worth about ${formatPeso(settings.monthlySalary / settings.workHoursPerMonth, { decimals: true })}/hour.`}
        />
      </Card>

      <SectionTitle>Data</SectionTitle>
      <Card>
        <Text style={s.hint}>All data is stored only on this phone. Nothing is uploaded.</Text>
        <Button
          label="Reset everything"
          variant="danger"
          icon="trash-outline"
          style={{ marginTop: 12 }}
          onPress={() =>
            Alert.alert('Reset everything?', 'This deletes all balances, history and settings. This cannot be undone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset', style: 'destructive', onPress: resetAll },
            ])
          }
        />
      </Card>
      <Text style={[s.hint, { textAlign: 'center', marginTop: 8 }]}>Sahod v1.0.0</Text>
    </>
  );
}

function BucketAccount({ bucket, amount, onSave }: {
  bucket: Bucket;
  amount: number;
  onSave: (p: Partial<Pick<Bucket, 'name' | 'destination' | 'note'>>) => void;
}) {
  const [open, setOpen] = useState(false);
  const meta = BUCKET_META[bucket.id];
  return (
    <Card style={{ paddingVertical: 12 }}>
      <Pressable onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={[s.icon, { backgroundColor: meta.color + '18' }]}>
          <Ionicons name={meta.icon as any} size={18} color={meta.color} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.rowLabel}>{bucket.name}</Text>
          <Text style={[s.hint, { marginTop: 1, color: bucket.destination ? colors.sub : colors.warn }]}>
            {bucket.destination || 'Tap to set account'} · {formatPeso(amount)}
          </Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.faint} />
      </Pressable>
      {open && (
        <View style={{ marginTop: 14 }}>
          <Field label="Bucket name" defaultValue={bucket.name} onEndEditing={(e) => e.nativeEvent.text.trim() && onSave({ name: e.nativeEvent.text.trim() })} />
          <Field
            label="Bank / e-wallet"
            defaultValue={bucket.destination}
            placeholder="e.g. Maya Savings"
            onEndEditing={(e) => onSave({ destination: e.nativeEvent.text.trim() })}
          />
          <Field
            label="Account note"
            defaultValue={bucket.note}
            placeholder="e.g. ending 1234, auto-debit on the 15th"
            onEndEditing={(e) => onSave({ note: e.nativeEvent.text.trim() })}
          />
        </View>
      )}
    </Card>
  );
}

function Stepper({ icon, onPress }: { icon: 'add' | 'remove'; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={s.stepBtn} hitSlop={6}>
      <Ionicons name={icon} size={18} color={colors.primary} />
    </Pressable>
  );
}

const percentDraft = (b: Record<BucketId, Bucket>) =>
  Object.fromEntries(BUCKET_ORDER.map((id) => [id, String(b[id].percent)])) as Record<BucketId, string>;

const s = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: 6 },
  hint: { fontSize: 12, color: colors.sub, marginTop: -4, marginBottom: 8, lineHeight: 17 },
  rowLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  pctRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  pctName: { flex: 1, fontSize: 14, color: colors.text },
  pctAmt: { fontSize: 13, color: colors.sub, marginRight: 10, fontWeight: '600' },
  pctBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    width: 68,
    backgroundColor: '#FAFBFC',
  },
  pctInput: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text, paddingVertical: 8, textAlign: 'right' },
  pctSign: { fontSize: 14, color: colors.sub, marginLeft: 2 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  total: { fontSize: 14, fontWeight: '800' },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginRight: 12 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { width: 84, textAlign: 'center', fontSize: 15, fontWeight: '700', color: colors.text },
});
