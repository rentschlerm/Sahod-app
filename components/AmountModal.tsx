import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatPeso, parseAmount } from '../lib/finance';
import { colors, radius } from './theme';
import { Button, Field } from './ui';

export function AmountModal({ visible, title, subtitle, confirmLabel, max, onClose, onConfirm }: {
  visible: boolean;
  title: string;
  subtitle?: string;
  confirmLabel: string;
  /** If set, amounts above this are rejected. */
  max?: number;
  onClose: () => void;
  onConfirm: (amount: number, note: string) => void;
}) {
  const [text, setText] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (visible) {
      setText('');
      setNote('');
    }
  }, [visible]);

  const amount = parseAmount(text);
  const tooMuch = max !== undefined && amount > max;
  const valid = Number.isFinite(amount) && amount > 0 && !tooMuch;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <View style={s.grabber} />
          <Text style={s.title}>{title}</Text>
          {subtitle ? <Text style={s.sub}>{subtitle}</Text> : null}
          <Field
            label="Amount"
            prefix="₱"
            keyboardType="decimal-pad"
            value={text}
            onChangeText={setText}
            placeholder="0"
            autoFocus
            hint={tooMuch ? `That's more than the ${formatPeso(max!)} in this bucket.` : undefined}
          />
          <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Grocery run" />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
            <Button label="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button
              label={confirmLabel}
              onPress={() => valid && onConfirm(Math.round(amount * 100) / 100, note.trim())}
              disabled={!valid}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: 20,
    paddingBottom: 32,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  sub: { fontSize: 14, color: colors.sub, marginTop: 4, marginBottom: 14 },
});
