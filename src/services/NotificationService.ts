import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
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

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function requestNotificationPermission(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

export async function notifyPhaseComplete(nextMode: TimerMode): Promise<void> {
  try {
    const granted = await requestNotificationPermission();
    if (!granted) return;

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
      },
      trigger: null, // fire immediately
    });
  } catch (e) {
    console.warn('[NotificationService] Failed to send notification', e);
  }
}

export async function configureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('phase-transitions', {
    name: 'Phase transitions',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 100, 250],
    lightColor: '#B8FF5C',
    sound: 'default',
  });
}
