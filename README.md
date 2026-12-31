# FocusFlow v2

> **Study. Recall. Rest. Repeat.**

Focus & active-recall timer built with **Expo (React Native 0.79)**, **TypeScript**, **Zustand**, **Supabase**, a custom **Android floating overlay service**, and automated **GitHub Actions** APK builds.

## What's in v2.0

- **FocusFlow v2 Icon & Launch Animation**: Updated icon/splash with an intro animation that docks into a persistent top-left floating badge in the Android APK.
- **FocusFlow Hub**: Slide-in top-right menu with **Analytics**, **Sign In / Account & Sync**, **Profile** (real stats & guest mode), and **About Us** (with `What's new in v2.0` changelog modal).
- **Focus → Memorize → Break** timer with wall-clock drift correction, cycle tracking, smart early-stop prompt, haptics, and ambient sound.
- **Android Floating Timer Overlay** (`native/android/`): Android 14+ support, smart panel clamping, outside-tap dismiss, shortened `Open` / `Remove` actions, and throttled notifications.
- **Low-Power Optimizations**: Eliminated per-second full-screen re-renders, throttled `AsyncStorage` writes (with immediate background flush), fixed overlay permission looping, and paused idle animations in background.
- **Supabase Auth & Offline-First Sync**: Works 100% locally without an account; queues edits and syncs when signed in.

## Download

- **[Download FocusFlow v2.0.0 APK (Direct)](https://github.com/Shifat-Squard/focusflow/releases/download/v2.0.0/FocusFlow-v2.0.0.apk)** *(Android `arm64-v8a`, ~36 MB)*
- [All Releases & Release Notes](https://github.com/Shifat-Squard/focusflow/releases/tag/v2.0.0)

Install the downloaded `.apk` directly on your Android phone (no Metro server or unzipping required).

## Developer & Community

- **Developer:** Syed Ahmad Shifat
- **Community:** [quorum-study-social.lovable.app](https://quorum-study-social.lovable.app/)

