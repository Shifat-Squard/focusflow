import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { colors, modeColor } from '@/theme/colors';
import type { TimerMode, TimerStatus } from '@/types';

interface Props {
  status: TimerStatus;
  mode: TimerMode;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onSkip: () => void;
  onStopEarly: () => void;
}

export function SessionControls({
  status,
  mode,
  onStart,
  onPause,
  onResume,
  onReset,
  onSkip,
  onStopEarly,
}: Props) {
  const accent = modeColor[mode] ?? colors.accent;

  return (
    <View style={styles.container}>
      <View style={styles.primaryRow}>
        {status === 'running' ? (
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: accent }]}
            onPress={onPause}
            accessibilityRole="button"
            accessibilityLabel="Pause timer"
          >
            <Text style={styles.primaryBtnText}>Pause</Text>
          </Pressable>
        ) : status === 'paused' ? (
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: accent }]}
            onPress={onResume}
            accessibilityRole="button"
            accessibilityLabel="Resume timer"
          >
            <Text style={styles.primaryBtnText}>Resume</Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: accent }]}
            onPress={onStart}
            accessibilityRole="button"
            accessibilityLabel="Start timer"
          >
            <Text style={styles.primaryBtnText}>
              {status === 'completed'
                ? 'Start next'
                : mode === 'focus'
                ? 'Start focus'
                : mode === 'memorize'
                ? 'Start recall'
                : 'Start break'}
            </Text>
          </Pressable>
        )}
      </View>

      <View style={styles.secondaryRow}>
        <Pressable style={styles.secondaryBtn} onPress={onReset} accessibilityRole="button" accessibilityLabel="Reset phase">
          <Text style={styles.secondaryBtnText}>Reset</Text>
        </Pressable>

        <Pressable style={styles.secondaryBtn} onPress={onSkip} accessibilityRole="button" accessibilityLabel="Skip phase">
          <Text style={styles.secondaryBtnText}>Skip</Text>
        </Pressable>

        {(status === 'running' || status === 'paused') && (
          <Pressable
            style={[styles.secondaryBtn, styles.stopBtn]}
            onPress={onStopEarly}
            accessibilityRole="button"
            accessibilityLabel="Stop early"
          >
            <Text style={styles.stopBtnText}>Stop early</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 24,
    gap: 12,
  },
  primaryRow: {
    alignItems: 'center',
  },
  primaryBtn: {
    minWidth: 220,
    paddingVertical: 16,
    paddingHorizontal: 28,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: colors.textInverse,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  secondaryRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  secondaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: 88,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  stopBtn: {
    backgroundColor: colors.dangerSoft,
    borderColor: 'rgba(248,113,113,0.25)',
  },
  stopBtnText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: '600',
  },
});
