import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/theme/colors';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { SyncService, useSyncStore } from '@/services/SyncService';

export function AccountScreen({ navigation }: { navigation: any }) {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const loading = useAuthStore((s) => s.loading);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const signOut = useAuthStore((s) => s.signOut);

  const syncStatus = useSyncStore((s) => s.status);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const lastError = useSyncStore((s) => s.lastError);

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [goalMinutes, setGoalMinutes] = useState(String(profile?.dailyFocusGoalMinutes ?? 100));
  const [savedNote, setSavedNote] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName ?? '');
    setGoalMinutes(String(profile?.dailyFocusGoalMinutes ?? 100));
  }, [profile?.displayName, profile?.dailyFocusGoalMinutes]);

  const handleSaveProfile = async () => {
    setSavedNote(null);
    const parsedGoal = parseInt(goalMinutes, 10);
    const res = await updateProfile({
      displayName,
      dailyFocusGoalMinutes: Number.isNaN(parsedGoal) ? 100 : parsedGoal,
    });
    if (res.ok) {
      setSavedNote('Profile saved.');
      setTimeout(() => setSavedNote(null), 2000);
    } else if (res.error) {
      setSavedNote(res.error);
    }
  };

  const handleSyncNow = async () => {
    if (!user) return;
    await SyncService.syncNow(user.id);
  };

  const lastSyncLabel = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Not yet';

  const statusColor =
    syncStatus === 'syncing'
      ? colors.shortBreak
      : syncStatus === 'error'
        ? colors.danger
        : syncStatus === 'offline'
          ? colors.warning
          : colors.success;

  const statusText =
    syncStatus === 'syncing'
      ? 'Syncing…'
      : syncStatus === 'error'
        ? 'Sync error'
        : syncStatus === 'offline'
          ? 'Local only'
          : 'Synced';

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

        <Text style={styles.title}>Account & Sync</Text>
        <Text style={styles.subtitle}>
          Manage your Supabase cloud backup, daily focus goal, and sync status.
        </Text>

        {/* Cloud status card */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Supabase status</Text>
            <View style={[styles.pill, { borderColor: statusColor + '66', backgroundColor: statusColor + '18' }]}>
              <View style={[styles.dot, { backgroundColor: statusColor }]} />
              <Text style={[styles.pillText, { color: statusColor }]}>{statusText}</Text>
            </View>
          </View>

          <View style={styles.metaList}>
            <View style={styles.rowBetween}>
              <Text style={styles.metaLabel}>Configured</Text>
              <Text style={styles.metaValue}>{isSupabaseConfigured ? 'Yes' : 'No (env missing)'}</Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.metaLabel}>Last synced</Text>
              <Text style={styles.metaValue}>{lastSyncLabel}</Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.metaLabel}>Pending offline changes</Text>
              <Text style={styles.metaValue}>{pendingCount}</Text>
            </View>
          </View>

          {lastError ? <Text style={styles.errorText}>{lastError}</Text> : null}

          {user && (
            <Pressable
              style={[styles.secondaryBtn, syncStatus === 'syncing' && styles.btnDisabled]}
              onPress={handleSyncNow}
              disabled={syncStatus === 'syncing'}
            >
              {syncStatus === 'syncing' ? (
                <ActivityIndicator color={colors.accent} size="small" />
              ) : (
                <Text style={styles.secondaryBtnText}>Sync now</Text>
              )}
            </Pressable>
          )}
        </View>

        {!user ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Not signed in</Text>
            <Text style={styles.cardBody}>
              Everything works offline right now. Sign in or create a free account to back up your
              recall notes, settings, interruptions, and focus streaks.
            </Text>
            <Pressable style={styles.primaryBtn} onPress={() => navigation.navigate('Auth')}>
              <Text style={styles.primaryBtnText}>Sign in / Create account</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Profile</Text>
              <Text style={styles.emailText}>{user.email}</Text>

              <View style={styles.field}>
                <Text style={styles.label}>Display name</Text>
                <TextInput
                  style={styles.input}
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your name"
                  placeholderTextColor={colors.textMuted}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Daily focus goal (minutes)</Text>
                <TextInput
                  style={styles.input}
                  value={goalMinutes}
                  onChangeText={setGoalMinutes}
                  keyboardType="number-pad"
                  placeholder="100"
                  placeholderTextColor={colors.textMuted}
                />
              </View>

              {savedNote ? <Text style={styles.savedText}>{savedNote}</Text> : null}

              <Pressable
                style={[styles.primaryBtn, loading && styles.btnDisabled]}
                onPress={handleSaveProfile}
                disabled={loading}
              >
                <Text style={styles.primaryBtnText}>Save profile</Text>
              </Pressable>
            </View>

            <Pressable style={styles.signOutBtn} onPress={signOut}>
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48 },
  backBtn: { alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 12, marginBottom: 8 },
  backBtnText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 20 },
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
    gap: 12,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: '700' },
  cardBody: { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
  emailText: { color: colors.textMuted, fontSize: 13 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    gap: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 12, fontWeight: '700' },
  metaList: { gap: 8, marginTop: 2 },
  metaLabel: { color: colors.textMuted, fontSize: 13 },
  metaValue: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  errorText: { color: colors.danger, fontSize: 12, lineHeight: 17 },
  savedText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  field: { gap: 6 },
  label: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: colors.bgElevated2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontSize: 15,
  },
  primaryBtn: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: colors.textInverse, fontSize: 14, fontWeight: '800' },
  secondaryBtn: {
    backgroundColor: colors.bgElevated2,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 4,
  },
  secondaryBtnText: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  btnDisabled: { opacity: 0.5 },
  signOutBtn: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
  },
  signOutText: { color: colors.danger, fontSize: 14, fontWeight: '700' },
});
