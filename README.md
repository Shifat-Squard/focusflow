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
4. When it finishes, download **FocusFlow-android-apk** from the run's **Artifacts** section, unzip it, and install the `.apk` on your Android phone.

> **Note:** Release APKs bundle the JavaScript code so they run standalone with no Metro server required. The workflow targets `arm64-v8a` (standard modern Android phones) for fast build times.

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
