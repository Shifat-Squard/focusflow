import { useEffect, useRef, useCallback } from 'react';
import { AppState, AppStateStatus, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useTimerStore } from '@/store/useTimerStore';
import { SoundService } from '@/services/SoundService';
import { notifyPhaseComplete } from '@/services/NotificationService';
import type { TimerMode } from '@/types';

/**
 * useTimerEngine
 *
 * Drives the countdown while the timer is running.
 *
 * Design notes:
 * - Uses a 1s interval for UI updates, but corrects drift on app foregrounding
 *   using a wall-clock timestamp. This keeps the timer accurate even when
 *   React Native timers are throttled in the background.
 * - On phase completion, triggers haptic feedback and stops ambient sound.
 * - When entering a focus phase (running), starts ambient sound if enabled.
 * - When leaving focus (pause/complete/switch), stops ambient sound.
 */
export function useTimerEngine() {
  const status = useTimerStore((s) => s.status);
  const mode = useTimerStore((s) => s.mode);
  const timeRemaining = useTimerStore((s) => s.timeRemaining);
  const ambientSoundEnabled = useTimerStore((s) => s.settings.ambientSoundEnabled);
  const ambientSoundType = useTimerStore((s) => s.settings.ambientSoundType);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastTickAtRef = useRef<number | null>(null);
  const prevStatusRef = useRef(status);
  const prevModeRef = useRef(mode);

  const clear = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    lastTickAtRef.current = null;
  }, []);

  // Tick loop
  useEffect(() => {
    if (status !== 'running') {
      clear();
      return;
    }

    lastTickAtRef.current = Date.now();

    intervalRef.current = setInterval(() => {
      const now = Date.now();
      const last = lastTickAtRef.current ?? now;
      const elapsedMs = now - last;
      // Only tick if at least ~900ms have passed (guards against double-fires).
      if (elapsedMs < 900) return;

      // Compute how many whole seconds elapsed. Usually 1, but if the JS
      // thread was throttled (background) we catch up.
      const steps = Math.floor(elapsedMs / 1000);
      if (steps <= 0) return;

      lastTickAtRef.current = last + steps * 1000;

      // Apply ticks one by one so phase-completion logic runs correctly.
      for (let i = 0; i < steps; i++) {
        if (useTimerStore.getState().status !== 'running') break;
        useTimerStore.getState().tick();
      }
      // Completion haptics are handled by the status-transition effect below.
    }, 1000);

    return clear;
  }, [status, clear]);

  // Wall-clock correction when returning to foreground.
  useEffect(() => {
    const handleAppState = (next: AppStateStatus) => {
      if (next !== 'active') return;
      const s = useTimerStore.getState();
      if (s.status !== 'running' || !lastTickAtRef.current) return;

      const now = Date.now();
      const elapsedSeconds = Math.floor((now - lastTickAtRef.current) / 1000);
      if (elapsedSeconds <= 0) return;

      lastTickAtRef.current = now;
      for (let i = 0; i < elapsedSeconds; i++) {
        if (useTimerStore.getState().status !== 'running') break;
        useTimerStore.getState().tick();
      }
    };

    const sub = AppState.addEventListener('change', handleAppState);
    return () => sub.remove();
  }, []);

  // Ambient sound: play during focus when running, stop otherwise.
  useEffect(() => {
    const shouldPlay = status === 'running' && mode === 'focus' && ambientSoundEnabled;
    if (shouldPlay) {
      void SoundService.play(ambientSoundType);
    } else {
      void SoundService.stop();
    }
  }, [status, mode, ambientSoundEnabled, ambientSoundType]);

  // Phase completion feedback when status transitions to 'completed'.
  // NOTE: completePhase() has already advanced `mode` to the *next* phase by the
  // time this runs, so `mode` here is "what's next" — which is exactly what the
  // haptic + background notification should describe.
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (prev === 'running' && status === 'completed') {
      void fireCompletionFeedback(mode);
    }
  }, [status, mode]);

  // Keep the screen awake while a session is running (in-app).
  useEffect(() => {
    const tag = 'focusflow-timer';
    if (status === 'running') {
      void activateKeepAwakeAsync(tag).catch(() => {});
    } else {
      void deactivateKeepAwake(tag).catch(() => {});
    }
    return () => {
      void deactivateKeepAwake(tag).catch(() => {});
    };
  }, [status]);

  // Stop sound on unmount.
  useEffect(() => {
    return () => {
      void SoundService.stop();
    };
  }, []);

  // Expose a small debug surface (useful in dev).
  return {
    status,
    mode,
    timeRemaining,
    isRunning: status === 'running',
  };
}

async function fireCompletionFeedback(nextMode: TimerMode) {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // Fallback for environments without haptics support.
    Vibration.vibrate([0, 250, 100, 250]);
  }

  // Haptics are invisible once the app is backgrounded, which is the common case
  // for a phase that ends during a break. This was defined but never wired up, so
  // backgrounded sessions silently rolled into the next phase.
  await notifyPhaseComplete(nextMode);
}
