// Pure finance + date math. No React Native imports, so it's easy to test.
import {
  Allocation,
  Bucket,
  BucketId,
  BUCKET_ORDER,
  Cutoff,
  CutoffChecks,
  Settings,
  Transfer,
} from '../types/finance';

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ---------- Money ----------

export function cutoffTotal(settings: Settings): number {
  const half = settings.monthlySalary / 2;
  return settings.roundWholePeso ? Math.round(half) : round2(half);
}

/**
 * Splits one paycheck across buckets.
 * Whole-peso mode uses the largest-remainder method so the parts always add up
 * to the exact paycheck (₱10,625 → 5,844 / 1,594 / 1,594 / 1,062 / 531).
 */
export function allocate(settings: Settings, buckets: Record<BucketId, Bucket>): Allocation {
  const total = cutoffTotal(settings);
  const out = {} as Allocation;

  if (!settings.roundWholePeso) {
    for (const id of BUCKET_ORDER) out[id] = round2((total * buckets[id].percent) / 100);
    return out;
  }

  const raw = BUCKET_ORDER.map((id) => {
    const exact = (total * buckets[id].percent) / 100;
    const floor = Math.floor(exact + 1e-9);
    return { id, floor, frac: exact - floor };
  });
  let leftover = Math.round(total - raw.reduce((s, r) => s + r.floor, 0));
  const byFrac = [...raw].sort((a, b) => b.frac - a.frac);
  for (const r of byFrac) {
    if (leftover <= 0) break;
    if (r.frac > 1e-9) {
      r.floor += 1;
      leftover -= 1;
    }
  }
  for (const r of raw) out[r.id] = r.floor;
  return out;
}

export const monthlyFor = (settings: Settings, bucket: Bucket) =>
  round2((settings.monthlySalary * bucket.percent) / 100);

export function formatPeso(n: number, opts: { decimals?: boolean } = {}): string {
  const decimals = opts.decimals ?? !Number.isInteger(round2(n));
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const fixed = decimals ? abs.toFixed(2) : Math.round(abs).toString();
  const [int, dec] = fixed.split('.');
  const withCommas = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}₱${withCommas}${dec ? '.' + dec : ''}`;
}

/** Parses "1,594.50" / "₱1594" → number, or NaN. */
export function parseAmount(text: string): number {
  const cleaned = text.replace(/[₱,\s]/g, '');
  if (!cleaned || !/^\d*\.?\d*$/.test(cleaned)) return NaN;
  return Number(cleaned);
}

// ---------- Dates & cutoffs ----------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const daysBetween = (from: Date, to: Date) =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000);

export const formatDate = (d: Date) => `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;

export function formatTime(d: Date): string {
  const h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

export const formatHour = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? 'AM' : 'PM'}`;

export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export function payDate(year: number, month: number, day: number, weekendAdjust: boolean): Date {
  const lastDay = new Date(year, month + 1, 0).getDate();
  const d = new Date(year, month, Math.min(day, lastDay));
  if (weekendAdjust) {
    const dow = d.getDay();
    if (dow === 6) d.setDate(d.getDate() - 1); // Sat -> Fri
    if (dow === 0) d.setDate(d.getDate() - 2); // Sun -> Fri
  }
  return d;
}

export const sortedPaydays = (s: Settings): [number, number] => {
  const [a, b] = s.paydays;
  return a <= b ? [a, b] : [b, a];
};

export function makeCutoff(year: number, month: number, index: 1 | 2, s: Settings): Cutoff {
  // Normalize month overflow (e.g. month -1 → Dec of previous year).
  const norm = new Date(year, month, 1);
  const y = norm.getFullYear();
  const m = norm.getMonth();
  const day = sortedPaydays(s)[index - 1];
  return {
    key: `${y}-${String(m + 1).padStart(2, '0')}-${index}`,
    year: y,
    month: m,
    index,
    date: payDate(y, m, day, s.weekendAdjust),
  };
}

function cutoffsAround(now: Date, s: Settings, monthsBack: number, monthsAhead: number): Cutoff[] {
  const list: Cutoff[] = [];
  for (let off = -monthsBack; off <= monthsAhead; off++) {
    list.push(makeCutoff(now.getFullYear(), now.getMonth() + off, 1, s));
    list.push(makeCutoff(now.getFullYear(), now.getMonth() + off, 2, s));
  }
  return list.sort((a, b) => a.date.getTime() - b.date.getTime() || a.key.localeCompare(b.key));
}

/** The paycheck you should be splitting right now (most recent payday on or before today). */
export function currentCutoff(now: Date, s: Settings): Cutoff {
  const today = startOfDay(now).getTime();
  const past = cutoffsAround(now, s, 2, 1).filter((c) => c.date.getTime() <= today);
  return past[past.length - 1];
}

/** Paydays strictly after today. */
export function upcomingCutoffs(now: Date, s: Settings, count: number): Cutoff[] {
  const today = startOfDay(now).getTime();
  const months = Math.ceil(count / 2) + 2;
  return cutoffsAround(now, s, 0, months)
    .filter((c) => c.date.getTime() > today)
    .slice(0, count);
}

export const nextCutoff = (now: Date, s: Settings) => upcomingCutoffs(now, s, 1)[0];

export function previousCutoff(c: Cutoff, s: Settings): Cutoff {
  return c.index === 2 ? makeCutoff(c.year, c.month, 1, s) : makeCutoff(c.year, c.month - 1, 2, s);
}

// ---------- Checklist & habits ----------

export function requiredBuckets(allocation: Allocation): BucketId[] {
  return BUCKET_ORDER.filter((id) => allocation[id] > 0);
}

export function isComplete(checks: CutoffChecks, key: string, allocation: Allocation): boolean {
  const done = checks[key] ?? {};
  const req = requiredBuckets(allocation);
  return req.length > 0 && req.every((id) => !!done[id]);
}

export function pendingCount(checks: CutoffChecks, key: string, allocation: Allocation): number {
  const done = checks[key] ?? {};
  return requiredBuckets(allocation).filter((id) => !done[id]).length;
}

/**
 * Payday Discipline Streak: consecutive cutoffs with 100% of transfers done.
 * The current cutoff counts once complete, but never breaks the streak while it's still open.
 */
export function computeStreak(
  checks: CutoffChecks,
  now: Date,
  s: Settings,
  allocation: Allocation,
  startedKey: string | null,
): { current: number; best: number } {
  if (!startedKey) return { current: 0, best: 0 };
  const cur = currentCutoff(now, s);

  // Walk back from current cutoff to the cutoff the user started on.
  const history: Cutoff[] = [];
  let c: Cutoff = cur;
  for (let i = 0; i < 240 && c.key >= startedKey; i++) {
    history.push(c);
    c = previousCutoff(c, s);
  }

  const complete = (k: string) => isComplete(checks, k, allocation);

  let current = 0;
  for (let i = 0; i < history.length; i++) {
    const k = history[i].key;
    if (complete(k)) current++;
    else if (i === 0) continue; // open cutoff: doesn't break the streak yet
    else break;
  }

  let best = 0;
  let run = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (complete(history[i].key)) {
      run++;
      best = Math.max(best, run);
    } else if (i !== 0) run = 0;
  }
  return { current, best: Math.max(best, current) };
}

// ---------- Coach ----------

export function runwayMonths(savings: number, monthlyEssentials: number): number {
  if (monthlyEssentials <= 0) return 0;
  return Math.max(0, savings) / monthlyEssentials;
}

export function hourlyRate(s: Settings): number {
  return s.workHoursPerMonth > 0 ? s.monthlySalary / s.workHoursPerMonth : 0;
}

export function workTimeLabel(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min of work`;
  if (hours < 8) return `${hours.toFixed(1).replace(/\.0$/, '')} hrs of work`;
  const days = hours / 8;
  return `${days.toFixed(1).replace(/\.0$/, '')} workdays`;
}

export function guiltFreeSpentThisMonth(transfers: Transfer[], now: Date): number {
  const y = now.getFullYear();
  const m = now.getMonth();
  return round2(
    transfers
      .filter((t) => t.bucketId === 'guiltFree' && t.kind === 'withdrawal')
      .filter((t) => {
        const d = new Date(t.at);
        return d.getFullYear() === y && d.getMonth() === m;
      })
      .reduce((sum, t) => sum + t.amount, 0),
  );
}

export type Verdict = 'fits' | 'tight' | 'over';

export function impulseVerdict(price: number, remaining: number): Verdict {
  if (price > remaining) return 'over';
  if (price > remaining * 0.5) return 'tight';
  return 'fits';
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
