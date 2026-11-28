# Sahod — Payday Planner

Split every paycheck into 5 buckets the moment it lands, build a streak, and check impulse buys against your Guilt-Free money. 100% offline, all data stays on the phone.

## Run it (Expo Go on your phone)

```bash
npm install
npm run upgrade-sdk      # moves to the newest Expo SDK so it matches Expo Go from the Play Store
npx expo start           # scan the QR code with Expo Go
```

If anything complains about versions, run `npx expo install --fix` once more.

## Build an APK on GitHub

Push this folder to a GitHub repo → **Actions → Build APK → Run workflow**. When it finishes, download `sahod-apk` from the run's Artifacts and install it on your phone. (Signed with the debug key — fine for personal use and testing.)

Or with EAS: `npx eas build -p android --profile preview`.

## What's inside

| Screen | What it does |
|---|---|
| **Onboarding** | 3 steps: salary → paydays → where each bucket goes |
| **Payday** | Current cutoff, the 5-transfer checklist ("Transfer ₱1,594 → Maya Savings"), progress, streak, next payday |
| **Coach** | One coaching insight, discipline streak, emergency runway (months of essentials covered), Impulse Check, bucket balances with Add/Use, recent activity |
| **Settings** | Salary, paydays (any 2 days), weekend-payday rule, split %, whole-peso rounding, bank/e-wallet per bucket, reminder time, test notification, reset |

## How the math works

- Paycheck = monthly salary ÷ 2 (₱21,250 → ₱10,625).
- **Whole-peso rounding** uses the largest-remainder method so buckets always add up to the exact paycheck: 5,844 + 1,594 + 1,594 + 1,062 + 531 = 10,625.
- **Streak** = consecutive cutoffs with every transfer checked. The current cutoff never breaks it while still open.
- **Runway** = (Short-Term + Long-Term balance) ÷ monthly essentials (55% × ₱21,250 = ₱11,687.50).
- **Impulse Check** = price ÷ hourly rate (salary ÷ work hours, default 176), compared with Guilt-Free money left this month (₱1,062.50 minus what you've spent from it).

## Reminders

- 9:00 AM (configurable) on each payday.
- Follow-up 24 hours later **only** if that cutoff still has unchecked transfers — checking everything cancels it.
- The next 6 paydays are scheduled and topped up every time the app opens.
- Use **Settings → Send a test notification** to confirm they work.

## Structure

```
app/
  _layout.tsx           root stack, hydration, notification sync
  onboarding.tsx
  (tabs)/_layout.tsx    tab bar (+ redirect to onboarding)
  (tabs)/index.tsx      Payday checklist
  (tabs)/coach.tsx      Coach, buckets, Impulse Check
  (tabs)/settings.tsx
components/             UI kit, theme, amount sheet
lib/finance.ts          pure math: allocation, rounding, cutoffs, streak, runway
lib/defaults.ts         default salary, split, colors
store/useFinanceStore.ts  Zustand + AsyncStorage persistence
types/finance.ts
utils/notifications.ts  expo-notifications scheduler
```
