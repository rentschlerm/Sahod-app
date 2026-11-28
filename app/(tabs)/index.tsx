import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '../../components/theme';
import { Card, Pill, ProgressBar, Screen, SectionTitle } from '../../components/ui';
import { useNow } from '../../components/useNow';
import { BUCKET_META } from '../../lib/defaults';
import {
  computeStreak,
  currentCutoff,
  cutoffTotal,
  daysBetween,
  formatDate,
  formatPeso,
  formatTime,
  nextCutoff,
  requiredBuckets,
} from '../../lib/finance';
import { useAllocation, useFinanceStore } from '../../store/useFinanceStore';
import { BUCKET_ORDER } from '../../types/finance';

export default function PaydayScreen() {
  const now = useNow();
  const { settings, buckets, checks, transfers, startedKey, toggleTransfer } = useFinanceStore();
  const allocation = useAllocation();

  const cutoff = useMemo(() => currentCutoff(now, settings), [now, settings]);
  const next = useMemo(() => nextCutoff(now, settings), [now, settings]);
  const streak = useMemo(
    () => computeStreak(checks, now, settings, allocation, startedKey),
    [checks, now, settings, allocation, startedKey],
  );

  const done = checks[cutoff.key] ?? {};
  const required = requiredBuckets(allocation);
  const doneCount = required.filter((id) => done[id]).length;
  const allDone = required.length > 0 && doneCount === required.length;
  const movedAmount = required.filter((id) => done[id]).reduce((sum, id) => sum + allocation[id], 0);
  const daysSince = daysBetween(cutoff.date, now);
  const daysToNext = daysBetween(now, next.date);
  const total = cutoffTotal(settings);

  const onToggle = (id: (typeof BUCKET_ORDER)[number]) => {
    if (done[id]) {
      Alert.alert('Undo this transfer?', `Removes ${formatPeso(allocation[id])} from ${buckets[id].name}.`, [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Undo', style: 'destructive', onPress: () => toggleTransfer(cutoff.key, id, allocation[id]) },
      ]);
      return;
    }
    toggleTransfer(cutoff.key, id, allocation[id]);
    const finished = required.every((r) => r === id || done[r]);
    (finished
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    ).catch(() => {});
  };

  return (
    <Screen
      title="Payday"
      subtitle={daysSince === 0 ? `It's payday · ${formatDate(cutoff.date)}` : `Paid ${formatDate(cutoff.date)}`}
      right={<Pill icon="flame" label={`${streak.current} streak`} color={colors.warn} bg={colors.warnSoft} />}
    >
      {/* Hero */}
      <View style={s.hero}>
        <Text style={s.heroLabel}>{allDone ? 'Paycheck fully split' : 'To split this cutoff'}</Text>
        <Text style={s.heroAmount}>{formatPeso(total)}</Text>
        <View style={{ marginTop: 14 }}>
          <ProgressBar value={required.length ? doneCount / required.length : 0} color="#fff" track="rgba(255,255,255,0.25)" />
        </View>
        <View style={s.heroFooter}>
          <Text style={s.heroSub}>
            {doneCount} of {required.length} done · {formatPeso(movedAmount)} moved
          </Text>
          {!allDone && daysSince > 0 && <Text style={s.heroSub}>{daysSince}d since payday</Text>}
        </View>
      </View>

      {allDone && (
        <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.successSoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="checkmark-circle" size={26} color={colors.success} />
            <View style={{ marginLeft: 10, flex: 1 }}>
              <Text style={s.successTitle}>You paid yourself first.</Text>
              <Text style={s.successSub}>
                Streak: {streak.current} cutoff{streak.current === 1 ? '' : 's'}. Spend your Guilt-Free money without stress.
              </Text>
            </View>
          </View>
        </Card>
      )}

      <SectionTitle
        action={
          <Pressable onPress={() => router.push('/settings')} hitSlop={8}>
            <Text style={s.link}>Edit accounts</Text>
          </Pressable>
        }
      >
        Transfer checklist
      </SectionTitle>

      <Card style={{ paddingVertical: 4 }}>
        {BUCKET_ORDER.filter((id) => allocation[id] > 0).map((id, i, arr) => {
          const b = buckets[id];
          const meta = BUCKET_META[id];
          const transferId = done[id];
          const rec = transferId ? transfers.find((t) => t.id === transferId) : undefined;
          return (
            <Pressable
              key={id}
              onPress={() => onToggle(id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !!transferId }}
              style={({ pressed }) => [s.row, i < arr.length - 1 && s.rowBorder, pressed && { opacity: 0.6 }]}
            >
              <View style={[s.check, transferId ? { backgroundColor: meta.color, borderColor: meta.color } : { borderColor: meta.color }]}>
                {transferId ? <Ionicons name="checkmark" size={18} color="#fff" /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.rowTitle, transferId && s.rowDone]}>
                  Transfer {formatPeso(allocation[id])}
                </Text>
                <Text style={s.rowSub} numberOfLines={1}>
                  {b.name} →{' '}
                  {b.destination ? (
                    <Text style={{ color: colors.text, fontWeight: '600' }}>{b.destination}</Text>
                  ) : (
                    <Text style={{ color: colors.warn }}>no account set</Text>
                  )}
                </Text>
                {rec ? (
                  <Text style={s.rowMeta}>Done {formatTime(new Date(rec.at))} · {formatDate(new Date(rec.at))}</Text>
                ) : b.note ? (
                  <Text style={s.rowMeta}>{b.note}</Text>
                ) : null}
              </View>
              <Text style={[s.pct, { color: meta.color }]}>{b.percent}%</Text>
            </Pressable>
          );
        })}
      </Card>

      <Text style={s.tip}>Tap an item once you've actually moved the money. Tap again to undo.</Text>

      <SectionTitle>Next payday</SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={s.calendar}>
            <Text style={s.calDay}>{next.date.getDate()}</Text>
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.rowTitle}>{formatDate(next.date)}</Text>
            <Text style={s.rowSub}>
              {daysToNext === 1 ? 'Tomorrow' : `In ${daysToNext} days`} · {formatPeso(total)} incoming
            </Text>
          </View>
          {settings.remindersEnabled && <Ionicons name="notifications-outline" size={20} color={colors.sub} />}
        </View>
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.primary, borderRadius: radius.lg, padding: 20, marginBottom: 14 },
  heroLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 14, fontWeight: '600' },
  heroAmount: { color: '#fff', fontSize: 40, fontWeight: '800', letterSpacing: -1, marginTop: 2 },
  heroFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '600' },
  successTitle: { fontSize: 15, fontWeight: '800', color: '#14532D' },
  successSub: { fontSize: 13, color: '#166534', marginTop: 2, lineHeight: 18 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  check: {
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  rowTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  rowDone: { color: colors.sub, textDecorationLine: 'line-through' },
  rowSub: { fontSize: 13, color: colors.sub, marginTop: 2 },
  rowMeta: { fontSize: 12, color: colors.faint, marginTop: 2 },
  pct: { fontSize: 13, fontWeight: '800', marginLeft: 8 },
  tip: { fontSize: 12, color: colors.faint, textAlign: 'center', marginTop: -4, marginBottom: 12 },
  calendar: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calDay: { fontSize: 20, fontWeight: '800', color: colors.primary },
});
