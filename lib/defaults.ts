import { Bucket, BucketId, Settings } from '../types/finance';

export const DEFAULT_SETTINGS: Settings = {
  monthlySalary: 21250,
  paydays: [7, 22],
  roundWholePeso: true,
  weekendAdjust: false,
  remindersEnabled: true,
  reminderHour: 9,
  workHoursPerMonth: 176, // 8 hrs × 22 workdays
};

export const BUCKET_META: Record<BucketId, { color: string; icon: string; blurb: string }> = {
  essentials: { color: '#2563EB', icon: 'home-outline', blurb: 'Rent, food & transport' },
  shortTerm: { color: '#0D9488', icon: 'shield-checkmark-outline', blurb: 'Emergency fund & near goals' },
  longTerm: { color: '#7C3AED', icon: 'trending-up-outline', blurb: 'Big goals & investments' },
  debt: { color: '#EA580C', icon: 'card-outline', blurb: 'Loans & credit cards' },
  guiltFree: { color: '#DB2777', icon: 'happy-outline', blurb: 'Spend it, no guilt' },
};

export const DEFAULT_BUCKETS: Record<BucketId, Bucket> = {
  essentials: { id: 'essentials', name: 'Rent, Food & Transport', percent: 55, destination: '', note: '', balance: 0 },
  shortTerm: { id: 'shortTerm', name: 'Short-Term Goals', percent: 15, destination: '', note: '', balance: 0 },
  longTerm: { id: 'longTerm', name: 'Long-Term Goals', percent: 15, destination: '', note: '', balance: 0 },
  debt: { id: 'debt', name: 'Debt Payments', percent: 10, destination: '', note: '', balance: 0 },
  guiltFree: { id: 'guiltFree', name: 'Guilt-Free Money', percent: 5, destination: '', note: '', balance: 0 },
};
