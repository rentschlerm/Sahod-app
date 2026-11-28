import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { colors } from '../components/theme';
import { useFinanceStore, useHydrated } from '../store/useFinanceStore';
import { requestSync, setupChannel } from '../utils/notifications';

export default function RootLayout() {
  const hydrated = useHydrated();

  useEffect(() => {
    if (!hydrated) return;
    setupChannel().catch(() => {});
    requestSync(0);

    // Re-sync reminders whenever anything they depend on changes.
    const unsub = useFinanceStore.subscribe((s, prev) => {
      if (s.settings !== prev.settings || s.checks !== prev.checks || s.buckets !== prev.buckets || s.onboarded !== prev.onboarded) {
        requestSync();
      }
    });
    // Top up the schedule each time the app comes to the foreground.
    const app = AppState.addEventListener('change', (st) => st === 'active' && requestSync());
    return () => {
      unsub();
      app.remove();
    };
  }, [hydrated]);

  if (!hydrated) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack>
    </SafeAreaProvider>
  );
}
