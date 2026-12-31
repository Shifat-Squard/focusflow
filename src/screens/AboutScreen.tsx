import React, { useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/theme/colors';

const V2_ICON = require('../../assets/icons/focusflow-v2-icon.png');
const COMMUNITY_URL = 'https://quorum-study-social.lovable.app/';

const V2_CHANGELOG = [
  {
    tag: 'NEW',
    title: 'FocusFlow v2 Icon & Launch Animation',
    detail:
      'Updated app icon and splash screen with a smooth intro animation that docks to a floating top-left badge in the Android APK.',
  },
  {
    tag: 'NEW',
    title: 'FocusFlow Hub Menu',
    detail:
      'Clean top-right menu button opening a slide-in hub with Analytics, Sign In, Profile, and About Us without interrupting your timer.',
  },
  {
    tag: 'NEW',
    title: 'Enhanced Profile & About Us',
    detail:
      'Real progress statistics for both guest and signed-in users, developer credit, and direct community link.',
  },
  {
    tag: 'FIXED',
    title: 'Floating Overlay Improvements',
    detail:
      'Fixed Android 14+ foreground service support, off-screen panel positioning, outside-tap dismiss, drag jitter, and shortened Open / Remove labels.',
  },
  {
    tag: 'PERF',
    title: 'Low-Power & Stability Optimizations',
    detail:
      'Eliminated per-second full-screen re-renders, fixed the overlay permission loop, throttled local storage and notification updates, and paused idle animations in background.',
  },
];

const PILLARS = [
  {
    num: '01',
    title: 'Structured Focus Cycles',
    description:
      'Move effortlessly between Focus, Memorize, Short Break, and Long Break phases built around deep study sessions.',
  },
  {
    num: '02',
    title: 'Active Recall Tracking',
    description:
      'Capture quick recall notes right after each session and log interruptions so you can actually measure concentration.',
  },
  {
    num: '03',
    title: 'Floating Timer Overlay',
    description:
      'Keep your countdown visible across other apps on Android so switching resources never pulls you out of flow.',
  },
  {
    num: '04',
    title: 'Offline-First Analytics',
    description:
      'Every session, streak, and statistic works locally first. Optional Supabase sync backs up your progress across devices.',
  },
];

export function AboutScreen({ navigation }: { navigation: any }) {
  const [changelogVisible, setChangelogVisible] = useState(false);

  const handleOpenCommunity = async () => {
    try {
      const supported = await Linking.canOpenURL(COMMUNITY_URL);
      if (supported) {
        await Linking.openURL(COMMUNITY_URL);
      } else {
        Alert.alert('Unable to open link', COMMUNITY_URL);
      }
    } catch {
      Alert.alert('Unable to open link', 'Please try again later.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backBtnText}>← Back</Text>
        </Pressable>

        {/* Hero identity card */}
        <View style={styles.heroCard}>
          <View style={styles.logoFrame}>
            <Image source={V2_ICON} style={styles.logoImage} resizeMode="cover" />
          </View>
          <View style={styles.versionPill}>
            <Text style={styles.versionPillText}>VERSION 2.0</Text>
          </View>
          <Text style={styles.heroTitle}>FocusFlow</Text>
          <Text style={styles.heroTagline}>Study. Recall. Rest. Repeat.</Text>
        </View>

        {/* Purpose */}
        <View style={styles.card}>
          <Text style={styles.eyebrow}>OUR PURPOSE</Text>
          <Text style={styles.cardTitle}>Built for calm, measurable deep work</Text>
          <Text style={styles.cardBody}>
            FocusFlow is a focused productivity and study-tracking companion designed to remove
            friction between planning a session, staying locked in, and verifying what you actually
            remembered.
          </Text>
          <Text style={styles.cardBody}>
            Instead of noisy dashboards or distracting feeds, every screen stays dark, clear, and
            fast so your attention stays on the work that matters.
          </Text>
        </View>

        {/* Core pillars */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>What powers FocusFlow</Text>
        </View>
        <View style={styles.pillarList}>
          {PILLARS.map((pillar) => (
            <View key={pillar.num} style={styles.pillarCard}>
              <Text style={styles.pillarNum}>{pillar.num}</Text>
              <View style={styles.pillarBody}>
                <Text style={styles.pillarTitle}>{pillar.title}</Text>
                <Text style={styles.pillarDesc}>{pillar.description}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* What's new / Check for updates */}
        <View style={styles.card}>
          <View style={styles.changelogHeaderRow}>
            <View style={styles.changelogTitleWrap}>
              <Text style={styles.eyebrow}>RELEASE NOTES</Text>
              <Text style={styles.cardTitle}>What's new in v2.0</Text>
            </View>
            <View style={styles.installedBadge}>
              <Text style={styles.installedBadgeText}>v2.0.0</Text>
            </View>
          </View>
          <Text style={styles.cardBody}>
            Review every new feature, overlay fix, and low-power optimization included in this
            release.
          </Text>
          <View style={styles.releaseActions}>
            <Pressable
              onPress={() => setChangelogVisible(true)}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.secondaryBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel="View What's new in version 2.0"
            >
              <Text style={styles.secondaryBtnText}>View changelog</Text>
            </Pressable>
            <Pressable
              onPress={() => setChangelogVisible(true)}
              style={({ pressed }) => [styles.outlineBtn, pressed && styles.secondaryBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel="Check for updates"
            >
              <Text style={styles.outlineBtnText}>Check for updates</Text>
            </Pressable>
          </View>
        </View>

        {/* Privacy & Reliability */}
        <View style={styles.card}>
          <Text style={styles.eyebrow}>PRIVACY & RELIABILITY</Text>
          <Text style={styles.cardTitle}>Your data works offline first</Text>
          <Text style={styles.cardBody}>
            You do not need an account to use FocusFlow. Your timer state, session history,
            analytics, and recall notes are saved locally on your device. Signing in simply enables
            optional cloud backup and sync via Supabase.
          </Text>
        </View>

        {/* Developer */}
        <View style={styles.card}>
          <Text style={styles.eyebrow}>DEVELOPER</Text>
          <View style={styles.devRow}>
            <View style={styles.devAvatar}>
              <Text style={styles.devAvatarText}>S</Text>
            </View>
            <View style={styles.devInfo}>
              <Text style={styles.devName}>Syed Ahmad Shifat</Text>
              <Text style={styles.devRole}>Creator & Developer, FocusFlow</Text>
            </View>
          </View>
        </View>

        {/* Community */}
        <View style={styles.card}>
          <Text style={styles.eyebrow}>COMMUNITY</Text>
          <Text style={styles.cardTitle}>Join our study community</Text>
          <Text style={styles.cardBody}>
            Connect with other learners, share focus progress, and stay motivated together.
          </Text>
          <Pressable
            onPress={handleOpenCommunity}
            style={({ pressed }) => [styles.communityBtn, pressed && styles.communityBtnPressed]}
            accessibilityRole="link"
            accessibilityLabel="Open FocusFlow community"
          >
            <Text style={styles.communityBtnText}>Open Community →</Text>
          </Pressable>
          <Text style={styles.communityUrl} numberOfLines={1}>
            quorum-study-social.lovable.app
          </Text>
        </View>

        <Text style={styles.footerText}>FocusFlow v2.0.0 · Study. Recall. Rest. Repeat.</Text>
      </ScrollView>

      {/* Changelog / Updates Modal */}
      <Modal
        visible={changelogVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setChangelogVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setChangelogVisible(false)}
            accessibilityLabel="Close changelog"
          />
          <View style={styles.modalCard} accessibilityViewIsModal>
            <View style={styles.modalHeader}>
              <View style={styles.changelogTitleWrap}>
                <Text style={styles.eyebrow}>CURRENT VERSION · v2.0.0</Text>
                <Text style={styles.modalTitle}>What's new in v2.0</Text>
              </View>
              <Pressable
                onPress={() => setChangelogVisible(false)}
                style={styles.modalCloseBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={styles.modalCloseText}>✕</Text>
              </Pressable>
            </View>

            <ScrollView
              style={styles.modalList}
              contentContainerStyle={styles.modalListContent}
              showsVerticalScrollIndicator={false}
            >
              {V2_CHANGELOG.map((item) => (
                <View key={item.title} style={styles.changeItem}>
                  <View style={styles.changeTopRow}>
                    <View
                      style={[
                        styles.changeTag,
                        item.tag === 'FIXED' && styles.changeTagFixed,
                        item.tag === 'PERF' && styles.changeTagPerf,
                      ]}
                    >
                      <Text
                        style={[
                          styles.changeTagText,
                          item.tag === 'FIXED' && styles.changeTagTextFixed,
                          item.tag === 'PERF' && styles.changeTagTextPerf,
                        ]}
                      >
                        {item.tag}
                      </Text>
                    </View>
                    <Text style={styles.changeTitle}>{item.title}</Text>
                  </View>
                  <Text style={styles.changeDetail}>{item.detail}</Text>
                </View>
              ))}
            </ScrollView>

            <View style={styles.modalFooter}>
              <Text style={styles.updateNote}>
                Running FocusFlow v2.0.0. Follow the community page for future APK releases.
              </Text>
              <Pressable
                onPress={() => {
                  setChangelogVisible(false);
                  void handleOpenCommunity();
                }}
                style={({ pressed }) => [styles.communityBtn, pressed && styles.communityBtnPressed]}
                accessibilityRole="link"
                accessibilityLabel="Check community for new releases"
              >
                <Text style={styles.communityBtnText}>Check Community for Releases →</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 48,
  },
  backBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingRight: 12,
    marginBottom: 8,
  },
  backBtnText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: '600',
  },
  heroCard: {
    backgroundColor: colors.bgElevated,
    borderRadius: 24,
    paddingVertical: 28,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    marginBottom: 16,
  },
  logoFrame: {
    width: 82,
    height: 82,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(168, 85, 247, 0.55)',
    backgroundColor: '#080412',
    marginBottom: 14,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  versionPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.3)',
    marginBottom: 10,
  },
  versionPillText: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  heroTitle: {
    color: colors.textPrimary,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  heroTagline: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '600',
    marginTop: 6,
    letterSpacing: 0.2,
  },
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
    gap: 10,
  },
  eyebrow: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  cardBody: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
  },
  sectionHeader: {
    marginBottom: 10,
    marginTop: 2,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  pillarList: {
    gap: 10,
    marginBottom: 16,
  },
  pillarCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.bgElevated,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillarNum: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    paddingTop: 2,
  },
  pillarBody: {
    flex: 1,
    gap: 4,
  },
  pillarTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  pillarDesc: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  devRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 2,
  },
  devAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  devAvatarText: {
    color: colors.accent,
    fontSize: 18,
    fontWeight: '800',
  },
  devInfo: {
    flex: 1,
    gap: 2,
  },
  devName: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  devRole: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  communityBtn: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  communityBtnPressed: {
    backgroundColor: colors.accentPressed,
    transform: [{ scale: 0.985 }],
  },
  communityBtnText: {
    color: colors.textInverse,
    fontSize: 14,
    fontWeight: '800',
  },
  communityUrl: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  changelogHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  changelogTitleWrap: {
    flex: 1,
    gap: 4,
  },
  installedBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.35)',
  },
  installedBadgeText: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  releaseActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.bgElevated2,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnPressed: {
    backgroundColor: colors.bgPressed,
    transform: [{ scale: 0.985 }],
  },
  secondaryBtnText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  outlineBtn: {
    flex: 1,
    backgroundColor: colors.accentSoft,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.35)',
  },
  outlineBtnText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 6, 9, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '82%',
    backgroundColor: '#121419',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  modalTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.bgElevated2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  modalList: {
    flexGrow: 0,
  },
  modalListContent: {
    gap: 10,
    paddingBottom: 12,
  },
  changeItem: {
    backgroundColor: colors.bgElevated,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: 5,
  },
  changeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  changeTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.accentSoft,
  },
  changeTagFixed: {
    backgroundColor: 'rgba(125, 211, 252, 0.14)',
  },
  changeTagPerf: {
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
  },
  changeTagText: {
    color: colors.accent,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  changeTagTextFixed: {
    color: colors.shortBreak,
  },
  changeTagTextPerf: {
    color: colors.memorize,
  },
  changeTitle: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    flex: 1,
  },
  changeDetail: {
    color: colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  modalFooter: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: 8,
  },
  updateNote: {
    color: colors.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: 'center',
  },
  footerText: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
});
