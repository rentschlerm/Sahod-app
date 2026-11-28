import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AmountModal } from '../../components/AmountModal';
import { colors } from '../../components/theme';
import { Button, Card, Divider, Field, Pill, ProgressBar, Screen, SectionTitle, Stat } from '../../components/ui';
import { useNow } from '../../components/useNow';
import { BUCKET_META } from '../../lib/defaults';
import {
  computeStreak,
  currentCutoff,
  formatDate,
  formatPeso,
  guiltFreeSpentThisMonth,
  hourlyRate,
  impulseVerdict,
  isComplete,
  monthlyFor,
  parseAmount,
  round2,
  runwayMonths,
  workTimeLabel,
} from '../../lib/finance';
import { useAllocation, useFinanceStore } from '../../store/useFinanceStore';
import { BucketId, BUCKET_ORDER } from '../../types/finance';

type ModalState = { bucketId: BucketId; kind: 'deposit' | 'withdrawal' } | null;

export default function CoachScreen() {
  const now = useNow();
  const { settings, buckets, checks, transfers, impulses, startedKey, adjustBalance, logImpulse } = useFinanceStore();
  const allocation = useAllocation();
  const [modal, setModal] = useState<ModalState>(null);
  const [priceText, setPriceText] = useState('');
  const [label, setLabel] = useState('');

  // --- Habit & runway ---
  const streak = useMemo(
    () => computeStreak(checks, now, settings, allocation, startedKey),
    [checks, now, settings, allocation, startedKey],
  );
  const essentialsMonthly = monthlyFor(settings, buckets.essentials);
  const savings = buckets.shortTerm.balance + buckets.longTerm.balance;
  const savingRate = monthlyFor(settings, buckets.shortTerm) + monthlyFor(settings, buckets.longTerm);
  const runway = runwayMonths(savings, essentialsMonthly);
  const target = runway < 1 ? 1 : runway < 3 ? 3 : 6;
  const monthsToTarget = savingRate > 0 ? Math.ceil(Math.max(0, target * essentialsMonthly - savings) / savingRate) : null;
  const currentDone = isComplete(checks, currentCutoff(now, settings).key, allocation);

  // --- Impulse check ---
  const price = parseAmount(priceText);
  const hasPrice = Number.isFinite(price) && price > 0;
  const gfMonthly = monthlyFor(settings, buckets.guiltFree);
  const gfRemaining = round2(gfMonthly - guiltFreeSpentThisMonth(transfers, now));
  const verdict = hasPrice ? impulseVerdict(price, Math.max(0, gfRemaining)) : null;
  const hours = hasPrice ? price / Math.max(1, hourlyRate(settings)) : 0;
  const skippedTotal = impulses.filter((i) => i.decision === 'skipped').reduce((s, i) => s + i.price, 0);
  const cutoffsToSave = hasPrice && allocation.guiltFree > 0 ? Math.ceil(price / allocation.guiltFree) : 0;

  const decide = (decision: 'bought' | 'skipped') => {
    logImpulse(price, decision, label.trim() || undefined);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setPriceText('');
    setLabel('');
  };

  const insight = (() => {
    if (!currentDone && streak.current === 0)
      return { icon: 'flag-outline', text: 'Finish this cutoff\'s transfer checklist to start your discipline streak.' };
    if (runway < 1)
      return {
        icon: 'shield-outline',
        text: `First milestone: 1 month of essentials saved (${formatPeso(essentialsMonthly)}).${
          monthsToTarget ? ` At your current split, that's about ${monthsToTarget} month${monthsToTarget > 1 ? 's' : ''} away.` : ''
        }`,
      };
    if (runway < 3)
      return { icon: 'trending-up-outline', text: `Next milestone: 3 months of runway. ${monthsToTarget ? `~${monthsToTarget} months to go.` : ''} Keep the streak going.` };
    if (runway < 6)
      return { icon: 'ribbon-outline', text: `Solid. 6 months of runway is full security — ~${monthsToTarget ?? '?'} months away.` };
    return { icon: 'trophy-outline', text: '6+ months of runway. Consider shifting more of your split toward long-term investing.' };
  })();

  const recent = transfers.slice(0, 8);
  const modalBucket = modal ? buckets[modal.bucketId] : null;

  return (
    <Screen title="Coach" subtitle="Habits, safety net & spending checks">
      <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
        <View style={{ flexDirection: 'row' }}>
          <Ionicons name={insight.icon as any} size={22} color={colors.primary} />
          <Text style={s.insight}>{insight.text}</Text>
        </View>
      </Card>

      <Card>
        <View style={{ flexDirection: 'row' }}>
          <Stat label="Discipline streak" value={`🔥 ${streak.current}`} sub={`Best: ${streak.best} cutoffs`} />
          <View style={s.vr} />
          <Stat
            label="Emergency runway"
            value={`${runway.toFixed(1)} mo`}
            sub={`of ${formatPeso(essentialsMonthly)}/mo essentials`}
            color={runway >= 3 ? colors.success : runway >= 1 ? colors.text : colors.warn}
          />
        </View>
        <Divider />
        <ProgressBar value={runway / 6} color={colors.primary} />
        <View style={s.marks}>
          <Text style={s.mark}>0</Text>
          <Text style={s.mark}>3 mo</Text>
          <Text style={s.mark}>6 mo goal</Text>
        </View>
        <Text style={s.small}>Short-Term + Long-Term savings: {formatPeso(savings)}</Text>
      </Card>

      {/* Impulse check */}
      <SectionTitle>Impulse check</SectionTitle>
      <Card>
        <Text style={s.small}>Thinking of buying something? See what it really costs.</Text>
        <View style={{ height: 10 }} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field prefix="₱" keyboardType="decimal-pad" value={priceText} onChangeText={setPriceText} placeholder="Price" />
          </View>
          <View style={{ flex: 1.3 }}>
            <Field value={label} onChangeText={setLabel} placeholder="What is it? (optional)" />
          </View>
        </View>

        {hasPrice && verdict && (
          <>
            <View style={s.costRow}>
              <Ionicons name="time-outline" size={20} color={colors.text} />
              <Text style={s.costText}>{workTimeLabel(hours)}</Text>
              <VerdictPill verdict={verdict} />
            </View>
            <Text style={s.small}>
              {verdict === 'fits' && 'Fits in your Guilt-Free money. Enjoy it — that\'s what it\'s for.'}
              {verdict === 'tight' && 'It fits, but uses most of what\'s left this month. Worth it?'}
              {verdict === 'over' &&
                `Doesn't fit this month. Sleep on it for 24 hours, or save ${cutoffsToSave} cutoff${cutoffsToSave === 1 ? '' : 's'} of Guilt-Free money for it.`}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Button label="Skip it" icon="hand-left-outline" variant={verdict === 'over' ? 'primary' : 'secondary'} onPress={() => decide('skipped')} style={{ flex: 1 }} />
              <Button
                label={verdict === 'over' ? 'Buy anyway' : 'Buy it'}
                variant={verdict === 'over' ? 'ghost' : 'primary'}
                onPress={() => decide('bought')}
                style={{ flex: 1 }}
              />
            </View>
          </>
        )}

        <Divider />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
          <Text style={s.small}>Guilt-Free left this month</Text>
          <Text style={[s.small, { fontWeight: '800', color: gfRemaining < 0 ? colors.danger : colors.text }]}>
            {formatPeso(gfRemaining)} / {formatPeso(gfMonthly)}
          </Text>
        </View>
        <ProgressBar value={gfMonthly > 0 ? gfRemaining / gfMonthly : 0} color={BUCKET_META.guiltFree.color} />
        {skippedTotal > 0 && (
          <Text style={[s.small, { marginTop: 10 }]}>
            🛡️ You've skipped {formatPeso(skippedTotal)} in impulse buys so far.
          </Text>
        )}
      </Card>

      {/* Buckets */}
      <SectionTitle>Bucket balances</SectionTitle>
      {BUCKET_ORDER.map((id) => {
        const b = buckets[id];
        const meta = BUCKET_META[id];
        return (
          <Card key={id}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={[s.icon, { backgroundColor: meta.color + '18' }]}>
                <Ionicons name={meta.icon as any} size={20} color={meta.color} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={s.bName}>{b.name}</Text>
                <Text style={s.small}>
                  {b.destination || 'No account set'} · +{formatPeso(allocation[id])}/cutoff
                </Text>
              </View>
              <Text style={[s.bBal, b.balance < 0 && { color: colors.danger }]}>{formatPeso(b.balance)}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Button label="Add" icon="add" variant="secondary" onPress={() => setModal({ bucketId: id, kind: 'deposit' })} style={s.smallBtn} />
              <Button label="Use" icon="remove" variant="secondary" onPress={() => setModal({ bucketId: id, kind: 'withdrawal' })} style={s.smallBtn} />
            </View>
          </Card>
        );
      })}

      {/* Activity */}
      <SectionTitle>Recent activity</SectionTitle>
      <Card style={{ paddingVertical: 6 }}>
        {recent.length === 0 ? (
          <Text style={[s.small, { paddingVertical: 10 }]}>No activity yet. Check off your first transfer on the Payday tab.</Text>
        ) : (
          recent.map((t, i) => {
            const out = t.kind === 'withdrawal';
            return (
              <View key={t.id} style={[s.actRow, i < recent.length - 1 && s.actBorder]}>
                <View style={[s.dot, { backgroundColor: BUCKET_META[t.bucketId].color }]} />
                <View style={{ flex: 1 }}>
                  <Text style={s.actTitle}>
                    {buckets[t.bucketId].name}
                    {t.kind === 'payday' ? ' · payday' : ''}
                  </Text>
                  <Text style={s.actSub}>{t.note ? `${t.note} · ` : ''}{formatDate(new Date(t.at))}</Text>
                </View>
                <Text style={[s.actAmt, { color: out ? colors.danger : colors.success }]}>
                  {out ? '−' : '+'}
                  {formatPeso(t.amount)}
                </Text>
              </View>
            );
          })
        )}
      </Card>

      <AmountModal
        visible={!!modal}
        title={modal?.kind === 'deposit' ? `Add to ${modalBucket?.name}` : `Use from ${modalBucket?.name}`}
        subtitle={modalBucket ? `Current balance: ${formatPeso(modalBucket.balance)}` : undefined}
        confirmLabel={modal?.kind === 'deposit' ? 'Add' : 'Use'}
        max={modal?.kind === 'withdrawal' && modalBucket ? Math.max(0, modalBucket.balance) : undefined}
        onClose={() => setModal(null)}
        onConfirm={(amount, note) => {
          if (modal) adjustBalance(modal.bucketId, amount, modal.kind, note || undefined);
          setModal(null);
        }}
      />
    </Screen>
  );
}

function VerdictPill({ verdict }: { verdict: 'fits' | 'tight' | 'over' }) {
  if (verdict === 'fits') return <Pill label="Fits" icon="checkmark" color={colors.success} bg={colors.successSoft} />;
  if (verdict === 'tight') return <Pill label="Tight" icon="alert" color={colors.warn} bg={colors.warnSoft} />;
  return <Pill label="Over budget" icon="close" color={colors.danger} bg={colors.dangerSoft} />;
}

const s = StyleSheet.create({
  insight: { flex: 1, marginLeft: 10, fontSize: 14, lineHeight: 20, color: colors.primaryDark, fontWeight: '600' },
  vr: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginHorizontal: 14 },
  marks: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 8 },
  mark: { fontSize: 11, color: colors.faint, fontWeight: '600' },
  small: { fontSize: 13, color: colors.sub, lineHeight: 18 },
  costRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  costText: { flex: 1, marginLeft: 8, fontSize: 18, fontWeight: '800', color: colors.text },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bName: { fontSize: 15, fontWeight: '700', color: colors.text },
  bBal: { fontSize: 18, fontWeight: '800', color: colors.text },
  smallBtn: { flex: 1, minHeight: 40 },
  actRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  actBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 10 },
  actTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  actSub: { fontSize: 12, color: colors.faint, marginTop: 1 },
  actAmt: { fontSize: 14, fontWeight: '800' },
});
