import { Platform, NativeModules, Linking, Alert } from 'react-native';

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

const { FloatingTimer } = NativeModules as {
  FloatingTimer?: {
    checkOverlayPermission: () => Promise<boolean>;
    requestOverlayPermission: () => Promise<boolean>;
    checkPiPSupported: () => Promise<boolean>;
  };
};

export async function checkOverlayPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    if (FloatingTimer?.checkOverlayPermission) {
      return FloatingTimer.checkOverlayPermission();
    }
    // Fallback: assume not granted if native module isn't linked yet.
    return false;
  }

  if (Platform.OS === 'ios') {
    if (FloatingTimer?.checkPiPSupported) {
      return FloatingTimer.checkPiPSupported();
    }
    // PiP is generally supported on iOS 14+ iPhones/iPads, but we still
    // gate on the native check so we don't promise what we can't deliver.
    return false;
  }

  return false;
}

export async function requestOverlayPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    if (FloatingTimer?.requestOverlayPermission) {
      return FloatingTimer.requestOverlayPermission();
    }

    // Manual fallback: open the overlay settings screen for this package.
    // The native module should handle this; this is a last resort.
    Alert.alert(
      'Permission needed',
      'FocusFlow needs "Display over other apps" permission to show the floating timer while you use other apps.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Open Settings',
          onPress: () => {
            // Opens the app's overlay-permission settings page.
            // On most Android versions this resolves correctly.
            Linking.openSettings();
          },
        },
      ],
    );
    return false;
  }

  if (Platform.OS === 'ios') {
    // iOS PiP doesn't require a runtime permission prompt; it requires
    // capability + user-initiated start. If unsupported, explain clearly.
    const supported = await checkOverlayPermission();
    if (!supported) {
      Alert.alert(
        'Picture-in-Picture unavailable',
        'Floating timer on iOS uses Picture-in-Picture. This device or OS version does not support it. You can still use the in-app timer and Live Activity (iOS 16.1+).',
      );
    }
    return supported;
  }

  return false;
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
