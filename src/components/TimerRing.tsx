import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { colors, modeColor } from '@/theme/colors';
import { formatTime } from '@/utils/time';
import { MODE_LABELS, MODE_DESCRIPTIONS } from '@/types';
import type { TimerMode, TimerStatus } from '@/types';

interface Props {
  remainingSeconds: number;
  totalSeconds: number;
  mode: TimerMode;
  status: TimerStatus;
  size?: number;
  strokeWidth?: number;
}

export function TimerRing({
  remainingSeconds,
  totalSeconds,
  mode,
  status,
  size = 280,
  strokeWidth = 10,
}: Props) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = totalSeconds > 0 ? (totalSeconds - remainingSeconds) / totalSeconds : 0;
  const strokeDashoffset = circumference * (1 - progress);
  const accent = modeColor[mode] ?? colors.accent;

  const statusLabel =
    status === 'running'
      ? 'In progress'
      : status === 'paused'
      ? 'Paused'
      : status === 'completed'
      ? 'Phase complete'
      : 'Ready';

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size} style={styles.svg}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={accent} stopOpacity="0.10" />
            <Stop offset="100%" stopColor={accent} stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/* Soft glow background */}
        <Circle cx={size / 2} cy={size / 2} r={radius - 8} fill="url(#glow)" />

        {/* Track */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={strokeWidth}
          fill="none"
        />

        {/* Progress */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={accent}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          rotation={-90}
          originX={size / 2}
          originY={size / 2}
        />
      </Svg>

      <View style={styles.center}>
        <Text style={[styles.modeLabel, { color: accent }]}>{MODE_LABELS[mode].toUpperCase()}</Text>
        <Text style={styles.time}>{formatTime(remainingSeconds)}</Text>
        <Text style={styles.status}>{statusLabel}</Text>
        <Text style={styles.description} numberOfLines={2}>
          {MODE_DESCRIPTIONS[mode]}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  svg: {
    position: 'absolute',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modeLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8,
  },
  time: {
    color: colors.textPrimary,
    fontSize: 56,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  status: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 6,
  },
  description: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 200,
  },
});
