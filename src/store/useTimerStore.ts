import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CompletedSessionRecord,
  DEFAULT_SETTINGS,
  InterruptionEvent,
  MemorizeNote,
  SessionSummary,
  TimerMode,
  TimerSettings,
  TimerStatus,
} from '@/types';
import { clampMinutes, todayKey, uid } from '@/utils/time';

export type TimerSyncEvent =
  | { type: 'settings_updated'; settings: TimerSettings }
  | { type: 'session_completed'; session: CompletedSessionRecord; summary: SessionSummary }
  | { type: 'summary_updated'; summary: SessionSummary }
  | { type: 'note_upserted'; note: MemorizeNote }
  | { type: 'note_deleted'; id: string }
  | { type: 'interruption_upserted'; event: InterruptionEvent; summary: SessionSummary };

type SyncListener = (event: TimerSyncEvent) => void;
const syncListeners = new Set<SyncListener>();

function emitSync(event: TimerSyncEvent) {
  syncListeners.forEach((fn) => {
    try {
      fn(event);
    } catch {
      // Never break timer state updates because of a sync listener.
    }
  });
}

function buildSummary(state: {
  statsDate: string;
  completedFocusCycles: number;
  completedMemorizeCycles: number;
  totalFocusSeconds: number;
  focusScore: number;
  interruptions: InterruptionEvent[];
}): SessionSummary {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startMs = startOfDay.getTime();
  const count = state.interruptions.filter((i) => i.timestamp >= startMs).length;
  return {
    date: state.statsDate,
    completedFocusCycles: state.completedFocusCycles,
    completedMemorizeCycles: state.completedMemorizeCycles,
    totalFocusSeconds: state.totalFocusSeconds,
    interruptions: count,
    focusScore: state.focusScore,
  };
}

interface TimerState {
  // --- Timer runtime ---
  mode: TimerMode;
  status: TimerStatus;
  /** Seconds remaining in the current phase. */
  timeRemaining: number;
  /** Total seconds for the current phase (used for progress ring). */
  totalTime: number;
  /** 1-based focus-cycle index within the current long-break block. */
  currentCycle: number;
  /** Total focus cycles completed today. */
  completedFocusCycles: number;
  /** Total memorize phases completed today. */
  completedMemorizeCycles: number;
  /** Focus seconds accumulated today (only counts completed focus time). */
  totalFocusSeconds: number;
  /** Whether the current phase has been interrupted at least once. */
  interruptedThisPhase: boolean;
  /** When true, the UI should show the "Did you finish?" smart-adjust prompt. */
  pendingEarlyStop: boolean;
  /** The mode that was active when an early stop was requested (for resume/snooze). */
  earlyStopMode: TimerMode | null;

  // --- Settings ---
  settings: TimerSettings;

  // --- Logs / stats ---
  interruptions: InterruptionEvent[];
  memorizeNotes: MemorizeNote[];
  dailyHistory: Record<string, SessionSummary>;
  focusScore: number;
  /** The date (YYYY-MM-DD) the daily stats belong to. Auto-resets on new day. */
  statsDate: string;

  // --- Actions ---
  setMode: (mode: TimerMode) => void;
  start: () => void;
  pause: (reason?: InterruptionEvent['reason']) => void;
  resume: () => void;
  resetPhase: () => void;
  /** Called once per second by the timer engine while running. */
  tick: () => void;
  /** Advance to the next phase according to cycle logic. */
  completePhase: () => void;
  /** User stopped early — pause and surface the smart-adjust prompt. */
  requestEarlyStop: () => void;
  /** Smart-adjust: user says "yes, I finished" after stopping early. */
  markFinishedEarly: () => void;
  /** Smart-adjust: user says "not yet" — add 5 minutes and resume. */
  snooze: (minutes?: number) => void;
  /** Dismiss the early-stop prompt and just stay paused. */
  dismissEarlyStop: () => void;
  /** Skip the current phase without counting it as completed. */
  skipPhase: () => void;

  updateSettings: (patch: Partial<TimerSettings>) => void;
  applySettings: () => void;

  logInterruption: (reason: InterruptionEvent['reason']) => void;
  resolveLatestInterruption: () => void;

  addMemorizeNote: (text: string) => void;
  updateMemorizeNote: (id: string, text: string) => void;
  deleteMemorizeNote: (id: string) => void;

  /** Register a listener that observes mutations for cloud sync. */
  registerSyncListener: (listener: SyncListener) => () => void;

  /** Merge pulled cloud data into local state without clobbering newer local data. */
  hydrateFromRemote: (payload: {
    settings?: Partial<TimerSettings>;
    notes?: MemorizeNote[];
    deletedNoteIds?: Set<string>;
    summaries?: SessionSummary[];
    interruptions?: InterruptionEvent[];
  }) => void;

  /** Reset daily stats (keeps notes/settings). */
  resetDailyStats: () => void;

  /** Ensure daily stats are for today; reset if the day rolled over. */
  ensureToday: () => void;
}

function durationForMode(mode: TimerMode, settings: TimerSettings): number {
  switch (mode) {
    case 'focus':
      return settings.focusMinutes * 60;
    case 'shortBreak':
      return settings.shortBreakMinutes * 60;
    case 'longBreak':
      return settings.longBreakMinutes * 60;
    case 'memorize':
      return settings.memorizeMinutes * 60;
  }
}

function nextModeAfter(
  current: TimerMode,
  state: Pick<TimerState, 'currentCycle' | 'completedFocusCycles' | 'settings'>,
): { mode: TimerMode; nextCycle: number } {
  const { settings } = state;
  const { memorizeEnabled, cyclesBeforeLongBreak } = settings;

  if (current === 'focus') {
    // After focus: go to memorize if enabled, otherwise go to break.
    if (memorizeEnabled) {
      return { mode: 'memorize', nextCycle: state.currentCycle };
    }
    // No memorize — decide break type based on completed cycles (including this one).
    const completed = state.completedFocusCycles + 1;
    const isLongBreak = completed % cyclesBeforeLongBreak === 0;
    return {
      mode: isLongBreak ? 'longBreak' : 'shortBreak',
      nextCycle: isLongBreak ? 1 : state.currentCycle + 1,
    };
  }

  if (current === 'memorize') {
    // After memorize: go to break. The focus cycle was just completed.
    const completed = state.completedFocusCycles + 1;
    const isLongBreak = completed % cyclesBeforeLongBreak === 0;
    return {
      mode: isLongBreak ? 'longBreak' : 'shortBreak',
      nextCycle: isLongBreak ? 1 : state.currentCycle + 1,
    };
  }

  // After any break: back to focus.
  return { mode: 'focus', nextCycle: state.currentCycle };
}

function clampSettings(s: TimerSettings): TimerSettings {
  return {
    ...s,
    focusMinutes: clampMinutes(s.focusMinutes, 1, 180),
    shortBreakMinutes: clampMinutes(s.shortBreakMinutes, 1, 60),
    longBreakMinutes: clampMinutes(s.longBreakMinutes, 1, 90),
    memorizeMinutes: clampMinutes(s.memorizeMinutes, 1, 30),
    cyclesBeforeLongBreak: clampMinutes(s.cyclesBeforeLongBreak, 2, 12),
    memorizeNoteMinChars: clampMinutes(s.memorizeNoteMinChars, 10, 500),
  };
}

const initialMode: TimerMode = 'focus';
const initialSettings = DEFAULT_SETTINGS;
const initialTotal = durationForMode(initialMode, initialSettings);

// Coalesce AsyncStorage writes so 1s timer ticks don't serialize the full store
// (notes, interruptions, history) to disk every second on low-power devices.
let pendingPersistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPersistName: string | null = null;
let pendingPersistValue: string | null = null;

function flushPendingPersist() {
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
    pendingPersistTimer = null;
  }
  if (pendingPersistName !== null && pendingPersistValue !== null) {
    const k = pendingPersistName;
    const v = pendingPersistValue;
    pendingPersistName = null;
    pendingPersistValue = null;
    void AsyncStorage.setItem(k, v).catch(() => {});
  }
}

const throttledStorage = {
  getItem: (name: string) => AsyncStorage.getItem(name),
  setItem: (name: string, value: string) => {
    pendingPersistName = name;
    pendingPersistValue = value;
    if (pendingPersistTimer) return;
    pendingPersistTimer = setTimeout(flushPendingPersist, 2500);
  },
  removeItem: (name: string) => {
    if (pendingPersistName === name) {
      pendingPersistName = null;
      pendingPersistValue = null;
    }
    return AsyncStorage.removeItem(name);
  },
};

AppState.addEventListener('change', (next) => {
  if (next === 'background' || next === 'inactive') {
    flushPendingPersist();
  }
});

export const useTimerStore = create<TimerState>()(
  persist(
    (set, get) => ({
      mode: initialMode,
      status: 'idle',
      timeRemaining: initialTotal,
      totalTime: initialTotal,
      currentCycle: 1,
      completedFocusCycles: 0,
      completedMemorizeCycles: 0,
      totalFocusSeconds: 0,
      interruptedThisPhase: false,
      pendingEarlyStop: false,
      earlyStopMode: null,

      settings: initialSettings,

      interruptions: [],
      memorizeNotes: [],
      dailyHistory: {},
      focusScore: 0,
      statsDate: todayKey(),

      ensureToday: () => {
        const today = todayKey();
        const s = get();
        if (s.statsDate !== today) {
          // Archive yesterday's snapshot into dailyHistory before resetting.
          const nextHistory = { ...s.dailyHistory };
          if (
            s.completedFocusCycles > 0 ||
            s.completedMemorizeCycles > 0 ||
            s.totalFocusSeconds > 0 ||
            s.focusScore > 0
          ) {
            nextHistory[s.statsDate] = buildSummary(s);
          }
          set({
            statsDate: today,
            interruptions: [],
            completedFocusCycles: 0,
            completedMemorizeCycles: 0,
            totalFocusSeconds: 0,
            focusScore: 0,
            currentCycle: 1,
            dailyHistory: nextHistory,
            // Keep memorizeNotes across days so the user doesn't lose them.
          });
        }
      },

      setMode: (mode) => {
        const { settings, status } = get();
        if (status === 'running') return; // don't switch modes mid-run
        const total = durationForMode(mode, settings);
        set({
          mode,
          status: 'idle',
          timeRemaining: total,
          totalTime: total,
          interruptedThisPhase: false,
          pendingEarlyStop: false,
          earlyStopMode: null,
        });
      },

      start: () => {
        get().ensureToday();
        const { status, timeRemaining, mode, settings } = get();
        if (status === 'running') return;
        // If we're starting fresh (idle/completed) and timeRemaining is 0, reset.
        const total = durationForMode(mode, settings);
        const remaining = status === 'paused' && timeRemaining > 0 ? timeRemaining : total;
        set({
          status: 'running',
          timeRemaining: remaining,
          totalTime: status === 'paused' ? get().totalTime : total,
          pendingEarlyStop: false,
          earlyStopMode: null,
        });
      },

      pause: (reason = 'pause') => {
        const { status } = get();
        if (status !== 'running') return;
        get().logInterruption(reason);
        set({ status: 'paused' });
      },

      resume: () => {
        const { status, timeRemaining } = get();
        if (status !== 'paused' || timeRemaining <= 0) return;
        get().resolveLatestInterruption();
        set({ status: 'running', pendingEarlyStop: false, earlyStopMode: null });
      },

      resetPhase: () => {
        const { mode, settings } = get();
        const total = durationForMode(mode, settings);
        set({
          status: 'idle',
          timeRemaining: total,
          totalTime: total,
          interruptedThisPhase: false,
          pendingEarlyStop: false,
          earlyStopMode: null,
        });
      },

      tick: () => {
        const { status, timeRemaining } = get();
        if (status !== 'running') return;
        if (timeRemaining <= 1) {
          // Hit zero — complete the phase.
          set({ timeRemaining: 0 });
          get().completePhase();
          return;
        }
        set({ timeRemaining: timeRemaining - 1 });
      },

      completePhase: () => {
        const {
          mode,
          settings,
          currentCycle,
          completedFocusCycles,
          completedMemorizeCycles,
          totalFocusSeconds,
          totalTime,
          interruptedThisPhase,
          focusScore,
        } = get();

        get().ensureToday();

        let newCompletedFocus = completedFocusCycles;
        let newCompletedMemorize = completedMemorizeCycles;
        let newTotalFocusSeconds = totalFocusSeconds;
        let newFocusScore = focusScore;
        let scoreDelta = 0;

        if (mode === 'focus') {
          newCompletedFocus += 1;
          newTotalFocusSeconds += totalTime;
          // +10 for completing a focus cycle; +5 bonus if no interruptions.
          scoreDelta = interruptedThisPhase ? 10 : 15;
          newFocusScore += scoreDelta;
        } else if (mode === 'memorize') {
          newCompletedMemorize += 1;
          // +5 for a clean memorize, +2 if interrupted.
          scoreDelta = interruptedThisPhase ? 2 : 5;
          newFocusScore += scoreDelta;
        }

        const { mode: nextMode, nextCycle } = nextModeAfter(mode, {
          currentCycle,
          completedFocusCycles,
          settings,
        });
        const nextTotal = durationForMode(nextMode, settings);
        const clampedScore = Math.max(0, newFocusScore);
        const dateKey = todayKey();
        const updatedSummary = buildSummary({
          statsDate: dateKey,
          completedFocusCycles: newCompletedFocus,
          completedMemorizeCycles: newCompletedMemorize,
          totalFocusSeconds: newTotalFocusSeconds,
          focusScore: clampedScore,
          interruptions: get().interruptions,
        });

        set((prev) => ({
          mode: nextMode,
          status: 'completed',
          timeRemaining: nextTotal,
          totalTime: nextTotal,
          currentCycle: nextCycle,
          completedFocusCycles: newCompletedFocus,
          completedMemorizeCycles: newCompletedMemorize,
          totalFocusSeconds: newTotalFocusSeconds,
          focusScore: clampedScore,
          dailyHistory: {
            ...prev.dailyHistory,
            [dateKey]: updatedSummary,
          },
          interruptedThisPhase: false,
          pendingEarlyStop: false,
          earlyStopMode: null,
        }));

        emitSync({
          type: 'session_completed',
          session: {
            id: uid(),
            mode,
            durationSeconds: totalTime,
            completedAt: Date.now(),
            sessionDate: dateKey,
            interrupted: interruptedThisPhase,
            scoreDelta,
          },
          summary: updatedSummary,
        });

        // Optional: auto-start the next phase.
        if (get().settings.autoStartNextPhase) {
          // Small delay so the "completed" state is observable (haptics/UI) and
          // to avoid tight loops if durations are misconfigured.
          setTimeout(() => {
            const s = get();
            if (s.status === 'completed') s.start();
          }, 1500);
        }
      },

      requestEarlyStop: () => {
        const { status, mode } = get();
        if (status !== 'running' && status !== 'paused') return;
        // Pause the timer but mark as pending early stop so UI can ask.
        if (status === 'running') {
          get().logInterruption('stopped_early');
        }
        set({
          status: 'paused',
          pendingEarlyStop: true,
          earlyStopMode: mode,
        });
      },

      markFinishedEarly: () => {
        const { pendingEarlyStop } = get();
        if (!pendingEarlyStop) return;
        // Treat as completed.
        set({ pendingEarlyStop: false, earlyStopMode: null, timeRemaining: 0 });
        get().completePhase();
      },

      snooze: (minutes = 5) => {
        const { pendingEarlyStop, timeRemaining } = get();
        if (!pendingEarlyStop) return;
        const added = Math.max(1, minutes) * 60;
        set({
          pendingEarlyStop: false,
          earlyStopMode: null,
          timeRemaining: timeRemaining + added,
          totalTime: get().totalTime + added,
          status: 'running',
        });
      },

      dismissEarlyStop: () => {
        set({ pendingEarlyStop: false, earlyStopMode: null });
      },

      skipPhase: () => {
        const { mode, settings, currentCycle, completedFocusCycles } = get();
        // Skipping does NOT award score or count completion.
        const { mode: nextMode, nextCycle } = nextModeAfter(mode, {
          currentCycle,
          completedFocusCycles: mode === 'focus' || (mode === 'memorize' && settings.memorizeEnabled)
            ? completedFocusCycles // don't increment
            : completedFocusCycles,
          settings,
        });
        // Special case: if we skip focus and memorize is enabled, we should go to memorize
        // but nextModeAfter assumes focus completed. Handle skip explicitly.
        let actualNext = nextMode;
        let actualCycle = nextCycle;
        if (mode === 'focus') {
          // Skip focus -> go to a short break (not memorize), don't count the cycle.
          // We intentionally never award a long break for a skipped focus.
          actualNext = 'shortBreak';
          actualCycle = currentCycle; // don't advance
        } else if (mode === 'memorize') {
          // Skip memorize -> go to break, focus was already completed.
          const isLongBreak =
            completedFocusCycles > 0 && completedFocusCycles % settings.cyclesBeforeLongBreak === 0;
          actualNext = isLongBreak ? 'longBreak' : 'shortBreak';
          actualCycle = isLongBreak ? 1 : currentCycle + 1;
        } else {
          // Skip break -> focus
          actualNext = 'focus';
          actualCycle = currentCycle;
        }

        const nextTotal = durationForMode(actualNext, settings);
        set({
          mode: actualNext,
          status: 'idle',
          timeRemaining: nextTotal,
          totalTime: nextTotal,
          currentCycle: actualCycle,
          interruptedThisPhase: false,
          pendingEarlyStop: false,
          earlyStopMode: null,
        });
      },

      updateSettings: (patch) => {
        const next = clampSettings({ ...get().settings, ...patch });
        set({ settings: next });
        emitSync({ type: 'settings_updated', settings: next });
      },

      /**
       * Apply current settings to the active timer if idle/completed.
       * Call this after the user saves settings so the displayed time matches.
       */
      applySettings: () => {
        const { status, mode, settings } = get();
        if (status === 'running' || status === 'paused') return;
        const total = durationForMode(mode, settings);
        set({ timeRemaining: total, totalTime: total });
      },

      logInterruption: (reason) => {
        const {
          mode,
          timeRemaining,
          interruptions,
          focusScore,
          statsDate,
          completedFocusCycles,
          completedMemorizeCycles,
          totalFocusSeconds,
        } = get();
        const event: InterruptionEvent = {
          id: uid(),
          timestamp: Date.now(),
          mode,
          secondsRemaining: timeRemaining,
          reason,
          resumed: false,
        };
        const nextInterruptions = [event, ...interruptions].slice(0, 200);
        const nextScore = Math.max(0, focusScore - 2);
        const nextSummary = buildSummary({
          statsDate,
          completedFocusCycles,
          completedMemorizeCycles,
          totalFocusSeconds,
          focusScore: nextScore,
          interruptions: nextInterruptions,
        });
        set((prev) => ({
          interruptions: nextInterruptions,
          interruptedThisPhase: true,
          focusScore: nextScore,
          dailyHistory: {
            ...prev.dailyHistory,
            [statsDate]: nextSummary,
          },
        }));
        emitSync({ type: 'interruption_upserted', event, summary: nextSummary });
      },

      resolveLatestInterruption: () => {
        const s = get();
        if (s.interruptions.length === 0) return;
        const [latest, ...rest] = s.interruptions;
        if (latest.resumed) return;
        const resolved: InterruptionEvent = { ...latest, resumed: true };
        const nextInterruptions = [resolved, ...rest];
        const summary = buildSummary({
          statsDate: s.statsDate,
          completedFocusCycles: s.completedFocusCycles,
          completedMemorizeCycles: s.completedMemorizeCycles,
          totalFocusSeconds: s.totalFocusSeconds,
          focusScore: s.focusScore,
          interruptions: nextInterruptions,
        });
        set({ interruptions: nextInterruptions });
        emitSync({ type: 'interruption_upserted', event: resolved, summary });
      },

      addMemorizeNote: (text) => {
        const trimmed = text.trim();
        if (!trimmed) return;
        const now = Date.now();
        const note: MemorizeNote = {
          id: uid(),
          timestamp: now,
          updatedAt: now,
          cycle: get().currentCycle,
          mode: 'memorize',
          text: trimmed,
        };
        set({ memorizeNotes: [note, ...get().memorizeNotes].slice(0, 500) });
        emitSync({ type: 'note_upserted', note });
      },

      updateMemorizeNote: (id, text) => {
        const trimmed = text.trim();
        if (!trimmed) return;
        const existing = get().memorizeNotes.find((n) => n.id === id);
        if (!existing) return;
        const updated: MemorizeNote = { ...existing, text: trimmed, updatedAt: Date.now() };
        const nextNotes = get().memorizeNotes.map((n) => (n.id === id ? updated : n));
        set({ memorizeNotes: nextNotes });
        emitSync({ type: 'note_upserted', note: updated });
      },

      deleteMemorizeNote: (id) => {
        const exists = get().memorizeNotes.some((n) => n.id === id);
        if (!exists) return;
        set({ memorizeNotes: get().memorizeNotes.filter((n) => n.id !== id) });
        emitSync({ type: 'note_deleted', id });
      },

      registerSyncListener: (listener) => {
        syncListeners.add(listener);
        return () => {
          syncListeners.delete(listener);
        };
      },

      hydrateFromRemote: ({ settings, notes, deletedNoteIds, summaries, interruptions }) => {
        const state = get();
        const today = todayKey();

        // Merge notes (latest updatedAt wins; respect remote soft-deletes).
        const noteMap = new Map<string, MemorizeNote>();
        for (const n of state.memorizeNotes) {
          if (deletedNoteIds?.has(n.id)) continue;
          noteMap.set(n.id, n);
        }
        for (const rn of notes ?? []) {
          const existing = noteMap.get(rn.id);
          if (!existing || (rn.updatedAt ?? rn.timestamp) >= (existing.updatedAt ?? existing.timestamp)) {
            noteMap.set(rn.id, rn);
          }
        }
        const mergedNotes = Array.from(noteMap.values())
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 500);

        // Merge daily history summaries (keep max counts for each day to avoid regressions).
        const mergedHistory: Record<string, SessionSummary> = { ...state.dailyHistory };
        for (const rs of summaries ?? []) {
          const cur = mergedHistory[rs.date];
          if (!cur) {
            mergedHistory[rs.date] = rs;
          } else {
            mergedHistory[rs.date] = {
              date: rs.date,
              completedFocusCycles: Math.max(cur.completedFocusCycles, rs.completedFocusCycles),
              completedMemorizeCycles: Math.max(
                cur.completedMemorizeCycles,
                rs.completedMemorizeCycles,
              ),
              totalFocusSeconds: Math.max(cur.totalFocusSeconds, rs.totalFocusSeconds),
              interruptions: Math.max(cur.interruptions, rs.interruptions),
              focusScore: Math.max(cur.focusScore, rs.focusScore),
            };
          }
        }

        // Merge interruptions by id.
        const intMap = new Map<string, InterruptionEvent>();
        for (const ev of state.interruptions) intMap.set(ev.id, ev);
        for (const rev of interruptions ?? []) {
          const existing = intMap.get(rev.id);
          if (!existing) {
            intMap.set(rev.id, rev);
          } else if (rev.resumed && !existing.resumed) {
            intMap.set(rev.id, rev);
          }
        }
        const mergedInterruptions = Array.from(intMap.values())
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 200);

        // Update today's active counters only if remote has strictly more progress.
        const remoteToday = mergedHistory[today];
        const nextCompletedFocus = remoteToday
          ? Math.max(state.completedFocusCycles, remoteToday.completedFocusCycles)
          : state.completedFocusCycles;
        const nextCompletedMemorize = remoteToday
          ? Math.max(state.completedMemorizeCycles, remoteToday.completedMemorizeCycles)
          : state.completedMemorizeCycles;
        const nextTotalFocusSeconds = remoteToday
          ? Math.max(state.totalFocusSeconds, remoteToday.totalFocusSeconds)
          : state.totalFocusSeconds;
        const nextFocusScore = remoteToday
          ? Math.max(state.focusScore, remoteToday.focusScore)
          : state.focusScore;

        const nextSettings = settings ? clampSettings({ ...state.settings, ...settings }) : state.settings;
        const shouldResetTime = state.status === 'idle' || state.status === 'completed';
        const nextTotalTime = shouldResetTime ? durationForMode(state.mode, nextSettings) : state.totalTime;

        set({
          settings: nextSettings,
          timeRemaining: shouldResetTime ? nextTotalTime : state.timeRemaining,
          totalTime: nextTotalTime,
          memorizeNotes: mergedNotes,
          dailyHistory: mergedHistory,
          interruptions: mergedInterruptions,
          completedFocusCycles: nextCompletedFocus,
          completedMemorizeCycles: nextCompletedMemorize,
          totalFocusSeconds: nextTotalFocusSeconds,
          focusScore: nextFocusScore,
        });
      },

      resetDailyStats: () => {
        const today = todayKey();
        const empty: SessionSummary = {
          date: today,
          completedFocusCycles: 0,
          completedMemorizeCycles: 0,
          totalFocusSeconds: 0,
          interruptions: 0,
          focusScore: 0,
        };
        set((prev) => ({
          statsDate: today,
          interruptions: [],
          completedFocusCycles: 0,
          completedMemorizeCycles: 0,
          totalFocusSeconds: 0,
          focusScore: 0,
          currentCycle: 1,
          dailyHistory: { ...prev.dailyHistory, [today]: empty },
        }));
        emitSync({ type: 'summary_updated', summary: empty });
      },
    }),
    {
      name: 'focusflow-store-v1',
      storage: createJSONStorage(() => throttledStorage),
      // Persist everything except transient runtime flags that don't make sense across restarts.
      partialize: (state) => ({
        mode: state.mode,
        status: state.status === 'running' ? 'paused' : state.status, // never resume running on cold start
        timeRemaining: state.timeRemaining,
        totalTime: state.totalTime,
        currentCycle: state.currentCycle,
        completedFocusCycles: state.completedFocusCycles,
        completedMemorizeCycles: state.completedMemorizeCycles,
        totalFocusSeconds: state.totalFocusSeconds,
        interruptedThisPhase: state.interruptedThisPhase,
        pendingEarlyStop: false,
        earlyStopMode: null,
        settings: state.settings,
        interruptions: state.interruptions,
        memorizeNotes: state.memorizeNotes,
        dailyHistory: state.dailyHistory,
        focusScore: state.focusScore,
        statsDate: state.statsDate,
      }),
    },
  ),
);

/** Selector helpers */
export const selectProgress = (s: TimerState) =>
  s.totalTime <= 0 ? 0 : (s.totalTime - s.timeRemaining) / s.totalTime;

export const selectTodayInterruptions = (s: TimerState) => {
  const today = todayKey();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startMs = startOfDay.getTime();
  return s.interruptions.filter((i) => i.timestamp >= startMs);
};
