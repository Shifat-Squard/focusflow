import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, modeColor } from '@/theme/colors';
import { useInterruptionTracker } from '@/hooks/useInterruptionTracker';
import { MODE_LABELS } from '@/types';
import { formatTime } from '@/utils/time';

export function InterruptionLog() {
  const {
    todayInterruptions,
    totalToday,
    pauseCount,
    backgroundCount,
    earlyStopCount,
    summary,
  } = useInterruptionTracker();

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Interruption log</Text>
        <View style={[styles.badge, totalToday === 0 ? styles.badgeGood : styles.badgeWarn]}>
          <Text style={[styles.badgeText, totalToday === 0 ? styles.badgeTextGood : styles.badgeTextWarn]}>
            {totalToday === 0 ? 'Clean' : `${totalToday}`}
          </Text>
        </View>
      </View>

      <Text style={styles.summary}>{summary}</Text>

      <View style={styles.breakdown}>
        <BreakdownPill label="Pauses" value={pauseCount} />
        <BreakdownPill label="Left app" value={backgroundCount} />
        <BreakdownPill label="Stopped early" value={earlyStopCount} />
      </View>

      {todayInterruptions.length > 0 && (
        <View style={styles.list}>
          <Text style={styles.listTitle}>RECENT</Text>
          {todayInterruptions.slice(0, 6).map((item) => {
            const accent = modeColor[item.mode] ?? colors.textMuted;
            const time = new Date(item.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            const reasonLabel =
              item.reason === 'pause'
                ? 'Paused'
                : item.reason === 'app_background'
                ? 'Left app'
                : 'Stopped early';
            return (
              <View key={item.id} style={styles.listItem}>
                <View style={[styles.listDot, { backgroundColor: accent }]} />
                <View style={styles.listMain}>
                  <Text style={styles.listReason}>{reasonLabel}</Text>
                  <Text style={styles.listMeta}>
                    {MODE_LABELS[item.mode]} · {formatTime(item.secondsRemaining)} left
                  </Text>
                </View>
                <View style={styles.listRight}>
                  <Text style={styles.listTime}>{time}</Text>
                  {item.resumed ? <Text style={styles.resumedTag}>resumed</Text> : null}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function BreakdownPill({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillValue}>{value}</Text>
      <Text style={styles.pillLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeGood: {
    backgroundColor: 'rgba(74, 222, 128, 0.12)',
  },
  badgeWarn: {
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  badgeTextGood: {
    color: colors.success,
  },
  badgeTextWarn: {
    color: colors.warning,
  },
  summary: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },
  breakdown: {
    flexDirection: 'row',
    gap: 10,
  },
  pill: {
    flex: 1,
    backgroundColor: colors.bgElevated2,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  pillValue: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  pillLabel: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 4,
    fontWeight: '600',
  },
  list: {
    marginTop: 18,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 14,
  },
  listTitle: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 10,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    gap: 10,
  },
  listDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
  },
  listMain: {
    flex: 1,
  },
  listReason: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  listMeta: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  listRight: {
    alignItems: 'flex-end',
  },
  listTime: {
    color: colors.textSecondary,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  resumedTag: {
    color: colors.success,
    fontSize: 11,
    marginTop: 3,
    fontWeight: '600',
  },
});
