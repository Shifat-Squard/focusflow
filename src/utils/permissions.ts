import { Platform, Linking, Alert } from 'react-native';
import {
  checkOverlayPermission as checkOverlayPermissionNative,
  requestOverlayPermission as requestOverlayPermissionNative,
  isNativeModuleAvailable,
} from '@/native/FloatingTimer';

/**
 * Overlay permission helpers.
 *
 * Android: SYSTEM_ALERT_WINDOW is a special permission. The user must grant it
 *          via Settings.ACTION_MANAGE_OVERLAY_PERMISSION. We can check it via
 *          the native module (Settings.canDrawOverlays) and deep-link to the
 *          settings screen when needed.
 *
 * iOS: There is no "draw over other apps" permission. The floating timer uses
 *      Picture-in-Picture (AVPictureInPictureController), which requires the
 *      "Audio, AirPlay, and Picture in Picture" background mode capability.
 *      PiP availability is checked at runtime (device/support).
 */

const NO_MODULE_MESSAGE =
  'The floating timer needs a custom app build (it is not available in Expo Go).';

export async function checkOverlayPermission(): Promise<boolean> {
  // Single source of truth: the bridge in src/native/FloatingTimer.ts. This used
  // to be a second, independent NativeModules lookup, which could disagree with
  // the service layer (stale snapshot, different iOS/Android branching).
  if (!isNativeModuleAvailable()) return false;
  try {
    return await checkOverlayPermissionNative();
  } catch {
    return false;
  }
}

/**
 * Opens the Android "Display over other apps" settings screen.
 *
 * IMPORTANT: a `true` return means "the user was taken to Settings and the grant
 * was confirmed". When the native module cannot report back, this returns false
 * so callers never mistake an opened screen for a granted permission.
 */
export async function requestOverlayPermission(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    // iOS PiP doesn't require a runtime permission prompt; it requires
    // capability + user-initiated start. If unsupported, explain clearly.
    const supported = await checkOverlayPermission();
    if (!supported) {
      Alert.alert(
        'Picture-in-Picture unavailable',
        isNativeModuleAvailable()
          ? 'Floating timer on iOS uses Picture-in-Picture. This device or OS version does not support it. You can still use the in-app timer and Live Activity (iOS 16.1+).'
          : NO_MODULE_MESSAGE,
      );
    }
    return supported;
  }

  if (!isNativeModuleAvailable()) {
    Alert.alert('Permission needed', NO_MODULE_MESSAGE);
    return false;
  }

  let prompted = false;
  try {
    prompted = await requestOverlayPermissionNative();
  } catch {
    // Manual fallback: open the app's system settings page as a last resort.
    Alert.alert(
      'Permission needed',
      'FocusFlow needs "Display over other apps" permission to show the floating timer while you use other apps.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Open Settings',
          onPress: () => {
            void Linking.openSettings();
          },
        },
      ],
    );
    return false;
  }

  if (!prompted) return false;

  // Trust only a real check after the settings round-trip.
  return checkOverlayPermission();
}

/**
 * User-facing explanation shown before the permission prompt.
 * Keep it honest and specific — users grant this more readily when they
 * understand why.
 */
export function getOverlayPermissionRationale(): { title: string; body: string; cta: string } {
  if (Platform.OS === 'android') {
    return {
      title: 'Keep your timer visible',
      body:
        'FocusFlow uses a small floating bubble that stays on top of other apps so you can see your remaining time while you read, take notes, or browse. Android calls this "Display over other apps." FocusFlow never reads or records what\'s on your screen.',
      cta: 'Allow overlay',
    };
  }

  return {
    title: 'Keep your timer visible',
    body:
      'On iOS, FocusFlow uses Picture-in-Picture to keep your timer visible while you use other apps. You can also pin a Live Activity to your Lock Screen and Dynamic Island.',
    cta: 'Enable floating timer',
  };
}
