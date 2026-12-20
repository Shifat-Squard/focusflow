export type TimerMode = 'focus' | 'shortBreak' | 'longBreak' | 'memorize';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export type AmbientSoundType = 'none' | 'rain' | 'cafe' | 'lofi' | 'white_noise';

export interface TimerSettings {
  /** Focus/study duration in minutes */
  focusMinutes: number;
  /** Short break duration in minutes */
  shortBreakMinutes: number;
  /** Long break duration in minutes */
  longBreakMinutes: number;
  /** Memorization/active-recall duration in minutes */
  memorizeMinutes: number;
  /** Number of focus cycles before a long break */
  cyclesBeforeLongBreak: number;
  /** When true, flow becomes Focus -> Memorize -> Break */
  memorizeEnabled: boolean;
  /** Require a written recall note before leaving memorize mode */
  requireMemorizeNote: boolean;
  /** Minimum characters for the memorize note when required */
  memorizeNoteMinChars: number;
  /** Ambient sound during focus */
  ambientSoundEnabled: boolean;
  /** Selected ambient sound */
  ambientSoundType: AmbientSoundType;
  /** Auto-start the next phase after a short countdown */
  autoStartNextPhase: boolean;
  /** Show the floating overlay timer when a session is running */
  floatingTimerEnabled: boolean;
}

export interface InterruptionEvent {
  id: string;
  timestamp: number; // epoch ms
  mode: TimerMode;
  secondsRemaining: number;
  /** What caused it: user paused, left app without overlay, or stopped early */
  reason: 'pause' | 'app_background' | 'stopped_early';
  /** Whether the user resumed after this interruption */
  resumed: boolean;
}

export interface MemorizeNote {
  id: string;
  timestamp: number;
  updatedAt?: number;
  cycle: number;
  mode: 'memorize';
  text: string;
}

export interface SessionSummary {
  date: string; // YYYY-MM-DD
  completedFocusCycles: number;
  completedMemorizeCycles: number;
  totalFocusSeconds: number;
  interruptions: number;
  focusScore: number;
}

export interface CompletedSessionRecord {
  id: string;
  mode: TimerMode;
  durationSeconds: number;
  completedAt: number;
  sessionDate: string; // YYYY-MM-DD
  interrupted: boolean;
  scoreDelta: number;
}

export interface UserProfile {
  id: string;
  email: string | null;
  displayName: string;
  dailyFocusGoalMinutes: number;
}

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline';

export interface FloatingTimerPayload {
  remainingSeconds: number;
  totalSeconds: number;
  mode: TimerMode;
  isRunning: boolean;
  cycle: number;
  totalCycles: number;
}

export const DEFAULT_SETTINGS: TimerSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  memorizeMinutes: 3,
  cyclesBeforeLongBreak: 4,
  memorizeEnabled: true,
  requireMemorizeNote: false,
  memorizeNoteMinChars: 50,
  ambientSoundEnabled: false,
  ambientSoundType: 'rain',
  autoStartNextPhase: false,
  floatingTimerEnabled: true,
};

export const MODE_LABELS: Record<TimerMode, string> = {
  focus: 'Focus',
  shortBreak: 'Short Break',
  longBreak: 'Long Break',
  memorize: 'Memorize',
};

export const MODE_DESCRIPTIONS: Record<TimerMode, string> = {
  focus: 'Deep work. Protect this time.',
  shortBreak: 'Step away. Breathe. Reset.',
  longBreak: 'You earned it. Take a real break.',
  memorize: 'Active recall — write what you remember.',
};
