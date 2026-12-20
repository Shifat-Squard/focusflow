# FocusFlow

Full-stack focus & active-recall timer built with **Expo (React Native 0.79)**, **TypeScript**, **Zustand**, **Supabase** (Auth + Postgres + Row Level Security), a custom **Android floating overlay service**, and **GitHub Actions** APK builds.

## Features

- **Focus → Memorize → Break** timer with wall-clock drift correction, cycle tracking, smart early-stop prompt, haptics, and ambient sound.
- **Native Android floating timer overlay** (`native/android/`), automatically injected during `expo prebuild` by [withFloatingTimer.js](plugins/withFloatingTimer.js).
- **Supabase Auth & Offline-First Sync**:
  - Works 100% locally even before Supabase keys are added.
  - Queues offline edits (settings, sessions, recall notes, interruptions, daily summaries) and syncs idempotently when signed in.
- **Recall Notes CRUD**: search, add, edit, and delete active-recall notes (`SessionLogScreen`).
- **Analytics & Streaks**: 7/14-day SVG bar chart, current/best streaks, daily goal line, and totals (`AnalyticsScreen`).
- **Account & Sync**: profile editing, daily focus goal, sync status, and manual sync trigger (`AccountScreen`).

---

## 1. Set up Supabase

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste [supabase/migrations/20261220000000_init_focusflow.sql](supabase/migrations/20261220000000_init_focusflow.sql), and click **Run**.
3. Go to **Project Settings → API** and copy:
   - **Project URL** (`EXPO_PUBLIC_SUPABASE_URL`)
   - **anon public key** (`EXPO_PUBLIC_SUPABASE_ANON_KEY`)

---

## 2. Build the Android APK on GitHub Actions

1. Create a new GitHub repository and push this folder (`focusflow/`):
   ```bash
   git init
   git add .
   git commit -m "Initial FocusFlow full-stack app"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
2. Add your Supabase keys as repository secrets:
   - **Settings → Secrets and variables → Actions → New repository secret**
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - *(Optional: leave them blank to build an offline-first APK first.)*
3. Open the **Actions** tab → **Build Android APK** (runs automatically on push to `main`, or click **Run workflow**).
4. Download the APK — there are two ways:

   **A. GitHub Release (recommended — permanent, no login needed).**
   Every successful workflow run publishes the APK as a release asset, so the newest build is always at:
   ```
   https://github.com/<your-username>/<repo-name>/releases/latest
   ```
   **B. Workflow artifact.** From the run's **Artifacts** section, download `FocusFlow-android-apk`, unzip it, and install the `.apk`. Artifacts expire after 30 days and require you to be signed in to GitHub.

5. On the phone, open the `.apk` and allow installs from this source. Requires Android 8.0+ and an **arm64** device.

> **Release APKs bundle the JavaScript** so they run standalone with no Metro server. The workflow targets `arm64-v8a` (standard modern Android phones) for fast build times — add `armeabi-v7a`/`x86_64` to `ORG_GRADLE_PROJECT_reactNativeArchitectures` if you need older devices or an emulator.
>
> **Signing:** with no keystore secret configured, release builds are signed with the Android debug keystore. That is fine for sideloading but **not** uploadable to Google Play. Because the signature differs from a keystore-signed build, **uninstall any previous FocusFlow before installing** a differently signed one. To make signing stable, add `EXPO_ANDROID_*` / `RELEASE_STORE_FILE` secrets and a `eas-key`.
>
> **Offline vs cloud:** the build log prints whether the Supabase URL was found inside the bundle. If the secrets were missing, the APK still works fully offline (timer, recall notes, analytics, streaks) with sign-in and sync disabled.

---

## 3. Local Development (optional)

```bash
cp .env.example .env
# Fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
npm install --legacy-peer-deps
npm run typecheck
npx expo prebuild --clean --platform android
npx expo run:android
```

---

## Project Structure

- `supabase/migrations/` — Postgres schema, RLS policies, signup trigger, and analytics RPC
- `native/android/` — Preserved Kotlin overlay module + XML resources copied into `android/` during prebuild
- `plugins/withFloatingTimer.js` — Expo config plugin (copies native files, updates Manifest & `MainApplication.kt`)
- `src/lib/supabase.ts` — Supabase client with AsyncStorage session persistence
- `src/store/useAuthStore.ts` — Auth & profile store
- `src/store/useTimerStore.ts` — Timer state, daily history, recall notes CRUD, and sync event hooks
- `src/services/SyncService.ts` — Persistent offline-first sync queue and remote hydration
- `src/screens/` — `DashboardScreen`, `SessionLogScreen`, `AnalyticsScreen`, `AccountScreen`, `AuthScreen`
- `.github/workflows/build-android-apk.yml` — Automated Android APK build pipeline

---

## 4. Floating timer / overlay permission model

`SYSTEM_ALERT_WINDOW` ("Display over other apps") cannot be granted by an in-app
dialog — Android only lets the user toggle it in system Settings. That makes
launching that screen a disruptive action, so the app follows a strict rule:

- `FloatingTimerService.sync()` and `show()` **only check** the cached grant. They
  never open Settings.
- `FloatingTimerService.promptPermission()` is the only path that may open Settings,
  and it is only called from an explicit user tap on the permission card. It is
  guarded by an in-flight lock and a 15s cooldown.
- The native `requestOverlayPermission()` resolves with the **real** grant state
  (read back from `Settings.canDrawOverlays()` when the Settings screen returns),
  and emits `FloatingTimer:onPermissionResult`.
- The permission card enables `floatingTimerEnabled` only after a confirmed grant.

Breaking any of these four rules re-creates an infinite Settings loop, because the
timer store ticks once per second and every tick re-enters the sync path.

## 5. Offline-first sync queue

Local edits (settings, sessions, recall notes, interruptions, daily summaries) are
queued in `AsyncStorage` under `focusflow-sync-queue-v2`. Every queued mutation is
stamped with the account that produced it:

- `owner: <userId>` — only ever written to that account.
- `owner: null` — made while signed out; adopted by the next account that syncs.

`SyncService.onUserChanged()` is called by the auth store on restore / sign-in /
sign-out. It clears the identity and cancels the pending debounced push, so a
signed-out device cannot keep retrying a dead session and a second account cannot
inherit the first one's data.
