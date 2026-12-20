import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import type { TimerMode } from '@/types';
import { MODE_LABELS } from '@/types';

/**
 * Local notifications for phase transitions.
 *
 * These complement the floating timer: when the app is backgrounded and a
 * phase ends, a local notification tells the user what's next.
 *
 * Note: on Android 13+ you must request POST_NOTIFICATIONS at runtime.
 * expo-notifications handles this via requestPermissionsAsync().
 */

const CHANNEL_ID = 'phase-transitions';

Notifications.setNotificationHandler({
  // Called at delivery time. If the user is looking at FocusFlow we already show
  // the ring, the haptic and the next-phase UI, so don't stack a banner on top.
  handleNotification: async () => {
    const foreground = AppState.currentState === 'active';
    return {
      shouldShowAlert: true,
      shouldShowBanner: !foreground,
      shouldShowList: !foreground,
      shouldPlaySound: !foreground,
      shouldSetBadge: false,
    };
  },
});

/** null = never asked. Cached so we never re-prompt on every phase change. */
let permissionCache: boolean | null = null;

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') {
      permissionCache = true;
      return true;
    }
    // Already answered once (denied/provisional): respect it, don't nag.
    if (existing !== 'undetermined') {
      permissionCache = false;
      return false;
    }
    const { status } = await Notifications.requestPermissionsAsync();
    permissionCache = status === 'granted';
    return permissionCache;
  } catch {
    permissionCache = false;
    return false;
  }
}

export function hasNotificationPermission(): boolean {
  return permissionCache === true;
}

export async function notifyPhaseComplete(nextMode: TimerMode): Promise<void> {
  try {
    // Use the cached answer; the prompt belongs to app start, not to a phase
    // boundary that may fire while the app is backgrounded.
    if (permissionCache === null) {
      const granted = await requestNotificationPermission();
      if (!granted) return;
    } else if (!permissionCache) {
      return;
    }

    const title =
      nextMode === 'focus'
        ? 'Break over — back to focus'
        : nextMode === 'memorize'
        ? 'Time to recall'
        : nextMode === 'longBreak'
        ? 'Long break time'
        : 'Break time';

    const body = `Next up: ${MODE_LABELS[nextMode]}.`;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        vibrate: [0, 250, 100, 250],
        autoDismiss: true,
      },
      // In expo-notifications SDK 53 the Android channel is selected on the
      // TRIGGER, not the content. Passing `null` (as this used to) delivered on
      // the default channel, which silently ignored the importance, vibration and
      // light-color configuration from configureAndroidChannel(). A bare
      // `{ channelId }` object is a ChannelAwareTriggerInput: fire immediately on
      // that channel.
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  } catch (e) {
    console.warn('[NotificationService] Failed to send notification', e);
  }
}

export async function configureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Phase transitions',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 100, 250],
      lightColor: '#B8FF5C',
      sound: 'default',
    });
  } catch (e) {
    console.warn('[NotificationService] Failed to configure channel', e);
  }
}
