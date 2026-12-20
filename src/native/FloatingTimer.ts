import { NativeModules, NativeEventEmitter, Platform, EmitterSubscription } from 'react-native';
import type { FloatingTimerPayload } from '@/types';

/**
 * Low-level bridge to the native floating-timer implementation.
 *
 * Android: `FloatingTimerModule` (Kotlin) manages a SYSTEM_ALERT_WINDOW overlay
 *          via a foreground Service + WindowManager.
 * iOS:     `FloatingTimerPiP` (Swift) manages an AVPictureInPictureController
 *          that renders the timer into a video layer.
 *
 * Both expose the same JS surface so the rest of the app doesn't branch.
 */

export interface FloatingTimerNativeModule {
  checkOverlayPermission(): Promise<boolean>;
  requestOverlayPermission(): Promise<boolean>;
  /** Android: show the overlay bubble. iOS: start PiP. */
  show(payload: FloatingTimerPayload): Promise<boolean>;
  /** Android: hide the overlay bubble. iOS: stop PiP. */
  hide(): Promise<boolean>;
  /** Push a state update to the visible bubble/PiP frame. */
  update(payload: FloatingTimerPayload): Promise<void>;
  /** iOS only: whether PiP is supported on this device. */
  checkPiPSupported?(): Promise<boolean>;
  /** Android only: whether the overlay is currently visible. */
  isShowing?(): Promise<boolean>;
}

const LINKING_ERROR =
  `FocusFlow FloatingTimer native module is not linked. ` +
  `This is expected when running in Expo Go. ` +
  `Build a development client with \`npx expo run:android\` or \`npx expo run:ios\`.\n` +
  `The in-app timer will still work; only the system overlay is unavailable.`;

const NativeFloatingTimer: FloatingTimerNativeModule | undefined =
  (NativeModules as { FloatingTimer?: FloatingTimerNativeModule }).FloatingTimer;

function getModule(): FloatingTimerNativeModule {
  if (!NativeFloatingTimer) {
    throw new Error(LINKING_ERROR);
  }
  return NativeFloatingTimer;
}

export function isNativeModuleAvailable(): boolean {
  return Boolean(NativeFloatingTimer);
}

/** Event names emitted by the native side. */
export const FloatingTimerEvents = {
  /** User tapped the bubble (Android) or PiP play/pause control (iOS). */
  PRESS_PLAY_PAUSE: 'FloatingTimer:onPlayPause',
  /** User tapped "Stop" in the expanded bubble / PiP. */
  PRESS_STOP: 'FloatingTimer:onStop',
  /** User tapped "Skip" in the expanded bubble. */
  PRESS_SKIP: 'FloatingTimer:onSkip',
  /** User tapped the bubble body (open app). */
  PRESS_OPEN_APP: 'FloatingTimer:onOpenApp',
  /** Android: user dismissed the overlay via the close target. */
  DISMISSED: 'FloatingTimer:onDismissed',
  /** iOS: PiP controller closed by the user. */
  PIP_CLOSED: 'FloatingTimer:onPipClosed',
  /** Android: permission result returned from settings screen. */
  PERMISSION_RESULT: 'FloatingTimer:onPermissionResult',
} as const;

export type FloatingTimerEventName =
  (typeof FloatingTimerEvents)[keyof typeof FloatingTimerEvents];

let emitter: NativeEventEmitter | null = null;

function getEmitter(): NativeEventEmitter {
  if (!NativeFloatingTimer) {
    throw new Error(LINKING_ERROR);
  }
  if (!emitter) {
    // NativeEventEmitter requires a native module on iOS; on Android it works
    // with null but passing the module is the cross-platform safe form.
    emitter = new NativeEventEmitter(NativeFloatingTimer as any);
  }
  return emitter;
}

export function addFloatingTimerListener(
  event: FloatingTimerEventName,
  handler: (payload?: any) => void,
): EmitterSubscription | null {
  if (!isNativeModuleAvailable()) return null;
  return getEmitter().addListener(event, handler);
}

export async function checkOverlayPermission(): Promise<boolean> {
  if (!NativeFloatingTimer) return false;
  if (Platform.OS === 'ios') {
    return NativeFloatingTimer.checkPiPSupported?.() ?? false;
  }
  return NativeFloatingTimer.checkOverlayPermission();
}

export async function requestOverlayPermission(): Promise<boolean> {
  if (!NativeFloatingTimer) return false;
  return getModule().requestOverlayPermission();
}

export async function showFloatingTimer(payload: FloatingTimerPayload): Promise<boolean> {
  if (!NativeFloatingTimer) {
    console.warn('[FloatingTimer] Native module unavailable; overlay not shown.');
    return false;
  }
  return getModule().show(payload);
}

export async function hideFloatingTimer(): Promise<boolean> {
  if (!NativeFloatingTimer) return false;
  return getModule().hide();
}

export async function updateFloatingTimer(payload: FloatingTimerPayload): Promise<void> {
  if (!NativeFloatingTimer) return;
  return getModule().update(payload);
}
