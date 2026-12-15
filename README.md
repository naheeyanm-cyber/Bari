# Bari: rent management for homeowners and tenants

React (Vite) web app on **Firebase**: Auth, Firestore, Cloud Functions, Cloud Messaging and Hosting. Packaged for Android with Capacitor.
Amounts are in Bangladeshi Taka with lakh/crore grouping (Tk 1,65,00,000).

Without Firebase keys the app runs in **demo mode** with sample data from a Dhanmondi building, so you can click through every screen as a homeowner or a tenant.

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
| 10 | Rent slip | Created for every payment, numbered `SLP-YYMM-#####`, amount in words, print or share |
| 11 | Rent paid notification | Cloud Function on every payment |
| 12 | Rent due notification | Daily 9am Dhaka job: 3 days before, on the day, then every 3 days while overdue (owner told too) |
| 13 | Rent bill | Monthly bill per tenant (`BIL-YYMM-#####`): rent, service charge, utilities, extras, paid so far, balance |
| 14 | Ask the owner to buy the flat | My lease > Ask to buy (offer, payment plan); owner replies under Requests > Buy offers |

Every notification appears in the app instantly and, on Android, as a phone push notification even when the app is closed.

## How it fits together

```
React app (web + Android)
  ├─ Firebase Auth        email + password, email verification
  ├─ Firestore            one collection per record type, guarded by firestore.rules
  ├─ Cloud Functions      functions/src
  │    triggers           number bills and slips, update balances, fill labels, send notifications
  │    callables          generateMonthlyInvoices, buildingNeighbors, linkMyLeases
  │    rentReminders      daily at 09:00 Asia/Dhaka
  │    push               every notification is also sent to the user's phones via FCM
  └─ Firebase Hosting     serves dist/
```

Collections: `users`, `buildings`, `units`, `leases`, `invoices` (rent bills), `payments` (slips), `advance`, `utilities`, `amenities`, `bookings`, `guards`, `maintenance`, `complaints`, `move_outs`, `inquiries` (buy requests), `notifications`, `counters`.
Every document carries `owner_id` (the homeowner) and, where relevant, `tenant_id`, which the rules check.

What only the server can do: create rent bills, number bills and slips, change totals and balances, link a tenant to a lease, write notifications. Tenants cannot record payments, approve their own extras, file notices in the owner's name, or read another tenant's lease. A tenant never sees a complaint another tenant filed about them.

**How tenants connect:** the owner adds a tenant with their email. The tenant creates an account with that email and confirms it with the link Firebase sends. Their flat, bills and slips then appear. An unverified account can never claim a lease.

## 1. Create the Firebase project

1. Go to console.firebase.google.com and create a project (for example `bari-rent`).
2. **Upgrade to the Blaze plan** (Usage and billing). Cloud Functions need it. A single building stays well inside the free monthly allowance; set a budget alert to be safe.
3. **Build > Authentication > Get started > Email/Password**: enable it.
4. **Build > Firestore Database > Create database**, production mode, location **asia-south1 (Mumbai)**, the closest region to Dhaka. The functions run there too.
5. **Project settings > General > Your apps > Add app > Web**. Copy the config values into `.env` (see `.env.example`).
6. Put your project id in `.firebaserc` in place of `bari-rent` if it's different.

## 2. Deploy

```bash
npm install
npm --prefix functions install
npm install -g firebase-tools
firebase login
npm run deploy          # builds the app, then deploys hosting, rules, indexes and functions
```

The first deploy asks to enable a few Google Cloud APIs (Cloud Functions, Cloud Build, Artifact Registry, Cloud Scheduler). Say yes. The site is then live at `https://<project-id>.web.app`.

**Automatic deploys from GitHub:** add these repository secrets (Settings > Secrets and variables > Actions) and every push to `main` deploys:
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
- `FIREBASE_SERVICE_ACCOUNT`: Project settings > Service accounts > Generate new private key, paste the whole JSON.

## 3. Run locally

```bash
cp .env.example .env      # fill in the Firebase web config
npm run dev
```

Leave `.env` empty to run in demo mode.

**Against local emulators (no cloud, no cost):** run `npm run emulators` in one terminal and `npm run dev:emulators` in another. This uses a throwaway `demo-bari` project.

## 4. Android app

The Android project is in `android/` (app id `bd.bari.rent`, name "Bari").

**Push notifications setup** (one time):
1. Firebase console > Project settings > Add app > **Android**, package name `bd.bari.rent`.
2. Download `google-services.json` and put it in `android/app/` (it is git-ignored).
3. Set `VITE_ANDROID_PUSH=true` in `.env`. Don't turn it on without the file, or the app crashes when it registers for notifications.

**Without Android Studio:** add the `VITE_FIREBASE_*` secrets above, plus `GOOGLE_SERVICES_JSON` (the file's contents) for push. Each push to `main` builds `app-debug.apk` under the **Android APK** workflow's artifacts.

**With Android Studio:**

```bash
npm run android:sync     # builds the web app and copies it into android/
npm run android:open     # opens Android Studio; Run, or Build > Generate Signed Bundle for the Play Store
```

Tapping a notification opens the matching screen. The hardware back button walks back through screens and exits from the first one.

## Project layout

```
firestore.rules, firestore.indexes.json   Security rules and indexes
functions/src/                             Cloud Functions (TypeScript)
src/lib/api.firebase.ts                    App data layer on Firebase
src/lib/api.demo.ts                        Same API in memory (demo mode)
src/lib/push.ts                            Android push registration
src/components/, src/pages/                UI
android/                                   Capacitor Android project
.github/workflows/                         Firebase deploy and Android APK builds
```

## Design notes

Warm monochrome canvas with ink as the only accent; muted pastels only for status (paid, unpaid, partial, open).
Geist and Geist Mono (self-hosted), Phosphor icons. Light and dark mode follow the phone setting.
Shape rule: panels 10px radius, buttons and inputs 6px, status badges pill.
Bottom tab bar on phones, sidebar on desktop. Bills and slips have print styles.
