/**
 * FocusFlow design tokens.
 * Dark-mode-first, high-contrast, battery-friendly.
 * The palette is intentionally restrained: one accent color does the work.
 */
export const colors = {
  // Base
  bg: '#0E0F12',
  bgElevated: '#181A1F',
  bgElevated2: '#1F2228',
  bgPressed: '#24272E',

  // Text
  textPrimary: '#F5F6F7',
  textSecondary: '#A7ADB7',
  textMuted: '#6B7280',
  textInverse: '#0E0F12',

  // Accent — electric lime. Used sparingly for focus/active states.
  accent: '#B8FF5C',
  accentSoft: 'rgba(184, 255, 92, 0.14)',
  accentGlow: 'rgba(184, 255, 92, 0.28)',
  accentPressed: '#A3E84D',

  // Mode colors
  focus: '#B8FF5C',       // lime — energy, attention
  shortBreak: '#7DD3FC',  // sky — calm
  longBreak: '#C4B5FD',   // lavender — rest
  memorize: '#FBBF24',    // amber — recall/warmth

  // Semantic
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.14)',
  success: '#4ADE80',
  warning: '#FBBF24',

  // Borders / dividers
  border: '#2A2E36',
  borderSubtle: '#1F232B',

  // Overlay
  overlayScrim: 'rgba(0, 0, 0, 0.6)',
  white: '#FFFFFF',
  transparent: 'transparent',
} as const;

export type ColorName = keyof typeof colors;

export const modeColor: Record<string, string> = {
  focus: colors.focus,
  shortBreak: colors.shortBreak,
  longBreak: colors.longBreak,
  memorize: colors.memorize,
};
