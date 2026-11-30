# SmartDoc Mobile

The iOS and Android app for SmartDoc, built with Expo SDK 58, React Native and TypeScript, using expo-router. It covers every role the web app does:

- **Patients:** AI health check in English, Pidgin, Yoruba, Hausa or Igbo, voice notes and photos, the emergency "call 112" banner, payment, voice and video calls with the doctor, appointments, prescriptions, medical profile, hospital consent, data export.
- **Doctors:** queue, on/off duty, accepting cases, chat and calls, case sheet (AI handover note, triage override, prescribing), schedule.
- **Hospital admins and staff:** live dashboard, cases, consenting patients, team, doctor licence verification, invitations.
- **Platform admins:** hospital and doctor verification, user suspension.

## Run it

```bash
npm install
npx expo run:android      # or: npx expo run:ios — a development build is required (see "Calls")
npm run web:preview       # quick UI preview in a browser at http://localhost:8081 (no calls/push)
npm run typecheck
npm test                  # offline-outbox unit tests
```

The app talks to [SmartDoc-BE](../SmartDoc-BE). The default API URL is `http://10.0.2.2:4000` on the Android emulator and `http://localhost:4000` elsewhere. For a physical phone or production, set `EXPO_PUBLIC_API_URL` (for example `http://192.168.1.20:4000` or `https://api.smartdoc.ng`).

To regenerate the typed API client after backend changes, run `npm run openapi:write` in SmartDoc-BE, then `npm run api:types` here.

## Security on the device

- **Tokens:** the refresh token is kept in the iOS Keychain / Android Keystore (`expo-secure-store`, this device only, readable only while unlocked). The access token stays in memory.
- **Offline cache:** encrypted with SQLCipher. Its key is generated on the device and kept in SecureStore. Signing out wipes it along with the queued outbox.
- **Push notifications:** these never carry clinical details. Opening one takes you into the app, which loads the details over an authenticated connection.
- **Backups:** Android app-data backup is disabled (`allowBackup: false`).

## Offline

- Messages, voice notes and photos always go through an outbox (`src/offline/outbox.ts`). Each one gets an idempotency key on the phone.
- When the network returns, the outbox flushes oldest-first, per consultation. The server de-duplicates by key, so a retry never posts twice.
- Consultations, messages, prescriptions and appointments are cached, so they can still be read offline.

## Calls

Calls use LiveKit through `@livekit/react-native` and need a development or production build; Expo Go can't run them. In the browser preview, call buttons show a notice instead. An incoming call shows a ringing sheet in the app and arrives as a high-priority push notification when the app is in the background.

## Not verified in this environment (no Android SDK or emulator on the build machine)

- Native builds, push delivery, the native audio recorder and LiveKit calls: run them on a device with `npx expo run:android` / `run:ios`, or build with EAS.
- For push, add your EAS project ID under `expo.extra.eas.projectId` in `app.json`, and the FCM and APNs credentials in EAS.
- The Pidgin, Yoruba, Hausa and Igbo text in `src/i18n/nigerian.ts` is machine-drafted. Have native speakers review it.
