import { useMemo } from 'react';
import { useTimerStore } from '@/store/useTimerStore';
import { todayKey } from '@/utils/time';

/**
 * Derived stats for the "Interruption Log" feature.
 *
 * Spec: "If the user pauses the timer or leaves the app while the floating
 * widget is active, log this as an 'Interruption.' Show a statistic at the
 * end of the day: 'You were interrupted 4 times.'"
 */
export function useInterruptionTracker() {
  const interruptions = useTimerStore((s) => s.interruptions);
  const focusScore = useTimerStore((s) => s.focusScore);
  const completedFocusCycles = useTimerStore((s) => s.completedFocusCycles);
  const completedMemorizeCycles = useTimerStore((s) => s.completedMemorizeCycles);
  const totalFocusSeconds = useTimerStore((s) => s.totalFocusSeconds);

  return useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startMs = startOfDay.getTime();

    const todayInterruptions = interruptions.filter((i) => i.timestamp >= startMs);
    const pauseCount = todayInterruptions.filter((i) => i.reason === 'pause').length;
    const backgroundCount = todayInterruptions.filter((i) => i.reason === 'app_background').length;
    const earlyStopCount = todayInterruptions.filter((i) => i.reason === 'stopped_early').length;

    const total = todayInterruptions.length;
    const summary =
      total === 0
        ? 'No interruptions today. Deep focus.'
        : `You were interrupted ${total} time${total === 1 ? '' : 's'} today.`;

    return {
      todayInterruptions,
      totalToday: total,
      pauseCount,
      backgroundCount,
      earlyStopCount,
      summary,
      focusScore,
      completedFocusCycles,
      completedMemorizeCycles,
      totalFocusSeconds,
      date: todayKey(),
    };
  }, [interruptions, focusScore, completedFocusCycles, completedMemorizeCycles, totalFocusSeconds]);
}
