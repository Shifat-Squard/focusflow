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
 * - Request permission when the user enables the floating timer.
 * - Show/hide the overlay based on timer status + app foreground state.
 * - Push timer updates (every tick) to the native overlay.
 * - Listen for overlay interactions (play/pause/stop/skip) and dispatch them
 *   back into the store.
 * - Track "interruption" when the app goes to background WITHOUT the overlay
 *   visible (per product spec).
 */

class FloatingTimerServiceImpl {
  private listeners: Array<{ remove: () => void }> = [];
  private appState: AppStateStatus = AppState.currentState;
  private storeUnsubscribe: (() => void) | null = null;
  private appStateSubscription: { remove: () => void } | null = null;
  private overlayVisible = false;
  private lastPayloadKey = '';
  private syncInFlight = false;

  init() {
    this.teardown();
    this.registerNativeListeners();
    this.registerAppStateListener();
    this.registerStoreSubscription();
  }

  teardown() {
    this.listeners.forEach((l) => l.remove());
    this.listeners = [];
    this.storeUnsubscribe?.();
    this.storeUnsubscribe = null;
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
  }

  isAvailable(): boolean {
    return isNativeModuleAvailable();
  }

  async ensurePermission(): Promise<boolean> {
    const granted = await checkOverlayPermission();
    if (granted) return true;
    return requestOverlayPermission();
  }

  async show(allowPrompt = true): Promise<boolean> {
    const granted = allowPrompt
      ? await this.ensurePermission()
      : await checkOverlayPermission();
    if (!granted) return false;
    const payload = this.buildPayload();
    const ok = await showFloatingTimer(payload);
    this.overlayVisible = ok;
    this.lastPayloadKey = this.payloadKey(payload);
    return ok;
  }

  async hide(): Promise<void> {
    await hideFloatingTimer();
    this.overlayVisible = false;
    this.lastPayloadKey = '';
  }

  async sync(): Promise<void> {
    if (this.syncInFlight) return;
    this.syncInFlight = true;
    try {
      const state = useTimerStore.getState();
      const { settings, status } = state;

      const shouldShow =
        settings.floatingTimerEnabled &&
        (status === 'running' || status === 'paused');

      if (!shouldShow) {
        if (this.overlayVisible) await this.hide();
        return;
      }

      const payload = this.buildPayload();
      const key = this.payloadKey(payload);

      if (!this.overlayVisible) {
        // Never auto-open Android Settings on every tick; only check silently.
        await this.show(false);
        return;
      }

      // Avoid spamming the native bridge when nothing changed.
      if (key !== this.lastPayloadKey) {
        await updateFloatingTimer(payload);
        this.lastPayloadKey = key;
      }
    } finally {
      this.syncInFlight = false;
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

    [onPlayPause, onStop, onSkip, onDismissed, onPipClosed].forEach((l) => {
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
      // Sync overlay state when returning to the app.
      void this.sync();
    }
  };

  private registerStoreSubscription() {
    // Subscribe to store changes and push updates to the native overlay.
    // Skip work completely when the overlay is disabled/hidden and timer is idle.
    this.storeUnsubscribe = useTimerStore.subscribe((state) => {
      if (!this.overlayVisible && (!state.settings.floatingTimerEnabled || state.status === 'idle' || state.status === 'completed')) {
        return;
      }
      void this.sync();
    });
  }
}

export const FloatingTimerService = new FloatingTimerServiceImpl();
