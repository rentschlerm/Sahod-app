export type BucketId = 'essentials' | 'shortTerm' | 'longTerm' | 'debt' | 'guiltFree';

export const BUCKET_ORDER: BucketId[] = ['essentials', 'shortTerm', 'longTerm', 'debt', 'guiltFree'];

export interface Bucket {
  id: BucketId;
  name: string;
  /** Whole-number percent of each paycheck, 0–100. All buckets must total 100. */
  percent: number;
  /** Where the money goes, e.g. "Maya Savings" or "GCash". */
  destination: string;
  /** Optional account note, e.g. "acct ending 1234". */
  note: string;
  /** Running balance tracked in the app. */
  balance: number;
}

export interface Settings {
  monthlySalary: number;
  /** Two days of the month you get paid, e.g. [7, 22]. */
  paydays: [number, number];
  /** Drop centavos; amounts still add up exactly to the paycheck. */
  roundWholePeso: boolean;
  /** If payday lands on a weekend, treat the Friday before as payday. */
  weekendAdjust: boolean;
  remindersEnabled: boolean;
  /** Hour (0–23) payday reminders fire. */
  reminderHour: number;
  /** Used by the Impulse Check to turn prices into hours of work. */
  workHoursPerMonth: number;
}

export type TransferKind = 'payday' | 'deposit' | 'withdrawal';

export interface Transfer {
  id: string;
  bucketId: BucketId;
  amount: number;
  kind: TransferKind;
  /** ISO timestamp. */
  at: string;
  /** Only for payday transfers. */
  cutoffKey?: string;
  note?: string;
}

export interface ImpulseRecord {
  id: string;
  price: number;
  label?: string;
  decision: 'bought' | 'skipped';
  at: string;
}

export interface Cutoff {
  /** Stable key, e.g. "2026-11-2" = second payday of Nov 2026. */
  key: string;
  year: number;
  /** 0-based month. */
  month: number;
  index: 1 | 2;
  /** Actual payday (after month-length clamp and weekend adjustment), local midnight. */
  date: Date;
}

/** cutoffKey -> bucketId -> transferId */
export type CutoffChecks = Record<string, Partial<Record<BucketId, string>>>;

export type Allocation = Record<BucketId, number>;
