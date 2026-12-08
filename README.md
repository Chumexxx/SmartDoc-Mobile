# SmartDoc Mobile

The iOS and Android app for SmartDoc, built with Expo SDK 58, React Native and TypeScript (expo-router). It covers every role the web app does. It is designed for patchy networks: consultations can be read offline, and messages, voice notes and photos queue up and send when the connection comes back.

| Repo | What it is |
|---|---|
| [SmartDoc-BE](https://github.com/Chumexxx/SmartDoc-BE) | API, database, AI, triage, jobs: **required** to run this app |
| [SmartDoc-FE](https://github.com/Chumexxx/SmartDoc-FE) | React web app |
| **SmartDoc-Mobile** (this one) | Expo app |

**Stack:** Expo 58, React Native, TypeScript, expo-router, TanStack Query, openapi-fetch (typed client generated from the API), expo-secure-store, expo-sqlite with SQLCipher, expo-audio, expo-notifications, LiveKit (`@livekit/react-native`), i18next.

---

## Getting started

**Prerequisites:**
- Node.js 24+.
- The API running (see [SmartDoc-BE](https://github.com/Chumexxx/SmartDoc-BE#getting-started)).
- For a device build: Android Studio with an emulator, or Xcode on macOS, or an [EAS](https://docs.expo.dev/build/introduction/) account.

```bash
npm install
npx expo run:android      # or: npx expo run:ios (a development build; Expo Go can't run calls)
npm run web:preview       # quick UI preview in a browser at http://localhost:8081 (no calls or push)
```

**API URL.** The default is `http://10.0.2.2:4000` on the Android emulator and `http://localhost:4000` elsewhere. For a physical phone or production, set `EXPO_PUBLIC_API_URL`, for example `http://192.168.1.20:4000` or `https://api.smartdoc.ng`.

**Signing in without a password (patients).** The sign-in screen offers:
- **Google:** set the `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` values; the same ids go in the API's `GOOGLE_CLIENT_IDS`.
- **Apple:** iPhone only. It needs the "Sign in with Apple" capability on the app id; `usesAppleSignIn` is already set.
- **Phone number:** the code arrives on WhatsApp or by SMS.
- **A link to chat on WhatsApp.**

Google and Apple sign-in need a development build. Patients also get a **Medicines** screen (dose reminders) and answer their doctor's **check-ins** from the home screen.

**Error reporting.** Set `EXPO_PUBLIC_SENTRY_DSN` for staging and production builds to report JavaScript errors and native crashes to Sentry (other settings are in `.env.example`). A crash shows a recovery screen with a reference id and the 112 emergency number. No screenshots, view hierarchy, request bodies, console output or URL query strings are sent, and users are identified by id and role only. To upload source maps from EAS builds, add `SENTRY_AUTH_TOKEN` as an EAS secret and allow `@sentry/cli`'s install script (`npm install-scripts approve @sentry/cli`).

**Demo accounts.** Run `npm run db:seed` in SmartDoc-BE; the logins are in `SmartDoc-BE/DEMO_ACCOUNTS.md` (git-ignored, one shared password that changes on each run). Two-step verification is off on demo accounts.


Development is test-driven: see [CONTRIBUTING.md](CONTRIBUTING.md) for writing the test first, how the screen tests work, and what CI requires before merging.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Expo dev server |
| `npm run android` / `npm run ios` | Build and run a development build |
| `npm run web:preview` | Browser preview on port 8081 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Jest unit tests (offline outbox and sync) |
| `npm run api:types` | Regenerate `src/api/schema.d.ts` from `../SmartDoc-BE/openapi.json` |

## What each role gets

- **Patients:**
  - AI health check in English, Pidgin, Yorùbá, Hausa or Igbo, with voice notes, photos and short videos;
  - the emergency "call 112" banner;
  - payment;
  - voice and video calls with the doctor;
  - appointments, prescriptions, the medical profile and per-hospital consent;
  - data export and account deletion.
- **Doctors:**
  - queue and on/off duty;
  - accepting cases, chat and calls;
  - the case sheet: AI handover note, triage override, prescribing;
  - schedule;
  - **patient records**: the whole history from every hospital, with the access basis and when access ends;
  - **My hospitals** (Profile): several hospitals on one account, leave any, join another by invitation.
- **Hospitals:** live dashboard, cases, consenting patients, and the Doctors tab: active and former doctors, licence checks, removing access with a reason, invitations (doctors and co-administrators), settings, and closing the hospital.
- **Admins:**
  - a home screen with 7-, 30- or 90-day KPIs and their change against the previous period;
  - response times (median and share within the triage target) and the live queue;
  - the needs-attention queue with *on time / due soon / overdue* badges;
  - verification (including closing a hospital), users and the audit trail;
  - the **support desk**: queue views, each request with replies, saved replies, internal notes, status, priority and assignment, plus a performance summary.

  The full analytics suite, CSV exports, bulk desk actions and the help-centre editor are on the web console.
- **Everyone:** two-step verification (optional, with recovery codes), Help & support (help centre, requests with attachments, replies, rating), and a contact form when signed out.

## Project layout

Screens never call the API directly: `screens/` → `hooks/` (React Query) → `services/` → `api/http.ts`. The services, hooks and types match the web app's.

| Folder | What lives there |
|---|---|
| `app/` | File-based routes; `app/(tabs)/_layout.tsx` decides which tabs each role sees |
| `src/screens/` | Screens by area: auth, patient, doctor, hospital, admin (incl. the support desk), profile, support and help, consultation |
| `src/components/` | Shared pieces: sheets, chips, rows, Markdown, two-step forms and recovery codes |
| `src/hooks/` | Queries and mutations; `offline.ts` falls back to the on-device cache when there's no signal |
| `src/services/` | Every endpoint call, grouped by area |
| `src/api/` | `http.ts` (client, session, uploads, downloads), `errors.ts`, generated `schema.d.ts` |
| `src/types/` | Shared API types |
| `src/offline/` | Encrypted cache and the message outbox |
| `src/calls/`, `src/push.ts`, `src/realtime.tsx` | LiveKit calls, push notifications, Socket.IO |
| `src/ui/`, `src/i18n/` | Design system; translations |

## Offline

- Messages, voice notes and photos always go through an outbox (`src/offline/outbox.ts`). Each item gets an idempotency key on the phone.
- When the network returns, the outbox sends items oldest first, per consultation. The server de-duplicates by key, so a retry never posts twice.
- Consultations, messages, prescriptions and appointments are cached and can be read offline.

## Security on the device

- **Tokens:** the refresh token is kept in the iOS Keychain / Android Keystore (`expo-secure-store`, this device only, readable only while unlocked). The access token stays in memory.
- **Offline cache:** encrypted with SQLCipher. Its key is generated on the device and kept in SecureStore. Signing out wipes it along with the outbox. An admin can also sign a lost phone out remotely.
- **Push notifications** never carry clinical details. Opening one loads the details over an authenticated connection.
- **Backups:** Android app-data backup is disabled (`allowBackup: false`).

## Calls

Calls use LiveKit through `@livekit/react-native` and need a development or production build (`npx expo run:android`, `npx expo run:ios` or an EAS build).

**Expo Go works for everything except calls.** Expo Go doesn't include the WebRTC native module, so the app detects that (`src/calls/support.ts`) and never loads LiveKit there. Starting or receiving a call shows a notice instead. Push notifications also need a development build on Android (SDK 53 and later), so the `expo-notifications` warnings in Expo Go are expected. An incoming call shows a ringing sheet in the app and arrives as a high-priority push notification when the app is in the background.

## Keeping the client in sync with the API

```bash
# in SmartDoc-BE
npm run openapi:write
# here
npm run api:types
npm run typecheck
```

## Before release

- **Native features:** run native builds, push delivery, the audio recorder and LiveKit calls on real devices (`npx expo run:android` / `run:ios`, or EAS Build).
- **Push credentials:** add your EAS project ID under `expo.extra.eas.projectId` in `app.json`, and the FCM and APNs credentials in EAS.
- **Translations:** have native speakers review the machine-drafted Pidgin, Yorùbá, Hausa and Igbo text in `src/i18n/nigerian.ts`.
