import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Rect, Line, Text as SvgText } from 'react-native-svg';
import { colors } from '@/theme/colors';
import { useTimerStore } from '@/store/useTimerStore';
import { useAuthStore } from '@/store/useAuthStore';
import { SyncService } from '@/services/SyncService';
import { StatCard } from '@/components/StatCard';
import { formatDurationLabel, todayKey } from '@/utils/time';
import type { SessionSummary } from '@/types';

function dateKeyOffset(daysAgo: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shortDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  return dt.toLocaleDateString([], { weekday: 'narrow' });
}

function computeStreaks(map: Record<string, SessionSummary>): { current: number; best: number } {
  const activeDates = Object.values(map)
    .filter((s) => s.completedFocusCycles > 0 || s.totalFocusSeconds > 0)
    .map((s) => s.date)
    .sort();

  if (activeDates.length === 0) return { current: 0, best: 0 };

  const activeSet = new Set(activeDates);

  // Current streak: count backwards from today (or yesterday if today isn't done yet).
  let current = 0;
  let cursor = activeSet.has(todayKey()) ? 0 : 1;
  while (activeSet.has(dateKeyOffset(cursor))) {
    current += 1;
    cursor += 1;
  }

  // Best streak across recorded history.
  let best = 0;
  let run = 0;
  let prevTime: number | null = null;
  for (const dk of activeDates) {
    const [y, m, d] = dk.split('-').map(Number);
    const t = new Date(y, (m ?? 1) - 1, d ?? 1).getTime();
    if (prevTime !== null) {
      const diffDays = Math.round((t - prevTime) / 86_400_000);
      run = diffDays === 1 ? run + 1 : 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prevTime = t;
  }

  return { current, best };
}

export function AnalyticsScreen({ navigation }: { navigation: any }) {
  const dailyHistory = useTimerStore((s) => s.dailyHistory);
  const statsDate = useTimerStore((s) => s.statsDate);
  const completedFocusCycles = useTimerStore((s) => s.completedFocusCycles);
  const completedMemorizeCycles = useTimerStore((s) => s.completedMemorizeCycles);
  const totalFocusSeconds = useTimerStore((s) => s.totalFocusSeconds);
  const focusScore = useTimerStore((s) => s.focusScore);
  const interruptions = useTimerStore((s) => s.interruptions);
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);

  const [range, setRange] = useState<7 | 14>(14);
  const [refreshing, setRefreshing] = useState(false);

  const goalMinutes = profile?.dailyFocusGoalMinutes ?? 100;

  const { mergedMap, days, totals, streaks } = useMemo(() => {
    const map: Record<string, SessionSummary> = { ...dailyHistory };

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todayIntCount = interruptions.filter((i) => i.timestamp >= startOfDay.getTime()).length;

    const existingToday = map[statsDate];
    map[statsDate] = {
      date: statsDate,
      completedFocusCycles: Math.max(existingToday?.completedFocusCycles ?? 0, completedFocusCycles),
      completedMemorizeCycles: Math.max(
        existingToday?.completedMemorizeCycles ?? 0,
        completedMemorizeCycles,
      ),
      totalFocusSeconds: Math.max(existingToday?.totalFocusSeconds ?? 0, totalFocusSeconds),
      interruptions: Math.max(existingToday?.interruptions ?? 0, todayIntCount),
      focusScore: Math.max(existingToday?.focusScore ?? 0, focusScore),
    };

    const windowDays = Array.from({ length: range }, (_, idx) => {
      const dk = dateKeyOffset(range - 1 - idx);
      return (
        map[dk] ?? {
          date: dk,
          completedFocusCycles: 0,
          completedMemorizeCycles: 0,
          totalFocusSeconds: 0,
          interruptions: 0,
          focusScore: 0,
        }
      );
    });

    const totalSec = windowDays.reduce((a, b) => a + b.totalFocusSeconds, 0);
    const totalCycles = windowDays.reduce((a, b) => a + b.completedFocusCycles, 0);
    const totalMem = windowDays.reduce((a, b) => a + b.completedMemorizeCycles, 0);
    const totalScore = windowDays.reduce((a, b) => a + b.focusScore, 0);
    const totalInts = windowDays.reduce((a, b) => a + b.interruptions, 0);
    const activeDays = windowDays.filter((d) => d.totalFocusSeconds > 0).length;

    return {
      mergedMap: map,
      days: windowDays,
      totals: {
        totalSec,
        totalCycles,
        totalMem,
        totalScore,
        totalInts,
        avgScore: activeDays > 0 ? Math.round(totalScore / activeDays) : 0,
        goalHits: windowDays.filter((d) => d.totalFocusSeconds >= goalMinutes * 60).length,
      },
      streaks: computeStreaks(map),
    };
  }, [
    dailyHistory,
    statsDate,
    completedFocusCycles,
    completedMemorizeCycles,
    totalFocusSeconds,
    focusScore,
    interruptions,
    range,
    goalMinutes,
  ]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      if (user) await SyncService.syncNow(user.id);
    } finally {
      setRefreshing(false);
    }
  };

  // SVG bar chart geometry
  const chartWidth = 320;
  const chartHeight = 148;
  const plotBottom = 122;
  const plotTop = 16;
  const plotHeight = plotBottom - plotTop;
  const maxMinutes = Math.max(
    goalMinutes,
    ...days.map((d) => Math.round(d.totalFocusSeconds / 60)),
    25,
  );
  const slotWidth = chartWidth / days.length;
  const barWidth = Math.max(8, Math.min(24, slotWidth * 0.62));
  const goalY = plotBottom - (goalMinutes / maxMinutes) * plotHeight;
  const allTimeDays = Object.keys(mergedMap).filter((k) => mergedMap[k].totalFocusSeconds > 0).length;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accent}
          />
        }
      >
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backBtnText}>← Back</Text>
        </Pressable>

        <View style={styles.headerRow}>
          <View style={styles.flex1}>
            <Text style={styles.title}>Analytics</Text>
            <Text style={styles.subtitle}>
              {user
                ? 'Synced with your Supabase account.'
                : 'Local stats — sign in to sync across devices.'}
            </Text>
          </View>
        </View>

        {/* Range toggle */}
        <View style={styles.rangeRow}>
          {([7, 14] as const).map((daysOption) => {
            const active = range === daysOption;
            return (
              <Pressable
                key={daysOption}
                onPress={() => setRange(daysOption)}
                style={[styles.rangePill, active && styles.rangePillActive]}
              >
                <Text style={[styles.rangeText, active && styles.rangeTextActive]}>
                  Last {daysOption} days
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Streaks */}
        <View style={styles.streakRow}>
          <View style={styles.streakCard}>
            <Text style={styles.streakEyebrow}>CURRENT STREAK</Text>
            <Text style={styles.streakValue}>
              {streaks.current} <Text style={styles.streakUnit}>days</Text>
            </Text>
          </View>
          <View style={styles.streakCard}>
            <Text style={styles.streakEyebrow}>BEST STREAK</Text>
            <Text style={[styles.streakValue, { color: colors.memorize }]}>
              {streaks.best} <Text style={styles.streakUnit}>days</Text>
            </Text>
          </View>
        </View>

        {/* Bar Chart */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Daily focus minutes</Text>
            <Text style={styles.chartMeta}>Goal: {goalMinutes} min</Text>
          </View>

          <Svg
            width="100%"
            height={chartHeight}
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          >
            {/* Goal dashed line */}
            <Line
              x1={0}
              x2={chartWidth}
              y1={goalY}
              y2={goalY}
              stroke={colors.accent}
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="4 4"
            />
            {/* Baseline */}
            <Line
              x1={0}
              x2={chartWidth}
              y1={plotBottom}
              y2={plotBottom}
              stroke={colors.border}
              strokeWidth={1}
            />

            {days.map((d, i) => {
              const mins = d.totalFocusSeconds / 60;
              const h = mins > 0 ? Math.max(4, (mins / maxMinutes) * plotHeight) : 2;
              const x = i * slotWidth + (slotWidth - barWidth) / 2;
              const y = plotBottom - h;
              const hitGoal = mins >= goalMinutes;
              const isToday = d.date === todayKey();
              const fill =
                mins === 0
                  ? colors.bgElevated2
                  : hitGoal
                    ? colors.accent
                    : isToday
                      ? colors.shortBreak
                      : '#7CC642';

              return (
                <React.Fragment key={d.date}>
                  <Rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={h}
                    rx={Math.min(5, barWidth / 2)}
                    fill={fill}
                  />
                  <SvgText
                    x={i * slotWidth + slotWidth / 2}
                    y={139}
                    fontSize={9}
                    fontWeight={isToday ? '700' : '500'}
                    fill={isToday ? colors.accent : colors.textMuted}
                    textAnchor="middle"
                  >
                    {shortDayLabel(d.date)}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>

          <Text style={styles.chartCaption}>
            {totals.goalHits} of {range} days met your {goalMinutes}-minute goal ({allTimeDays} active{' '}
            {allTimeDays === 1 ? 'day' : 'days'} recorded).
          </Text>
        </View>

        {/* Summary grid */}
        <Text style={styles.sectionTitle}>{range}-day totals</Text>
        <View style={styles.statsGrid}>
          <StatCard
            label="Focus time"
            value={formatDurationLabel(totals.totalSec)}
            accent={colors.shortBreak}
            sublabel="deep work"
          />
          <StatCard
            label="Focus cycles"
            value={totals.totalCycles}
            accent={colors.focus}
            sublabel="completed"
          />
          <StatCard
            label="Recall rounds"
            value={totals.totalMem}
            accent={colors.memorize}
            sublabel="memorized"
          />
          <StatCard
            label="Avg score"
            value={totals.avgScore}
            accent={colors.accent}
            sublabel="per active day"
          />
          <StatCard
            label="Interruptions"
            value={totals.totalInts}
            accent={totals.totalInts === 0 ? colors.success : colors.warning}
            sublabel="logged"
          />
          <StatCard
            label="Total score"
            value={totals.totalScore}
            accent={colors.longBreak}
            sublabel="points"
          />
        </View>

        {!user && (
          <Pressable
            style={styles.ctaCard}
            onPress={() => navigation.navigate('Auth')}
          >
            <Text style={styles.ctaTitle}>Back up your streaks</Text>
            <Text style={styles.ctaBody}>
              Sign in with Supabase to keep your history and recall notes synced across devices.
            </Text>
            <Text style={styles.ctaLink}>Sign in or create account →</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48 },
  flex1: { flex: 1 },
  backBtn: { alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 12, marginBottom: 8 },
  backBtnText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 13, marginTop: 4 },
  rangeRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  rangePill: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rangePillActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  rangeText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  rangeTextActive: { color: colors.accent },
  streakRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  streakCard: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  streakEyebrow: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  streakValue: { color: colors.accent, fontSize: 30, fontWeight: '800' },
  streakUnit: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
  chartCard: {
    backgroundColor: colors.bgElevated,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 22,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  chartTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  chartMeta: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  chartCaption: { color: colors.textMuted, fontSize: 12, marginTop: 10 },
  sectionTitle: { color: colors.textPrimary, fontSize: 20, fontWeight: '700', marginBottom: 12 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  ctaCard: {
    marginTop: 22,
    backgroundColor: colors.bgElevated,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.25)',
  },
  ctaTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  ctaBody: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: 10 },
  ctaLink: { color: colors.accent, fontSize: 13, fontWeight: '700' },
});
