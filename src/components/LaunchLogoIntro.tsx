import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

const ICON_MARK = require('../../assets/icons/focusflow-v2-icon.png');
const ICON_WORDMARK = require('../../assets/icons/focusflow-v2-wordmark.png');

const HERO_SIZE = 176;
const BADGE_SIZE = 44;
const DOCK_SCALE = BADGE_SIZE / HERO_SIZE;
const DOCK_LEFT_MARGIN = 16;
const DOCK_TOP_OFFSET = 18;

const V2_BG = '#080412';
const V2_VIOLET = '#8B5CF6';
const V2_VIOLET_SOFT = '#A855F7';
const V2_AMBER = '#FBBF24';

interface LaunchLogoIntroProps {
  /** Called when the user taps the docked floating badge. */
  onLogoPress?: () => void;
}

/**
 * FocusFlow v2 cinematic launch animation & docked floating badge (Android APK only).
 *
 * Timeline:
 *  1. 0–520ms    Hero entrance: spring scale + tilt settle, expanding violet/amber energy rings.
 *  2. 520–1250ms Hold & breathe: subtle scale pulse while wordmark dissolves to the clean icon mark.
 *  3. 1250–2050ms Arc flight: backdrop fades to reveal the app while the icon flies smoothly
 *                 to the top-left corner and shrinks to a 44dp badge with a landing pulse ring.
 *  4. 2050ms+    Docked floating mode: gentle ambient bob + breathing violet halo.
 *                Tap triggers a spring bounce + haptic (+ optional navigation action).
 *                Long-press replays the full launch animation.
 */
export function LaunchLogoIntro({ onLogoPress }: LaunchLogoIntroProps) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [docked, setDocked] = useState(false);
  const [runId, setRunId] = useState(0);
  const reducedMotionRef = useRef(false);

  const dockLeft = insets.left + DOCK_LEFT_MARGIN;
  const dockTop = insets.top + DOCK_TOP_OFFSET;

  const startX = (screenW - HERO_SIZE) / 2;
  const startY = (screenH - HERO_SIZE) / 2 - 20;
  const targetX = dockLeft + BADGE_SIZE / 2 - HERO_SIZE / 2;
  const targetY = dockTop + BADGE_SIZE / 2 - HERO_SIZE / 2;

  // Shared values for the cinematic sequence
  const backdropOpacity = useSharedValue(1);
  const logoOpacity = useSharedValue(0);
  const wordmarkOpacity = useSharedValue(1);
  const iconMarkOpacity = useSharedValue(0);
  const logoScale = useSharedValue(0.58);
  const logoRotate = useSharedValue(-10);
  const posX = useSharedValue(startX);
  const posY = useSharedValue(startY);

  // Expanding aura rings during hero entrance
  const ring1Scale = useSharedValue(0.6);
  const ring1Opacity = useSharedValue(0);
  const ring2Scale = useSharedValue(0.5);
  const ring2Opacity = useSharedValue(0);

  // Landing pulse ring at top-left dock
  const landPulseScale = useSharedValue(0.8);
  const landPulseOpacity = useSharedValue(0);

  // Idle floating & interactive bounce for the docked badge
  const floatY = useSharedValue(0);
  const glowBreath = useSharedValue(0.35);
  const tapScale = useSharedValue(1);
  const tapRotate = useSharedValue(0);

  const fireLightHaptic = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  const fireSoftHaptic = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
  }, []);

  const startDockedIdle = useCallback(() => {
    floatY.value = withRepeat(
      withSequence(
        withTiming(-3, { duration: 1900, easing: Easing.inOut(Easing.sin) }),
        withTiming(2.5, { duration: 2100, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    glowBreath.value = withRepeat(
      withSequence(
        withTiming(0.75, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.28, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
  }, [floatY, glowBreath]);

  const finishFlight = useCallback(() => {
    setDocked(true);
    fireSoftHaptic();
    // Subtle landing ripple around the docked badge
    landPulseScale.value = 0.9;
    landPulseOpacity.value = 0.75;
    landPulseScale.value = withTiming(1.9, {
      duration: 580,
      easing: Easing.out(Easing.cubic),
    });
    landPulseOpacity.value = withTiming(0, {
      duration: 580,
      easing: Easing.out(Easing.cubic),
    });
    startDockedIdle();
  }, [fireSoftHaptic, landPulseOpacity, landPulseScale, startDockedIdle]);

  const runIntro = useCallback(() => {
    setDocked(false);
    floatY.value = 0;

    if (reducedMotionRef.current) {
      backdropOpacity.value = 0;
      setDocked(true);
      glowBreath.value = 0.4;
      return;
    }

    // Reset to hero center state
    backdropOpacity.value = 1;
    logoOpacity.value = 0;
    wordmarkOpacity.value = 1;
    iconMarkOpacity.value = 0;
    logoScale.value = 0.58;
    logoRotate.value = -10;
    posX.value = startX;
    posY.value = startY;
    ring1Scale.value = 0.6;
    ring1Opacity.value = 0;
    ring2Scale.value = 0.5;
    ring2Opacity.value = 0;

    // Phase 1: Entrance spring + energy rings
    logoOpacity.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
    logoScale.value = withSequence(
      withSpring(1.06, { damping: 12, stiffness: 170, mass: 0.75 }),
      withTiming(1.0, { duration: 220, easing: Easing.inOut(Easing.ease) }),
      // Phase 2: gentle breathe
      withTiming(1.05, { duration: 360, easing: Easing.inOut(Easing.sin) }),
      withTiming(1.0, { duration: 260, easing: Easing.inOut(Easing.sin) }),
      // Phase 3: shrink down to badge size during flight
      withDelay(
        80,
        withTiming(DOCK_SCALE, {
          duration: 740,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        }),
      ),
    );
    logoRotate.value = withSequence(
      withSpring(0, { damping: 11, stiffness: 150 }),
      // Subtle banking tilt while flying up-left
      withDelay(
        760,
        withSequence(
          withTiming(-11, { duration: 280, easing: Easing.out(Easing.cubic) }),
          withSpring(0, { damping: 12, stiffness: 190 }),
        ),
      ),
    );

    // Expanding violet & amber rings
    ring1Opacity.value = withSequence(
      withDelay(140, withTiming(0.62, { duration: 180 })),
      withTiming(0, { duration: 760, easing: Easing.out(Easing.cubic) }),
    );
    ring1Scale.value = withDelay(
      140,
      withTiming(1.85, { duration: 920, easing: Easing.out(Easing.cubic) }),
    );
    ring2Opacity.value = withSequence(
      withDelay(280, withTiming(0.45, { duration: 180 })),
      withTiming(0, { duration: 720, easing: Easing.out(Easing.cubic) }),
    );
    ring2Scale.value = withDelay(
      280,
      withTiming(2.15, { duration: 900, easing: Easing.out(Easing.cubic) }),
    );

    // Cross-fade wordmark -> clean icon mark just before takeoff
    wordmarkOpacity.value = withDelay(
      980,
      withTiming(0, { duration: 260, easing: Easing.inOut(Easing.ease) }),
    );
    iconMarkOpacity.value = withDelay(
      960,
      withTiming(1, { duration: 280, easing: Easing.inOut(Easing.ease) }),
    );

    // Phase 3: Flight to top-left corner + reveal app underneath
    const flightDelay = 1220;
    const flightDuration = 760;
    const flightEase = Easing.bezier(0.22, 1, 0.36, 1);

    backdropOpacity.value = withDelay(
      flightDelay - 80,
      withTiming(0, { duration: 540, easing: Easing.out(Easing.cubic) }),
    );

    posX.value = withDelay(
      flightDelay,
      withTiming(targetX, { duration: flightDuration, easing: flightEase }),
    );
    posY.value = withDelay(
      flightDelay,
      withTiming(targetY, { duration: flightDuration, easing: flightEase }, (finished) => {
        if (finished) {
          runOnJS(finishFlight)();
        }
      }),
    );

    // Initial tactile tick shortly after reveal
    const hapticTimer = setTimeout(fireLightHaptic, 160);
    return () => clearTimeout(hapticTimer);
  }, [
    backdropOpacity,
    finishFlight,
    fireLightHaptic,
    floatY,
    glowBreath,
    iconMarkOpacity,
    logoOpacity,
    logoRotate,
    logoScale,
    posX,
    posY,
    ring1Opacity,
    ring1Scale,
    ring2Opacity,
    ring2Scale,
    startX,
    startY,
    targetX,
    targetY,
    wordmarkOpacity,
  ]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let cleanup: (() => void) | undefined;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reducedMotionRef.current = enabled;
      })
      .catch(() => {})
      .finally(() => {
        cleanup = runIntro();
      });
    return () => {
      cleanup?.();
    };
  }, [runId, runIntro]);

  const stopDockedIdle = useCallback(() => {
    cancelAnimation(floatY);
    cancelAnimation(glowBreath);
    floatY.value = 0;
    glowBreath.value = 0.35;
  }, [floatY, glowBreath]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !docked || reducedMotionRef.current) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        startDockedIdle();
      } else {
        stopDockedIdle();
      }
    });
    return () => {
      sub.remove();
      stopDockedIdle();
    };
  }, [docked, startDockedIdle, stopDockedIdle]);

  const handleBadgePress = useCallback(() => {
    fireLightHaptic();
    tapScale.value = withSequence(
      withTiming(0.86, { duration: 90 }),
      withSpring(1.12, { damping: 10, stiffness: 280 }),
      withSpring(1, { damping: 14, stiffness: 220 }),
    );
    tapRotate.value = withSequence(
      withTiming(-12, { duration: 100 }),
      withSpring(0, { damping: 11, stiffness: 220 }),
    );
    onLogoPress?.();
  }, [fireLightHaptic, onLogoPress, tapRotate, tapScale]);

  const handleReplay = useCallback(() => {
    fireSoftHaptic();
    setRunId((n) => n + 1);
  }, [fireSoftHaptic]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const flyingLogoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [
      { translateX: posX.value },
      { translateY: posY.value },
      { scale: logoScale.value },
      { rotate: `${logoRotate.value}deg` },
    ],
  }));

  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmarkOpacity.value,
  }));

  const iconMarkStyle = useAnimatedStyle(() => ({
    opacity: iconMarkOpacity.value,
  }));

  const ring1Style = useAnimatedStyle(() => ({
    opacity: ring1Opacity.value,
    transform: [{ scale: ring1Scale.value }],
  }));

  const ring2Style = useAnimatedStyle(() => ({
    opacity: ring2Opacity.value,
    transform: [{ scale: ring2Scale.value }],
  }));

  const dockedBadgeStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: floatY.value },
      { scale: tapScale.value },
      { rotate: `${tapRotate.value}deg` },
    ],
  }));

  const dockedGlowStyle = useAnimatedStyle(() => ({
    opacity: glowBreath.value,
  }));

  const landingPulseStyle = useAnimatedStyle(() => ({
    opacity: landPulseOpacity.value,
    transform: [{ scale: landPulseScale.value }],
  }));

  // Render strictly in the Android APK as requested.
  if (Platform.OS !== 'android') {
    return null;
  }

  return (
    <>
      {!docked && (
        <View style={styles.overlayContainer} pointerEvents="auto">
          {/* Full-screen deep violet-obsidian backdrop */}
          <Animated.View style={[styles.backdrop, backdropStyle]}>
            {/* Expanding luminous rings behind the hero logo */}
            <Animated.View style={[styles.auraRing, styles.auraRingViolet, ring1Style]} />
            <Animated.View style={[styles.auraRing, styles.auraRingAmber, ring2Style]} />
          </Animated.View>

          {/* Hero logo that cross-fades from wordmark to icon mark and flies top-left */}
          <Animated.View style={[styles.flyingLogoWrap, flyingLogoStyle]}>
            <Animated.Image
              source={ICON_WORDMARK}
              style={[styles.heroImage, wordmarkStyle]}
              resizeMode="contain"
              fadeDuration={0}
            />
            <Animated.Image
              source={ICON_MARK}
              style={[styles.heroImage, StyleSheet.absoluteFillObject, iconMarkStyle]}
              resizeMode="contain"
              fadeDuration={0}
            />
          </Animated.View>
        </View>
      )}

      {docked && (
        <View
          style={[
            styles.dockAnchor,
            {
              top: dockTop,
              left: dockLeft,
            },
          ]}
          pointerEvents="box-none"
        >
          {/* One-shot landing ripple ring */}
          <Animated.View style={[styles.landPulse, landingPulseStyle]} pointerEvents="none" />

          {/* Ambient breathing glow + interactive floating badge */}
          <Animated.View style={[styles.dockGlow, dockedGlowStyle]} pointerEvents="none" />

          <Animated.View style={dockedBadgeStyle}>
            <Pressable
              onPress={handleBadgePress}
              onLongPress={handleReplay}
              delayLongPress={400}
              hitSlop={8}
              style={styles.dockPressable}
              accessibilityRole="button"
              accessibilityLabel="FocusFlow badge. Tap to return home. Long press to replay intro animation."
            >
              <Image source={ICON_MARK} style={styles.dockImage} resizeMode="cover" fadeDuration={0} />
            </Pressable>
          </Animated.View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlayContainer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1200,
    elevation: 40,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: V2_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  auraRing: {
    position: 'absolute',
    width: HERO_SIZE + 36,
    height: HERO_SIZE + 36,
    borderRadius: (HERO_SIZE + 36) / 2,
    borderWidth: 2,
  },
  auraRingViolet: {
    borderColor: V2_VIOLET,
    backgroundColor: 'rgba(139, 92, 246, 0.14)',
  },
  auraRingAmber: {
    borderColor: V2_AMBER,
    backgroundColor: 'rgba(251, 191, 36, 0.06)',
  },
  flyingLogoWrap: {
    position: 'absolute',
    width: HERO_SIZE,
    height: HERO_SIZE,
    borderRadius: 38,
    overflow: 'hidden',
    shadowColor: V2_VIOLET_SOFT,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 28,
  },
  heroImage: {
    width: HERO_SIZE,
    height: HERO_SIZE,
    borderRadius: 38,
  },

  // Docked floating badge
  dockAnchor: {
    position: 'absolute',
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    zIndex: 998,
    elevation: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  landPulse: {
    position: 'absolute',
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: V2_VIOLET_SOFT,
  },
  dockGlow: {
    position: 'absolute',
    width: BADGE_SIZE + 8,
    height: BADGE_SIZE + 8,
    borderRadius: 16,
    backgroundColor: 'rgba(139, 92, 246, 0.35)',
  },
  dockPressable: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(168, 85, 247, 0.65)',
    backgroundColor: V2_BG,
    shadowColor: V2_VIOLET,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 16,
  },
  dockImage: {
    width: '100%',
    height: '100%',
  },
});
