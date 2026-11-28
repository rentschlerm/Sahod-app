import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_BUCKETS, DEFAULT_SETTINGS } from '../lib/defaults';
import { allocate, currentCutoff, newId, round2 } from '../lib/finance';
import {
  Allocation,
  Bucket,
  BucketId,
  BUCKET_ORDER,
  CutoffChecks,
  ImpulseRecord,
  Settings,
  Transfer,
} from '../types/finance';

interface FinanceState {
  onboarded: boolean;
  /** First cutoff the user tracked; streaks count from here. */
  startedKey: string | null;
  settings: Settings;
  buckets: Record<BucketId, Bucket>;
  transfers: Transfer[];
  checks: CutoffChecks;
  impulses: ImpulseRecord[];

  completeOnboarding: (settings: Partial<Settings>, destinations: Partial<Record<BucketId, string>>) => void;
  /** Check/uncheck a payday transfer. Returns true if it is now checked. */
  toggleTransfer: (cutoffKey: string, bucketId: BucketId, amount: number) => boolean;
  adjustBalance: (bucketId: BucketId, amount: number, kind: 'deposit' | 'withdrawal', note?: string) => void;
  logImpulse: (price: number, decision: 'bought' | 'skipped', label?: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  updateBucket: (id: BucketId, patch: Partial<Pick<Bucket, 'name' | 'destination' | 'note'>>) => void;
  setPercents: (percents: Record<BucketId, number>) => void;
  resetAll: () => void;
}

const initialData = () => ({
  onboarded: false,
  startedKey: null as string | null,
  settings: { ...DEFAULT_SETTINGS },
  buckets: JSON.parse(JSON.stringify(DEFAULT_BUCKETS)) as Record<BucketId, Bucket>,
  transfers: [] as Transfer[],
  checks: {} as CutoffChecks,
  impulses: [] as ImpulseRecord[],
});

export const useFinanceStore = create<FinanceState>()(
  persist(
    (set, get) => ({
      ...initialData(),

      completeOnboarding: (patch, destinations) => {
        const settings = { ...get().settings, ...patch };
        const buckets = { ...get().buckets };
        for (const id of BUCKET_ORDER) {
          const dest = destinations[id];
          if (dest !== undefined) buckets[id] = { ...buckets[id], destination: dest.trim() };
        }
        set({
          settings,
          buckets,
          onboarded: true,
          startedKey: get().startedKey ?? currentCutoff(new Date(), settings).key,
        });
      },

      toggleTransfer: (cutoffKey, bucketId, amount) => {
        const { checks, transfers, buckets } = get();
        const forCutoff = { ...(checks[cutoffKey] ?? {}) };
        const existingId = forCutoff[bucketId];

        if (existingId) {
          // Undo: remove the record and reverse the exact amount that was logged.
          const rec = transfers.find((t) => t.id === existingId);
          const amt = rec?.amount ?? 0;
          delete forCutoff[bucketId];
          set({
            checks: { ...checks, [cutoffKey]: forCutoff },
            transfers: transfers.filter((t) => t.id !== existingId),
            buckets: {
              ...buckets,
              [bucketId]: { ...buckets[bucketId], balance: round2(buckets[bucketId].balance - amt) },
            },
          });
          return false;
        }

        const t: Transfer = {
          id: newId(),
          bucketId,
          amount,
          kind: 'payday',
          at: new Date().toISOString(),
          cutoffKey,
        };
        forCutoff[bucketId] = t.id;
        set({
          checks: { ...checks, [cutoffKey]: forCutoff },
          transfers: [t, ...transfers],
          buckets: {
            ...buckets,
            [bucketId]: { ...buckets[bucketId], balance: round2(buckets[bucketId].balance + amount) },
          },
        });
        return true;
      },

      adjustBalance: (bucketId, amount, kind, note) => {
        const { transfers, buckets } = get();
        const delta = kind === 'deposit' ? amount : -amount;
        const t: Transfer = { id: newId(), bucketId, amount, kind, at: new Date().toISOString(), note };
        set({
          transfers: [t, ...transfers],
          buckets: {
            ...buckets,
            [bucketId]: { ...buckets[bucketId], balance: round2(buckets[bucketId].balance + delta) },
          },
        });
      },

      logImpulse: (price, decision, label) => {
        const rec: ImpulseRecord = { id: newId(), price, decision, label, at: new Date().toISOString() };
        set({ impulses: [rec, ...get().impulses] });
        if (decision === 'bought') {
          get().adjustBalance('guiltFree', price, 'withdrawal', label ? `Bought: ${label}` : 'Impulse buy');
        }
      },

      updateSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),

      updateBucket: (id, patch) => {
        const buckets = get().buckets;
        set({ buckets: { ...buckets, [id]: { ...buckets[id], ...patch } } });
      },

      setPercents: (percents) => {
        const buckets = { ...get().buckets };
        for (const id of BUCKET_ORDER) buckets[id] = { ...buckets[id], percent: percents[id] };
        set({ buckets });
      },

      resetAll: () => set(initialData()),
    }),
    {
      name: 'sahod-store-v1',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        onboarded: s.onboarded,
        startedKey: s.startedKey,
        settings: s.settings,
        buckets: s.buckets,
        transfers: s.transfers,
        checks: s.checks,
        impulses: s.impulses,
      }),
    },
  ),
);

/** Current per-cutoff split, recomputed when salary/percent/rounding change. */
export function useAllocation(): Allocation {
  const settings = useFinanceStore((s) => s.settings);
  const buckets = useFinanceStore((s) => s.buckets);
  return useMemo(() => allocate(settings, buckets), [settings, buckets]);
}

export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(useFinanceStore.persist.hasHydrated());
  useEffect(() => {
    const unsub = useFinanceStore.persist.onFinishHydration(() => setHydrated(true));
    setHydrated(useFinanceStore.persist.hasHydrated());
    return unsub;
  }, []);
  return hydrated;
}
