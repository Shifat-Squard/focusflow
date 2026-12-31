import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Platform,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, modeColor } from '@/theme/colors';
import { useTimerStore } from '@/store/useTimerStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/services/SyncService';
import { useTimerEngine } from '@/hooks/useTimerEngine';
import { useInterruptionTracker } from '@/hooks/useInterruptionTracker';
import { formatDurationLabel } from '@/utils/time';
import { MODE_LABELS } from '@/types';

import { TimerRing } from '@/components/TimerRing';
import { ModeSelector } from '@/components/ModeSelector';
import { SessionControls } from '@/components/SessionControls';
import { SettingsCard } from '@/components/SettingsCard';
import { StatCard } from '@/components/StatCard';
import { InterruptionLog } from '@/components/InterruptionLog';
import { MemorizePrompt } from '@/components/MemorizePrompt';
import { FloatingTimerPermissionCard } from '@/components/FloatingTimer/FloatingTimerPermissionCard';
import { FocusFlowHub, type HubDestination } from '@/components/FocusFlowHub';

export function DashboardScreen({ navigation }: { navigation?: any }) {
  // Drive the timer tick loop.
  useTimerEngine();

  const mode = useTimerStore((s) => s.mode);
  const status = useTimerStore((s) => s.status);
  const timeRemaining = useTimerStore((s) => s.timeRemaining);
  const totalTime = useTimerStore((s) => s.totalTime);
  const currentCycle = useTimerStore((s) => s.currentCycle);
  const settings = useTimerStore((s) => s.settings);
  const pendingEarlyStop = useTimerStore((s) => s.pendingEarlyStop);
  const earlyStopMode = useTimerStore((s) => s.earlyStopMode);

  const setMode = useTimerStore((s) => s.setMode);
  const start = useTimerStore((s) => s.start);
  const pause = useTimerStore((s) => s.pause);
  const resume = useTimerStore((s) => s.resume);
  const resetPhase = useTimerStore((s) => s.resetPhase);
  const skipPhase = useTimerStore((s) => s.skipPhase);
  const requestEarlyStop = useTimerStore((s) => s.requestEarlyStop);
  const markFinishedEarly = useTimerStore((s) => s.markFinishedEarly);
  const snooze = useTimerStore((s) => s.snooze);
  const dismissEarlyStop = useTimerStore((s) => s.dismissEarlyStop);
  const ensureToday = useTimerStore((s) => s.ensureToday);
  const user = useAuthStore((s) => s.user);
  const syncStatus = useSyncStore((s) => s.status);

  const stats = useInterruptionTracker();

  useEffect(() => {
    ensureToday();
  }, [ensureToday]);

  const accent = modeColor[mode] ?? colors.accent;

  const cycleDots = useMemo(() => {
    const total = settings.cyclesBeforeLongBreak;
    return Array.from({ length: total }, (_, i) => {
      const n = i + 1;
      const completed = n < currentCycle || (n === currentCycle && (mode === 'shortBreak' || mode === 'longBreak'));
      const current = n === currentCycle && (mode === 'focus' || mode === 'memorize');
      return { n, completed, current };
    });
  }, [settings.cyclesBeforeLongBreak, currentCycle, mode]);

  const [hubOpen, setHubOpen] = useState(false);
  const menuScale = useSharedValue(1);

  const menuButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: menuScale.value }],
  }));

  const handleOpenHub = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setHubOpen(true);
  }, []);

  const handleCloseHub = useCallback(() => {
    setHubOpen(false);
  }, []);

  const handleHubNavigate = useCallback(
    (destination: HubDestination) => {
      if (destination === 'Analytics' || destination === 'Auth' || destination === 'Account' || destination === 'About') {
        navigation?.navigate?.(destination);
      }
    },
    [navigation],
  );

  const nextUpLabel = useMemo(() => {
    if (status === 'completed') return `Next: ${MODE_LABELS[mode]}`;
    if (mode === 'focus') return settings.memorizeEnabled ? 'Next: Memorize' : 'Next: Break';
    if (mode === 'memorize') return 'Next: Break';
    return 'Next: Focus';
  }, [mode, status, settings.memorizeEnabled]);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandBlock}>
            <Text style={styles.brand}>FocusFlow</Text>
            <Text style={styles.tagline}>Study. Recall. Rest. Repeat.</Text>
          </View>
          <View style={styles.headerRight}>
            <Animated.View style={menuButtonStyle}>
              <Pressable
                onPress={handleOpenHub}
                onPressIn={() => {
                  menuScale.value = withSpring(0.9, { damping: 14, stiffness: 320 });
                }}
                onPressOut={() => {
                  menuScale.value = withSpring(1, { damping: 12, stiffness: 260 });
                }}
                style={styles.hubMenuBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Open FocusFlow Hub menu"
                accessibilityState={{ expanded: hubOpen }}
              >
                <View style={styles.menuLines}>
                  <View style={styles.menuLine} />
                  <View style={[styles.menuLine, styles.menuLineMid]} />
                  <View style={styles.menuLine} />
                </View>
                {status === 'running' && (
                  <View style={[styles.menuActiveDot, { backgroundColor: accent }]} />
                )}
              </Pressable>
            </Animated.View>
          </View>
        </View>

        {/* Quick nav pills */}
        <View style={styles.quickNav}>
          <Pressable
            onPress={() => navigation?.navigate?.('SessionLog')}
            style={styles.navPill}
            accessibilityRole="button"
            accessibilityLabel="Open recall notes"
          >
            <Text style={styles.navPillText}>Recall notes</Text>
          </Pressable>
          <Pressable
            onPress={() => navigation?.navigate?.('Analytics')}
            style={styles.navPill}
            accessibilityRole="button"
            accessibilityLabel="Open analytics"
          >
            <Text style={styles.navPillText}>Analytics</Text>
          </Pressable>
          <Pressable
            onPress={() => navigation?.navigate?.(user ? 'Account' : 'Auth')}
            style={styles.navPill}
            accessibilityRole="button"
            accessibilityLabel={user ? 'Open account and sync' : 'Sign in for cloud sync'}
          >
            <View
              style={[
                styles.syncMiniDot,
                {
                  backgroundColor: !user
                    ? colors.textMuted
                    : syncStatus === 'error'
                      ? colors.danger
                      : syncStatus === 'syncing'
                        ? colors.shortBreak
                        : colors.success,
                },
              ]}
            />
            <Text style={styles.navPillText}>{user ? 'Synced' : 'Sign in'}</Text>
          </Pressable>
        </View>

        {/* Floating timer permission prompt (shown only when needed). */}
        <FloatingTimerPermissionCard />

        {/* Smart Adjust prompt */}
        {pendingEarlyStop && (
          <View style={styles.smartCard}>
            <Text style={styles.smartEyebrow}>STOPPED EARLY</Text>
            <Text style={styles.smartTitle}>Did you finish?</Text>
            <Text style={styles.smartBody}>
              You stopped {earlyStopMode ? MODE_LABELS[earlyStopMode].toLowerCase() : 'this phase'} before the timer ended.
              If you're done, we'll move to the next phase. If not, we can add 5 minutes.
            </Text>
            <View style={styles.smartActions}>
              <Pressable style={[styles.smartBtn, styles.smartBtnPrimary]} onPress={markFinishedEarly}>
                <Text style={styles.smartBtnPrimaryText}>Yes, finished</Text>
              </Pressable>
              <Pressable style={[styles.smartBtn, styles.smartBtnSecondary]} onPress={() => snooze(5)}>
                <Text style={styles.smartBtnSecondaryText}>+5 min</Text>
              </Pressable>
              <Pressable style={styles.smartDismiss} onPress={dismissEarlyStop}>
                <Text style={styles.smartDismissText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Timer */}
        <View style={styles.timerBlock}>
          <TimerRing
            remainingSeconds={timeRemaining}
            totalSeconds={totalTime}
            mode={mode}
            status={status}
          />

          {/* Cycle dots */}
          <View style={styles.cycleRow}>
            <Text style={styles.cycleLabel}>
              Cycle {currentCycle} of {settings.cyclesBeforeLongBreak}
            </Text>
            <View style={styles.dots}>
              {cycleDots.map((d) => (
                <View
                  key={d.n}
                  style={[
                    styles.cycleDot,
                    d.completed && { backgroundColor: colors.accent, borderColor: colors.accent },
                    d.current && { backgroundColor: accent + '55', borderColor: accent },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.nextUp}>{nextUpLabel}</Text>
          </View>

          <ModeSelector mode={mode} status={status} onSelect={setMode} />

          <SessionControls
            status={status}
            mode={mode}
            onStart={start}
            onPause={() => pause('pause')}
            onResume={resume}
            onReset={resetPhase}
            onSkip={skipPhase}
            onStopEarly={requestEarlyStop}
          />
        </View>

        {/* Memorization prompt — shown during memorize phase */}
        <MemorizePrompt />

        {/* Quick stats */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Today</Text>
          <Text style={styles.sectionSub}>Your focus at a glance.</Text>
        </View>

        <View style={styles.statsGrid}>
          <StatCard
            label="Focus score"
            value={stats.focusScore}
            accent={colors.accent}
            sublabel="points"
          />
          <StatCard
            label="Cycles"
            value={stats.completedFocusCycles}
            accent={colors.focus}
            sublabel="completed"
          />
          <StatCard
            label="Focus time"
            value={formatDurationLabel(stats.totalFocusSeconds)}
            accent={colors.shortBreak}
            sublabel="total"
          />
          <StatCard
            label="Interruptions"
            value={stats.totalToday}
            accent={stats.totalToday === 0 ? colors.success : colors.warning}
            sublabel={stats.totalToday === 1 ? 'time' : 'times'}
          />
        </View>

        {/* Interruption log */}
        <InterruptionLog />

        {/* Settings */}
        <SettingsCard />

        {/* Footer note */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            Floating timer: {settings.floatingTimerEnabled ? 'enabled' : 'off'}.{' '}
            {settings.floatingTimerEnabled
              ? 'When you leave the app, the timer stays visible as an overlay (Android) or Picture-in-Picture (iOS).'
              : 'Turn it on in settings to keep the timer visible over other apps.'}
          </Text>
        </View>
      </ScrollView>

      <FocusFlowHub
        visible={hubOpen}
        onClose={handleCloseHub}
        onNavigate={handleHubNavigate}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 48,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
    marginTop: 8,
  },
  brandBlock: {
    paddingLeft: Platform.OS === 'android' ? 54 : 0,
  },
  brand: {
    color: colors.textPrimary,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  tagline: {
    color: colors.textMuted,
    fontSize: 14,
    marginTop: 4,
    letterSpacing: 0.2,
  },
  headerRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingTop: 2,
  },
  hubMenuBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  menuLines: {
    width: 19,
    gap: 4.5,
  },
  menuLine: {
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.textPrimary,
  },
  menuLineMid: {
    width: 14,
    alignSelf: 'flex-end',
    backgroundColor: colors.accent,
  },
  menuActiveDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    gap: 8,
  },
  notesLink: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  notesLinkText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  quickNav: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  navPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  navPillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  syncMiniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },

  timerBlock: {
    backgroundColor: colors.bgElevated,
    borderRadius: 28,
    paddingVertical: 28,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cycleRow: {
    alignItems: 'center',
    marginTop: 20,
    gap: 10,
  },
  cycleLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
  },
  cycleDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.bgElevated2,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  nextUp: {
    color: colors.textMuted,
    fontSize: 12,
  },

  // Smart adjust
  smartCard: {
    backgroundColor: '#1C1A14',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
    marginBottom: 16,
  },
  smartEyebrow: {
    color: colors.warning,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 6,
  },
  smartTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 8,
  },
  smartBody: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  smartActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  smartBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  smartBtnPrimary: {
    backgroundColor: colors.accent,
  },
  smartBtnPrimaryText: {
    color: colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
  smartBtnSecondary: {
    backgroundColor: colors.bgElevated2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  smartBtnSecondaryText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  smartDismiss: {
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  smartDismissText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },

  sectionHeader: {
    marginTop: 28,
    marginBottom: 12,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
  },
  sectionSub: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 4,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },

  footer: {
    marginTop: 24,
    paddingHorizontal: 4,
  },
  footerText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
});
