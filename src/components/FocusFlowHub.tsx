import React, { useEffect, useRef } from 'react';
import {
  BackHandler,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { colors } from '@/theme/colors';
import { useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/services/SyncService';

export type HubDestination = 'Analytics' | 'Auth' | 'Account' | 'About';

interface FocusFlowHubProps {
  visible: boolean;
  onClose: () => void;
  onNavigate: (destination: HubDestination) => void;
}

interface HubItem {
  num: string;
  key: 'analytics' | 'auth' | 'profile' | 'about';
  title: string;
  subtitle: string;
  destination: HubDestination;
  badge?: string;
  badgeColor?: string;
}

export function FocusFlowHub({ visible, onClose, onNavigate }: FocusFlowHubProps) {
  const { width: screenW } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const syncStatus = useSyncStore((s) => s.status);

  const panelWidth = Math.min(340, Math.max(280, Math.round(screenW * 0.85)));
  const translateX = useSharedValue(panelWidth + 40);
  const backdropOpacity = useSharedValue(0);
  const navLockRef = useRef(false);

  // Animate in when opened; reset navigation lock each time the Hub opens.
  useEffect(() => {
    if (visible) {
      navLockRef.current = false;
      backdropOpacity.value = withTiming(1, {
        duration: 220,
        easing: Easing.out(Easing.cubic),
      });
      translateX.value = withSpring(0, {
        damping: 22,
        stiffness: 220,
        mass: 0.85,
      });
    } else {
      backdropOpacity.value = withTiming(0, { duration: 180 });
      translateX.value = withTiming(panelWidth + 40, {
        duration: 200,
        easing: Easing.in(Easing.cubic),
      });
    }
  }, [backdropOpacity, panelWidth, translateX, visible]);

  // Handle Android hardware back button while the Hub is visible.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, visible]);

  const handleSelect = (destination: HubDestination) => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onClose();
    // Let the close transition begin cleanly before pushing the next screen.
    setTimeout(() => {
      onNavigate(destination);
    }, 60);
  };

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const syncLabel =
    syncStatus === 'syncing'
      ? 'Syncing'
      : syncStatus === 'error'
        ? 'Sync issue'
        : syncStatus === 'offline'
          ? 'Offline'
          : 'Synced';

  const syncDotColor =
    !user
      ? colors.textMuted
      : syncStatus === 'error'
        ? colors.danger
        : syncStatus === 'syncing'
          ? colors.shortBreak
          : colors.success;

  const displayName = profile?.displayName?.trim() || user?.email?.split('@')[0] || 'Guest';

  const items: HubItem[] = [
    {
      num: '01',
      key: 'analytics',
      title: 'Analytics',
      subtitle: 'Sessions, streaks, focus time & charts',
      destination: 'Analytics',
    },
    {
      num: '02',
      key: 'auth',
      title: user ? 'Account & Sync' : 'Sign In',
      subtitle: user
        ? `Signed in · ${syncLabel}`
        : 'Sign in or create an account to sync',
      destination: user ? 'Account' : 'Auth',
      badge: user ? syncLabel : 'Cloud',
      badgeColor: user ? syncDotColor : colors.accent,
    },
    {
      num: '03',
      key: 'profile',
      title: 'Profile',
      subtitle: user
        ? `${displayName} · goals & details`
        : 'Guest profile & local stats',
      destination: 'Account',
    },
    {
      num: '04',
      key: 'about',
      title: 'About Us',
      subtitle: 'Purpose, philosophy & FocusFlow v2',
      destination: 'About',
    },
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Dimmed backdrop */}
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close FocusFlow Hub"
          />
        </Animated.View>

        {/* Slide-in Hub panel */}
        <Animated.View
          style={[
            styles.panel,
            {
              width: panelWidth,
              paddingTop: Math.max(insets.top, 20) + 12,
              paddingBottom: Math.max(insets.bottom, 20) + 12,
            },
            panelStyle,
          ]}
          accessibilityViewIsModal
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerText}>
              <View style={styles.titleRow}>
                <Text style={styles.title}>FocusFlow Hub</Text>
                <View style={styles.versionBadge}>
                  <Text style={styles.versionBadgeText}>v2</Text>
                </View>
              </View>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, { backgroundColor: syncDotColor }]} />
                <Text style={styles.statusText} numberOfLines={1}>
                  {user ? `${displayName} · ${user.email}` : 'Guest mode · Saved locally'}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close menu"
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M18 6L6 18M6 6l12 12"
                  stroke={colors.textPrimary}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
              </Svg>
            </Pressable>
          </View>

          <View style={styles.divider} />

          {/* Navigation options */}
          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionLabel}>NAVIGATION</Text>

            {items.map((item) => (
              <Pressable
                key={item.key}
                onPress={() => handleSelect(item.destination)}
                style={({ pressed }) => [styles.navCard, pressed && styles.navCardPressed]}
                accessibilityRole="button"
                accessibilityLabel={`${item.num}. ${item.title}. ${item.subtitle}`}
              >
                <View style={styles.iconBox}>
                  <HubIcon kind={item.key} />
                </View>

                <View style={styles.cardBody}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.itemNum}>{item.num}</Text>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.badge ? (
                      <View
                        style={[
                          styles.itemBadge,
                          {
                            borderColor: (item.badgeColor ?? colors.accent) + '55',
                            backgroundColor: (item.badgeColor ?? colors.accent) + '18',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.itemBadgeText,
                            { color: item.badgeColor ?? colors.accent },
                          ]}
                        >
                          {item.badge}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.itemSubtitle} numberOfLines={2}>
                    {item.subtitle}
                  </Text>
                </View>

                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M9 18l6-6-6-6"
                    stroke={colors.textMuted}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </Pressable>
            ))}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <View style={styles.footerAccentBar} />
            <Text style={styles.footerTagline}>Study. Recall. Rest. Repeat.</Text>
            <Text style={styles.footerNote}>
              Opening FocusFlow Hub never interrupts your active timer.
            </Text>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function HubIcon({ kind }: { kind: HubItem['key'] }) {
  switch (kind) {
    case 'analytics':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Rect x={4} y={13} width={4} height={7} rx={1.2} stroke={colors.accent} strokeWidth={1.8} />
          <Rect x={10} y={8} width={4} height={12} rx={1.2} stroke={colors.accent} strokeWidth={1.8} />
          <Rect x={16} y={4} width={4} height={16} rx={1.2} stroke={colors.accent} strokeWidth={1.8} />
        </Svg>
      );
    case 'auth':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Path
            d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4"
            stroke={colors.accent}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <Path
            d="M10 17l5-5-5-5M15 12H3"
            stroke={colors.accent}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'profile':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={8} r={4} stroke={colors.accent} strokeWidth={1.8} />
          <Path
            d="M5 20a7 7 0 0114 0"
            stroke={colors.accent}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </Svg>
      );
    case 'about':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={12} r={9} stroke={colors.accent} strokeWidth={1.8} />
          <Path
            d="M12 11v5M12 8h.01"
            stroke={colors.accent}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(5, 6, 9, 0.72)',
  },
  panel: {
    height: '100%',
    backgroundColor: '#121419',
    borderTopLeftRadius: 28,
    borderBottomLeftRadius: 28,
    borderLeftWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 20,
    shadowColor: '#000',
    shadowOffset: { width: -8, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: Platform.OS === 'android' ? 28 : 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: {
    flex: 1,
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  versionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.35)',
  },
  versionBadgeText: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    color: colors.textSecondary,
    fontSize: 12,
    flexShrink: 1,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.bgElevated2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnPressed: {
    backgroundColor: colors.bgPressed,
    transform: [{ scale: 0.94 }],
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginTop: 18,
    marginBottom: 16,
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: 10,
    paddingBottom: 16,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 2,
    paddingHorizontal: 2,
  },
  navCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgElevated,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  navCardPressed: {
    backgroundColor: colors.bgPressed,
    borderColor: 'rgba(184, 255, 92, 0.45)',
    transform: [{ scale: 0.985 }],
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 3,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'nowrap',
  },
  itemNum: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.4,
  },
  itemTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  itemBadge: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  itemBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  itemSubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  footer: {
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: 6,
  },
  footerAccentBar: {
    width: 32,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.accent,
    marginBottom: 2,
  },
  footerTagline: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  footerNote: {
    color: colors.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
});
