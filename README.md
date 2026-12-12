# Bari: rent management for homeowners and tenants

React (Vite) web app, Supabase backend, deployed on Netlify, packaged for Android with Capacitor.
Amounts are in Bangladeshi Taka with lakh/crore grouping (Tk 1,65,00,000).

Without Supabase keys the app runs in **demo mode** with sample data from a Dhanmondi building, so you can click through every screen as a homeowner or a tenant.

## Features

| # | Feature | Where |
|---|---|---|
| 1 | See due rent | Tenant Home, My lease; Owner Overview ("Who owes rent"), Tenants |
| 2 | Advance payment balance | My lease (ledger of deposits, deductions, refunds); owner adds entries |
| 3 | Notify owner when tenant wants to leave | My lease > Give notice; owner gets a notification and a Move-outs queue |
| 4 | Utility bills paid / unpaid | Bills > Utilities; unpaid ones roll into the next rent bill automatically |
| 5 | Optional extras (garage, bike parking, generator, storage) | Tenant Extras; owner approves under Requests > Extras; fee added to rent bills |
| 6 | Problems in the apartment | Requests > Problems (category, urgency, owner reply, status) |
| 7 | Complaints against another tenant | Requests > Complaints (tenant picks a flat; the other tenant never sees it) |
| 8 | Complaints against guards | Requests > Complaints > "A guard" |
| 9 | Owner complaints against tenants | Owner Requests > Complaints > "Complain about a tenant" (tenant is notified) |
| 10 | Rent slip | Auto-created for every payment, numbered `SLP-YYMM-#####`, amount in words, print or share |
| 11 | Rent paid notification | Database trigger on every payment |
| 12 | Rent due notification | Daily job: 3 days before, on the day, then every 3 days while overdue (owner told too) |
| 13 | Rent bill | Monthly bill per tenant (`BIL-YYMM-#####`): rent, service charge, utilities, extras, paid so far, balance |
| 14 | Ask the owner to buy the flat | My lease > Ask to buy (offer, payment plan); owner replies under Requests > Buy offers |

Notifications are live: the bell count and a toast update in real time through Supabase Realtime.

## Project layout

```
supabase/migrations/0001_init.sql   Tables, row level security, triggers, RPCs, daily reminder job
src/lib/api.live.ts                 Supabase data layer
src/lib/api.demo.ts                 Same API in memory (demo mode)
src/lib/session.tsx                 Auth, unread count, realtime toasts
src/components/                     UI kit, app shell, printable bill and slip, owner forms
src/pages/                          Screens (owner and tenant share most of them, gated by role)
android/                            Capacitor Android project
netlify.toml                        Netlify build settings
.github/workflows/android.yml       Builds a debug APK on GitHub
```

## 1. Supabase

1. Create a project at supabase.com.
2. **Database > Extensions**: enable `pg_cron` (for rent due reminders).
3. **SQL Editor**: paste and run `supabase/migrations/0001_init.sql`.
   (Or with the CLI: `supabase link` then `supabase db push`.)
4. **Authentication > Providers > Email**: keep enabled. Turn "Confirm email" off while testing if you want instant sign-in.
5. **Project Settings > API**: copy the Project URL and the `anon` public key.

How accounts link up: the owner signs up as "I own a building", adds the building and flats, then adds each tenant **with their email**. When the tenant signs up with that same email, their lease links automatically and they see their bills.

Security is enforced in the database (row level security), not just the UI:
tenants only see their own lease, bills, slips and requests; a tenant-vs-tenant complaint is invisible to the tenant it is about; tenants cannot record payments or issue owner notices; neighbour lookups expose only flat number and name.

## 2. Run locally

```bash
npm install
cp .env.example .env      # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

Leave `.env` empty to run in demo mode.

## 3. Deploy to Netlify

1. Push this folder to a GitHub repo.
2. Netlify > Add new site > Import from Git. Build settings are read from `netlify.toml` (`npm run build`, publish `dist`).
3. Site settings > Environment variables: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. In Supabase > Authentication > URL Configuration, add your Netlify URL to the redirect allow list.

Optional: set `VITE_ENABLE_DEMO=true` to keep the "Explore the demo" buttons on the live sign-in screen.

## 4. Android app

The Android project is already generated in `android/` (app id `bd.bari.rent`, name "Bari").

**Without Android Studio:** push to GitHub, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as repository secrets, and the `Android APK` workflow produces `app-debug.apk` under the run's artifacts.

**With Android Studio:**

```bash
npm run android:sync     # builds the web app and copies it into android/
npm run android:open     # opens Android Studio; Run, or Build > Generate Signed Bundle for Play Store
```

The hardware back button walks back through screens and exits from the first one. The status bar follows light and dark mode.

### Phone push notifications (next step)

In-app notifications already work on Android while the app is open. For notifications when the app is closed, add Firebase Cloud Messaging:
`npm i @capacitor/push-notifications`, add `google-services.json` to `android/app/`, store each device token in a `device_tokens` table, and send from a Supabase Edge Function triggered by inserts into `notifications`.

## Design notes

Warm monochrome canvas with ink as the only accent; muted pastels only for status (paid, unpaid, partial, open).
Geist and Geist Mono (self-hosted), Phosphor icons. Light and dark mode follow the phone setting.
Shape rule: panels 10px radius, buttons and inputs 6px, status badges pill.
Bottom tab bar on phones, sidebar on desktop. Bills and slips have print styles.
