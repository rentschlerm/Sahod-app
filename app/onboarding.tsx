import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../components/theme';
import { Button, Card, Field, Screen } from '../components/ui';
import { BUCKET_META } from '../lib/defaults';
import { allocate, formatPeso, ordinal, parseAmount } from '../lib/finance';
import { useFinanceStore } from '../store/useFinanceStore';
import { BucketId, BUCKET_ORDER } from '../types/finance';
import { requestPermission, requestSync } from '../utils/notifications';

const STEPS = ['Salary', 'Paydays', 'Accounts'] as const;

export default function Onboarding() {
  const { settings, buckets, completeOnboarding } = useFinanceStore();
  const [step, setStep] = useState(0);
  const [salary, setSalary] = useState(String(settings.monthlySalary));
  const [d1, setD1] = useState(String(settings.paydays[0]));
  const [d2, setD2] = useState(String(settings.paydays[1]));
  const [dest, setDest] = useState<Partial<Record<BucketId, string>>>({});

  const salaryNum = parseAmount(salary);
  const salaryOk = Number.isFinite(salaryNum) && salaryNum > 0;
  const day1 = parseInt(d1, 10);
  const day2 = parseInt(d2, 10);
  const daysOk = [day1, day2].every((d) => d >= 1 && d <= 31) && day1 !== day2;

  const preview = useMemo(
    () => (salaryOk ? allocate({ ...settings, monthlySalary: salaryNum }, buckets) : null),
    [salaryOk, salaryNum, settings, buckets],
  );

  const finish = async () => {
    completeOnboarding({ monthlySalary: salaryNum, paydays: [day1, day2] }, dest);
    await requestPermission().catch(() => null);
    requestSync(0); // permission may have just been granted
    router.replace('/');
  };

  return (
    <Screen title="Welcome to Sahod" subtitle="Split every paycheck before you spend it.">
      <View style={s.steps}>
        {STEPS.map((label, i) => (
          <View key={label} style={[s.step, i <= step && { backgroundColor: colors.primary }]} />
        ))}
      </View>

      {step === 0 && (
        <Card>
          <Text style={s.h}>What's your monthly take-home pay?</Text>
          <Text style={s.p}>Net salary after tax and deductions.</Text>
          <Field prefix="₱" keyboardType="decimal-pad" value={salary} onChangeText={setSalary} placeholder="21,250" />
          {preview && (
            <View style={{ marginTop: 4 }}>
              <Text style={s.p}>Each paycheck splits like this:</Text>
              {BUCKET_ORDER.map((id) => (
                <View key={id} style={s.previewRow}>
                  <View style={[s.dot, { backgroundColor: BUCKET_META[id].color }]} />
                  <Text style={s.previewName}>{buckets[id].name}</Text>
                  <Text style={s.previewPct}>{buckets[id].percent}%</Text>
                  <Text style={s.previewAmt}>{formatPeso(preview[id])}</Text>
                </View>
              ))}
              <Text style={[s.p, { marginTop: 8 }]}>You can change the percentages later in Settings.</Text>
            </View>
          )}
        </Card>
      )}

      {step === 1 && (
        <Card>
          <Text style={s.h}>When do you get paid?</Text>
          <Text style={s.p}>Two paydays a month. We'll remind you at 9:00 AM on each one.</Text>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field label="1st payday" keyboardType="number-pad" value={d1} onChangeText={setD1} maxLength={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="2nd payday" keyboardType="number-pad" value={d2} onChangeText={setD2} maxLength={2} />
            </View>
          </View>
          <Text style={s.p}>
            {daysOk
              ? `Paid every ${ordinal(Math.min(day1, day2))} and ${ordinal(Math.max(day1, day2))} of the month.`
              : 'Enter two different days between 1 and 31.'}
          </Text>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <Text style={s.h}>Where does each bucket go?</Text>
          <Text style={s.p}>Your bank or e-wallet for each one. Optional — you can add these later.</Text>
          {BUCKET_ORDER.map((id) => (
            <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[s.icon, { backgroundColor: BUCKET_META[id].color + '18' }]}>
                <Ionicons name={BUCKET_META[id].icon as any} size={18} color={BUCKET_META[id].color} />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label={buckets[id].name}
                  value={dest[id] ?? buckets[id].destination}
                  onChangeText={(t) => setDest((p) => ({ ...p, [id]: t }))}
                  placeholder={PLACEHOLDERS[id]}
                />
              </View>
            </View>
          ))}
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        {step > 0 && <Button label="Back" variant="secondary" onPress={() => setStep(step - 1)} style={{ flex: 1 }} />}
        {step < 2 ? (
          <Button
            label="Continue"
            onPress={() => setStep(step + 1)}
            disabled={step === 0 ? !salaryOk : !daysOk}
            style={{ flex: 2 }}
          />
        ) : (
          <Button label="Start splitting" icon="checkmark" onPress={finish} style={{ flex: 2 }} />
        )}
      </View>
      <Text style={[s.p, { textAlign: 'center', marginTop: 16 }]}>
        <Ionicons name="lock-closed-outline" size={12} /> Everything stays on this phone.
      </Text>
    </Screen>
  );
}

const PLACEHOLDERS: Record<BucketId, string> = {
  essentials: 'e.g. BPI Payroll',
  shortTerm: 'e.g. Maya Savings',
  longTerm: 'e.g. GoTyme / MP2',
  debt: 'e.g. Credit card',
  guiltFree: 'e.g. GCash',
};

const s = StyleSheet.create({
  steps: { flexDirection: 'row', gap: 6, marginBottom: 16 },
  step: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  h: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 4 },
  p: { fontSize: 14, color: colors.sub, marginBottom: 12, lineHeight: 20 },
  previewRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  previewName: { flex: 1, fontSize: 14, color: colors.text },
  previewPct: { width: 44, fontSize: 13, color: colors.sub, textAlign: 'right' },
  previewAmt: { width: 90, fontSize: 14, fontWeight: '700', color: colors.text, textAlign: 'right' },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
});
