import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { colors, modeColor } from '@/theme/colors';
import { MODE_LABELS } from '@/types';
import type { TimerMode, TimerStatus } from '@/types';

interface Props {
  mode: TimerMode;
  status: TimerStatus;
  onSelect: (mode: TimerMode) => void;
}

const MODES: TimerMode[] = ['focus', 'memorize', 'shortBreak', 'longBreak'];

export function ModeSelector({ mode, status, onSelect }: Props) {
  const disabled = status === 'running';

  return (
    <View style={styles.container}>
      {MODES.map((m) => {
        const active = m === mode;
        const accent = modeColor[m];
        return (
          <Pressable
            key={m}
            onPress={() => onSelect(m)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled }}
            accessibilityLabel={`Switch to ${MODE_LABELS[m]} mode`}
            style={[
              styles.pill,
              active && { backgroundColor: accent + '22', borderColor: accent },
              disabled && !active && styles.pillDisabled,
            ]}
          >
            <View style={[styles.dot, { backgroundColor: active ? accent : colors.textMuted }]} />
            <Text
              style={[
                styles.label,
                active && { color: accent },
                disabled && !active && styles.labelDisabled,
              ]}
              numberOfLines={1}
            >
              {MODE_LABELS[m]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    marginTop: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  pillDisabled: {
    opacity: 0.45,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  labelDisabled: {
    color: colors.textMuted,
  },
});
