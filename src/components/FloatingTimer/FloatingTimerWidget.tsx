import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useTimerStore } from '@/store/useTimerStore';
import { colors, modeColor } from '@/theme/colors';
import { formatTime } from '@/utils/time';
import { MODE_LABELS } from '@/types';
import type { TimerMode } from '@/types';

/**
 * FloatingTimerWidget
 *
 * A draggable, semi-transparent floating timer bubble that stays on top of the
 * app content. This is the in-app counterpart to the system overlay.
 *
 * Behavior (per spec):
 * - Draggable anywhere on screen.
 * - Semi-transparent until hovered/pressed.
 * - Shows countdown + a progress ring.
 * - Tap toggles pause/play.
 * - Long-press opens a mini menu (Pause/Resume, Stop, Switch Mode).
 * - Snaps to the nearest horizontal edge on release so it doesn't block content.
 *
 * System overlay note:
 * - Android: the real "over other apps" overlay is rendered by
 *   `FloatingTimerService.kt` (SYSTEM_ALERT_WINDOW). This component mirrors its
 *   look and is also used inside the app as a persistent mini control.
 * - iOS: the real overlay is a Picture-in-Picture window (AVPictureInPictureController).
 *   This component is used in-app; when backgrounded, the PiP controller takes over.
 */

const BUBBLE_SIZE = 72;
const RING_RADIUS = 30;
const RING_STROKE = 4;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const EDGE_MARGIN = 12;
const SNAP_SPRING = { damping: 18, stiffness: 180, mass: 0.8 };

interface Props {
  /** Optional initial position. Defaults to bottom-right. */
  initialX?: number;
  initialY?: number;
  /** When false, the widget hides itself (but stays mounted). */
  visible?: boolean;
}

export function FloatingTimerWidget({ initialX, initialY, visible = true }: Props) {
  const { width: screenW, height: screenH } = useWindowDimensions();

  const mode = useTimerStore((s) => s.mode);
  const status = useTimerStore((s) => s.status);
  const timeRemaining = useTimerStore((s) => s.timeRemaining);
  const totalTime = useTimerStore((s) => s.totalTime);
  const start = useTimerStore((s) => s.start);
  const pause = useTimerStore((s) => s.pause);
  const resume = useTimerStore((s) => s.resume);
  const requestEarlyStop = useTimerStore((s) => s.requestEarlyStop);
  const skipPhase = useTimerStore((s) => s.skipPhase);

  const [menuOpen, setMenuOpen] = useState(false);
  const [pressed, setPressed] = useState(false);

  const defaultX = initialX ?? screenW - BUBBLE_SIZE - EDGE_MARGIN;
  const defaultY = initialY ?? screenH - BUBBLE_SIZE - 160;

  const translateX = useSharedValue(defaultX);
  const translateY = useSharedValue(defaultY);
  const dragStartX = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(0.72);

  const accent = modeColor[mode] ?? colors.accent;
  const isRunning = status === 'running';
  const progress = totalTime > 0 ? (totalTime - timeRemaining) / totalTime : 0;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);

  const snapToEdge = useCallback(
    (x: number) => {
      'worklet';
      const mid = screenW / 2;
      const snapX = x + BUBBLE_SIZE / 2 < mid ? EDGE_MARGIN : screenW - BUBBLE_SIZE - EDGE_MARGIN;
      return snapX;
    },
    [screenW],
  );

  const clampY = useCallback(
    (y: number) => {
      'worklet';
      const minY = EDGE_MARGIN + 48; // keep clear of status bar
      const maxY = screenH - BUBBLE_SIZE - EDGE_MARGIN - 80; // keep clear of nav
      return Math.min(maxY, Math.max(minY, y));
    },
    [screenH],
  );

  const handleTapRef = React.useRef<() => void>(() => {});
  handleTapRef.current = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    if (status === 'running') pause('pause');
    else if (status === 'paused') resume();
    else start();
  };

  const handleTap = useCallback(() => {
    handleTapRef.current();
  }, []);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .onBegin(() => {
          dragStartX.value = translateX.value;
          dragStartY.value = translateY.value;
          scale.value = withTiming(1.06, { duration: 120 });
          opacity.value = withTiming(1, { duration: 120 });
          runOnJS(setPressed)(true);
        })
        .onUpdate((e) => {
          translateX.value = dragStartX.value + e.translationX;
          translateY.value = dragStartY.value + e.translationY;
        })
        .onEnd(() => {
          const snappedX = snapToEdge(translateX.value);
          const clampedY = clampY(translateY.value);
          translateX.value = withSpring(snappedX, SNAP_SPRING);
          translateY.value = withSpring(clampedY, SNAP_SPRING);
          scale.value = withTiming(1, { duration: 140 });
          opacity.value = withTiming(0.72, { duration: 180 });
          runOnJS(setPressed)(false);
        })
        .onFinalize(() => {
          runOnJS(setPressed)(false);
        }),
    [clampY, dragStartX, dragStartY, opacity, scale, snapToEdge, translateX, translateY],
  );

  const longPress = useMemo(
    () =>
      Gesture.LongPress()
        .minDuration(350)
        .onStart(() => {
          runOnJS(setMenuOpen)(true);
        }),
    [],
  );

  const tap = useMemo(
    () =>
      Gesture.Tap()
        .numberOfTaps(1)
        .maxDuration(250)
        .onEnd(() => {
          runOnJS(handleTap)();
        }),
    [handleTap],
  );

  // Compose: long-press takes priority over tap; pan works simultaneously with both.
  const composed = useMemo(
    () => Gesture.Simultaneous(pan, Gesture.Exclusive(longPress, tap)),
    [pan, longPress, tap],
  );

  function handleStop() {
    setMenuOpen(false);
    requestEarlyStop();
  }

  function handleSkip() {
    setMenuOpen(false);
    skipPhase();
  }

  function handleToggle() {
    setMenuOpen(false);
    if (status === 'running') pause('pause');
    else if (status === 'paused') resume();
    else start();
  }

  const containerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
    opacity: opacity.value,
  }));

  if (!visible) return null;

  return (
    <>
      <GestureDetector gesture={composed}>
        <Animated.View style={[styles.bubble, containerStyle]} accessibilityRole="button"
          accessibilityLabel={`Floating timer. ${MODE_LABELS[mode]}. ${formatTime(timeRemaining)} remaining. ${isRunning ? 'Running' : 'Paused'}. Tap to ${isRunning ? 'pause' : 'play'}. Long press for options.`}>
          <View style={[styles.bubbleInner, { borderColor: accent }]}>
            <Svg width={BUBBLE_SIZE} height={BUBBLE_SIZE} style={styles.ringSvg}>
              {/* Track */}
              <Circle
                cx={BUBBLE_SIZE / 2}
                cy={BUBBLE_SIZE / 2}
                r={RING_RADIUS}
                stroke="rgba(255,255,255,0.12)"
                strokeWidth={RING_STROKE}
                fill="none"
              />
              {/* Progress */}
              <Circle
                cx={BUBBLE_SIZE / 2}
                cy={BUBBLE_SIZE / 2}
                r={RING_RADIUS}
                stroke={accent}
                strokeWidth={RING_STROKE}
                fill="none"
                strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                rotation={-90}
                originX={BUBBLE_SIZE / 2}
                originY={BUBBLE_SIZE / 2}
              />
            </Svg>

            <View style={styles.bubbleContent}>
              <Text style={[styles.timeText, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>
                {formatTime(timeRemaining)}
              </Text>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, { backgroundColor: isRunning ? accent : colors.textMuted }]} />
                <Text style={[styles.modeText, { color: accent }]} numberOfLines={1}>
                  {shortModeLabel(mode)}
                </Text>
              </View>
            </View>
          </View>
        </Animated.View>
      </GestureDetector>

      {menuOpen && (
        <Pressable style={styles.menuScrim} onPress={() => setMenuOpen(false)}>
          <View style={[styles.menu, { borderColor: accent }]}>
            <Text style={styles.menuTitle}>{MODE_LABELS[mode]}</Text>
            <Text style={styles.menuTime}>{formatTime(timeRemaining)}</Text>

            <Pressable style={[styles.menuBtn, styles.menuBtnPrimary, { backgroundColor: accent }]} onPress={handleToggle}>
              <Text style={styles.menuBtnPrimaryText}>
                {status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : 'Start'}
              </Text>
            </Pressable>

            <Pressable style={styles.menuBtn} onPress={handleSkip}>
              <Text style={styles.menuBtnText}>Skip phase</Text>
            </Pressable>

            <Pressable style={[styles.menuBtn, styles.menuBtnDanger]} onPress={handleStop}>
              <Text style={styles.menuBtnDangerText}>Stop early</Text>
            </Pressable>

            <Pressable style={styles.menuClose} onPress={() => setMenuOpen(false)}>
              <Text style={styles.menuCloseText}>Close</Text>
            </Pressable>
          </View>
        </Pressable>
      )}
    </>
  );
}

function shortModeLabel(mode: TimerMode): string {
  switch (mode) {
    case 'focus':
      return 'FOCUS';
    case 'shortBreak':
      return 'BREAK';
    case 'longBreak':
      return 'REST';
    case 'memorize':
      return 'RECALL';
  }
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    zIndex: 999,
    elevation: 20,
    // Shadow (iOS)
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  bubbleInner: {
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    borderRadius: BUBBLE_SIZE / 2,
    backgroundColor: 'rgba(24, 26, 31, 0.92)',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ringSvg: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  bubbleContent: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  timeText: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 4,
  },
  statusDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  modeText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.8,
  },

  // Menu
  menuScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    zIndex: 1000,
    elevation: 30,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  menu: {
    width: 260,
    backgroundColor: colors.bgElevated,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    alignItems: 'center',
  },
  menuTitle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  menuTime: {
    color: colors.textPrimary,
    fontSize: 40,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginTop: 6,
    marginBottom: 18,
  },
  menuBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: colors.bgElevated2,
    alignItems: 'center',
    marginBottom: 10,
  },
  menuBtnPrimary: {
    marginBottom: 10,
  },
  menuBtnPrimaryText: {
    color: colors.textInverse,
    fontSize: 15,
    fontWeight: '700',
  },
  menuBtnText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  menuBtnDanger: {
    backgroundColor: colors.dangerSoft,
  },
  menuBtnDangerText: {
    color: colors.danger,
    fontSize: 15,
    fontWeight: '600',
  },
  menuClose: {
    marginTop: 4,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  menuCloseText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
});
