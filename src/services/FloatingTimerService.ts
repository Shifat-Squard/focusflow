import { AppState, AppStateStatus, Platform } from 'react-native';
import { useTimerStore } from '@/store/useTimerStore';
import type { FloatingTimerPayload } from '@/types';
import {
  addFloatingTimerListener,
  checkOverlayPermission,
  hideFloatingTimer,
  isNativeModuleAvailable,
  requestOverlayPermission,
  showFloatingTimer,
  updateFloatingTimer,
  FloatingTimerEvents,
} from '@/native/FloatingTimer';

/**
 * FloatingTimerService
 *
 * Orchestrates the system overlay (Android bubble / iOS PiP) and keeps it in
 * sync with the Zustand timer store. This is the only place in the app that
 * should call the native floating-timer bridge directly.
 *
 * Responsibilities:
 * - Show/hide the overlay based on timer status + app foreground state.
 * - Push timer updates (every tick) to the native overlay.
 * - Listen for overlay interactions (play/pause/stop/skip) and dispatch them
 *   back into the store.
 * - Track "interruption" when the app goes to background WITHOUT the overlay
 *   visible (per product spec).
 *
 * Permission policy (important):
 * SYSTEM_ALERT_WINDOW is a special permission that can only be granted from a
 * system Settings screen. Launching that screen is therefore a *disruptive*
 * action: doing it from a state-sync path means the user gets thrown out of the
 * app, and because every store change re-enters the same path it becomes an
 * infinite Settings loop.
 *
 * So: nothing in here ever opens Settings on its own. `sync()`/`show()` only
 * *check* the cached permission state, and `promptPermission()` is the single
 * entry point that may open Settings — and it must be called from an explicit
 * user gesture. Checks are cached and de-duplicated so the per-second timer
 * tick cannot spam the native bridge.
 */

export type OverlayPermissionState = 'unknown' | 'granted' | 'denied';

/** How long a permission check result stays trusted before we re-query native. */
const PERMISSION_CACHE_MS = 4000;
/** Minimum gap between two Settings launches, as a hard safety net. */
const PROMPT_COOLDOWN_MS = 15000;

class FloatingTimerServiceImpl {
  private listeners: Array<{ remove: () => void }> = [];
  private appState: AppStateStatus = AppState.currentState;
  private storeUnsubscribe: (() => void) | null = null;
  private appStateSubscription: { remove: () => void } | null = null;
  private overlayVisible = false;
  private lastPayloadKey = '';

  private permission: OverlayPermissionState = 'unknown';
  private permissionCheckedAt = 0;
  private permissionInFlight: Promise<boolean> | null = null;
  private showInFlight = false;
  private prompting = false;
  private lastPromptAt = 0;
  private lastSyncSignature = '';

  init() {
    this.teardown();
    this.registerNativeListeners();
    this.registerAppStateListener();
    this.registerStoreSubscription();
    // Prime the permission cache without ever prompting.
    void this.refreshPermission();
  }

  teardown() {
    this.listeners.forEach((l) => l.remove());
    this.listeners = [];
    this.storeUnsubscribe?.();
    this.storeUnsubscribe = null;
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
    this.permissionInFlight = null;
    this.showInFlight = false;
    this.prompting = false;
    this.lastSyncSignature = '';
  }

  isAvailable(): boolean {
    return isNativeModuleAvailable();
  }

  getPermissionState(): OverlayPermissionState {
    return this.permission;
  }

  /**
   * Re-read the real system permission state. Cached and de-duplicated, and
   * never launches Settings. Returns true only when the permission is granted.
   */
  async refreshPermission(force = false): Promise<boolean> {
    if (!this.isAvailable()) {
      this.permission = 'denied';
      this.permissionCheckedAt = Date.now();
      return false;
    }
    const fresh = Date.now() - this.permissionCheckedAt < PERMISSION_CACHE_MS;
    if (this.permission !== 'unknown' && fresh && !force) {
      return this.permission === 'granted';
    }
    if (this.permissionInFlight) return this.permissionInFlight;

    const p = (async () => {
      try {
        const granted = await checkOverlayPermission();
        this.permission = granted ? 'granted' : 'denied';
      } catch {
        this.permission = 'denied';
      } finally {
        this.permissionCheckedAt = Date.now();
        this.permissionInFlight = null;
      }
      return this.permission === 'granted';
    })();

    this.permissionInFlight = p;
    return p;
  }

  /**
   * The ONLY path allowed to open the system Settings screen. Call this from a
   * user-initiated control (the permission card CTA or the settings toggle).
   *
   * @returns true if the permission ended up granted.
   */
  async promptPermission(): Promise<boolean> {
    if (Platform.OS === 'ios') {
      // iOS has no runtime grant for PiP; it is a capability.
      return this.refreshPermission(true);
    }
    if (this.prompting) return this.permission === 'granted';

    const alreadyGranted = await this.refreshPermission(true);
    if (alreadyGranted) return true;

    // Safety net: if we already bounced the user to Settings very recently and
    // they came back without granting, do not yank them out again.
    if (Date.now() - this.lastPromptAt < PROMPT_COOLDOWN_MS) {
      return false;
    }
    this.lastPromptAt = Date.now();
    this.prompting = true;

    try {
      await requestOverlayPermission();
    } catch {
      // Bridge not linked, or no foreground activity to launch from.
    } finally {
      this.prompting = false;
    }

    // Trust only a real check, never the "settings screen opened" signal.
    return this.refreshPermission(true);
  }

  /** Show the overlay. Never prompts for permission. */
  async show(): Promise<boolean> {
    if (this.showInFlight) return this.overlayVisible;
    const granted = await this.refreshPermission();
    if (!granted) return false;

    this.showInFlight = true;
    try {
      const payload = this.buildPayload();
      const ok = await showFloatingTimer(payload);
      this.overlayVisible = ok;
      this.lastPayloadKey = this.payloadKey(payload);
      return ok;
    } catch {
      this.overlayVisible = false;
      return false;
    } finally {
      this.showInFlight = false;
    }
  }

  async hide(): Promise<void> {
    try {
      await hideFloatingTimer();
    } catch {
      // Native module missing / service already stopped.
    }
    this.overlayVisible = false;
    this.lastPayloadKey = '';
  }

  async sync(): Promise<void> {
    const state = useTimerStore.getState();
    const { settings, status } = state;

    const shouldShow =
      settings.floatingTimerEnabled && (status === 'running' || status === 'paused');

    if (!shouldShow) {
      if (this.overlayVisible) await this.hide();
      return;
    }

    // Gate on the real permission. A denied/unknown state must never reach the
    // native show() call, because that is what used to trigger the Settings
    // relaunch loop.
    const granted = await this.refreshPermission();
    if (!granted) {
      if (this.overlayVisible) await this.hide();
      return;
    }

    if (!this.overlayVisible) {
      await this.show();
      return;
    }

    const payload = this.buildPayload();
    const key = this.payloadKey(payload);

    // Avoid spamming the native bridge when nothing changed.
    if (key !== this.lastPayloadKey) {
      try {
        await updateFloatingTimer(payload);
        this.lastPayloadKey = key;
      } catch {
        this.overlayVisible = false;
      }
    }
  }

  private buildPayload(): FloatingTimerPayload {
    const s = useTimerStore.getState();
    return {
      remainingSeconds: s.timeRemaining,
      totalSeconds: s.totalTime,
      mode: s.mode,
      isRunning: s.status === 'running',
      cycle: s.currentCycle,
      totalCycles: s.settings.cyclesBeforeLongBreak,
    };
  }

  private payloadKey(p: FloatingTimerPayload): string {
    // remainingSeconds changes every tick — that's the main update driver.
    return `${p.mode}|${p.isRunning ? 1 : 0}|${p.remainingSeconds}|${p.totalSeconds}|${p.cycle}|${p.totalCycles}`;
  }

  private registerNativeListeners() {
    const onPlayPause = addFloatingTimerListener(FloatingTimerEvents.PRESS_PLAY_PAUSE, () => {
      const { status, start, pause, resume } = useTimerStore.getState();
      if (status === 'running') pause('pause');
      else if (status === 'paused') resume();
      else start();
    });

    const onStop = addFloatingTimerListener(FloatingTimerEvents.PRESS_STOP, () => {
      useTimerStore.getState().requestEarlyStop();
    });

    const onSkip = addFloatingTimerListener(FloatingTimerEvents.PRESS_SKIP, () => {
      useTimerStore.getState().skipPhase();
    });

    const onDismissed = addFloatingTimerListener(FloatingTimerEvents.DISMISSED, () => {
      this.overlayVisible = false;
      // User explicitly dismissed the bubble — reflect that in settings so we
      // don't immediately resurrect it.
      useTimerStore.getState().updateSettings({ floatingTimerEnabled: false });
    });

    const onPipClosed = addFloatingTimerListener(FloatingTimerEvents.PIP_CLOSED, () => {
      this.overlayVisible = false;
      // On iOS, closing PiP is a lightweight dismissal; don't permanently flip
      // the setting, but stop pushing updates.
    });

    // Android: the native module reports the outcome of the Settings round-trip
    // here. Wire it up so the UI reacts to the *real* grant state.
    const onPermissionResult = addFloatingTimerListener(
      FloatingTimerEvents.PERMISSION_RESULT,
      (payload?: { granted?: boolean }) => {
        const granted = payload?.granted === true;
        this.permission = granted ? 'granted' : 'denied';
        this.permissionCheckedAt = Date.now();
        if (!granted) this.overlayVisible = false;
        void this.sync();
      },
    );

    [onPlayPause, onStop, onSkip, onDismissed, onPipClosed, onPermissionResult].forEach((l) => {
      if (l) this.listeners.push(l);
    });
  }

  private registerAppStateListener() {
    this.appStateSubscription = AppState.addEventListener('change', this.handleAppStateChange);
  }

  private handleAppStateChange = (next: AppStateStatus) => {
    const prev = this.appState;
    this.appState = next;

    const { status, settings } = useTimerStore.getState();
    const goingToBackground = prev === 'active' && (next === 'background' || next === 'inactive');
    const comingToForeground = (prev === 'background' || prev === 'inactive') && next === 'active';

    if (goingToBackground && status === 'running') {
      // Per spec: "If the user pauses the timer or leaves the app while the
      // floating widget is active, log this as an 'Interruption'".
      // Interpretation: leaving the app is NOT an interruption when the
      // floating widget is active (that's the whole point). It IS an
      // interruption when the widget is not active / not available.
      const overlayIsProtecting =
        settings.floatingTimerEnabled && this.overlayVisible && this.isAvailable();

      if (!overlayIsProtecting) {
        useTimerStore.getState().logInterruption('app_background');
      }

      // Make sure the overlay is visible when backgrounding (Android).
      if (settings.floatingTimerEnabled && Platform.OS === 'android') {
        void this.sync();
      }
    }

    if (comingToForeground) {
      // The user may have changed the grant in Settings while we were away, or
      // revoked it from the notification shade — re-read the truth, then sync.
      void this.refreshPermission(true).then(() => this.sync());
    }
  };

  private registerStoreSubscription() {
    // Subscribe to store changes and push updates to the native overlay.
    // Zustand's subscribe fires on every state change, so filter on a cheap
    // signature first; sync() itself is further throttled by the payload key.
    this.storeUnsubscribe = useTimerStore.subscribe((state) => {
      const signature = `${state.settings.floatingTimerEnabled}|${state.status}|${state.mode}|${state.timeRemaining}|${state.totalTime}|${state.currentCycle}|${state.settings.cyclesBeforeLongBreak}`;
      if (signature === this.lastSyncSignature) return;
      this.lastSyncSignature = signature;
      void this.sync();
    });
  }
}

export const FloatingTimerService = new FloatingTimerServiceImpl();
