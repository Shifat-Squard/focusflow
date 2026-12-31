import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { colors } from '@/theme/colors';
import { AppNavigator, navigationRef } from '@/navigation/AppNavigator';
import { FloatingTimerWidget } from '@/components/FloatingTimer';
import { LaunchLogoIntro } from '@/components/LaunchLogoIntro';
import { FloatingTimerService } from '@/services/FloatingTimerService';
import { SyncService } from '@/services/SyncService';
import { configureAndroidChannel } from '@/services/NotificationService';
import { useTimerStore } from '@/store/useTimerStore';
import { useAuthStore } from '@/store/useAuthStore';

/**
 * FocusFlow — root component.
 *
 * Responsibilities:
 * - Bootstraps the floating-timer native bridge (listeners + store sync).
 * - Initializes Supabase Auth & offline-first cloud SyncService.
 * - Configures Android notification channel for phase-transition alerts.
 * - Mounts the in-app FloatingTimerWidget so the timer remains visible
 *   across screens (and mirrors the system overlay behavior in-app).
 */
export default function App() {
  const floatingTimerEnabled = useTimerStore((s) => s.settings.floatingTimerEnabled);
  const status = useTimerStore((s) => s.status);

  useEffect(() => {
    // Initialize the native overlay bridge (no-op if native module unavailable).
    FloatingTimerService.init();
    void configureAndroidChannel();

    // Wire offline-first sync queue and restore Supabase session if configured.
    void SyncService.init(() => useAuthStore.getState().user?.id ?? null).then(() => {
      void useAuthStore.getState().initialize();
    });

    return () => {
      FloatingTimerService.teardown();
      SyncService.teardown();
    };
  }, []);

  // Show the in-app floating widget when the timer is active.
  // The system overlay (Android) / PiP (iOS) handles visibility outside the app.
  const showInAppWidget = floatingTimerEnabled && (status === 'running' || status === 'paused');

  const handleFloatingLogoPress = () => {
    if (navigationRef.isReady()) {
      navigationRef.navigate('Dashboard');
    }
  };

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <View style={styles.root}>
          <StatusBar style="light" backgroundColor={colors.bg} />
          <AppNavigator />
          <FloatingTimerWidget visible={showInAppWidget} />
          <LaunchLogoIntro onLogoPress={handleFloatingLogoPress} />
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
});
