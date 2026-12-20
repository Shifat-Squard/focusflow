import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/theme/colors';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useAuthStore } from '@/store/useAuthStore';

type AuthMode = 'signin' | 'signup';

export function AuthScreen({ navigation }: { navigation: any }) {
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const loading = useAuthStore((s) => s.loading);
  const storeError = useAuthStore((s) => s.error);
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const clearError = useAuthStore((s) => s.clearError);

  const error = localError ?? storeError;

  const switchMode = (next: AuthMode) => {
    setAuthMode(next);
    setLocalError(null);
    setInfoMessage(null);
    clearError();
  };

  const handleSubmit = async () => {
    setLocalError(null);
    setInfoMessage(null);
    clearError();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    if (authMode === 'signin') {
      const res = await signIn(cleanEmail, password);
      if (res.ok) {
        navigation.goBack();
      }
      return;
    }

    const res = await signUp(cleanEmail, password, displayName);
    if (res.ok) {
      if (res.needsConfirmation) {
        setInfoMessage(
          'Account created! Check your email to confirm your address, then sign in.',
        );
        setAuthMode('signin');
      } else {
        navigation.goBack();
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={styles.backBtnText}>← Back</Text>
          </Pressable>

          <Text style={styles.eyebrow}>CLOUD SYNC</Text>
          <Text style={styles.title}>
            {authMode === 'signin' ? 'Welcome back' : 'Create your account'}
          </Text>
          <Text style={styles.subtitle}>
            Sync focus sessions, recall notes, settings, and streaks securely with Supabase.
          </Text>

          {!isSupabaseConfigured && (
            <View style={styles.warnCard}>
              <Text style={styles.warnTitle}>Supabase keys not set</Text>
              <Text style={styles.warnBody}>
                This build doesn't have EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
                configured yet. You can still use FocusFlow completely offline — add the keys as
                GitHub Actions secrets and rebuild to enable cloud sync.
              </Text>
            </View>
          )}

          <View style={styles.tabs}>
            <Pressable
              style={[styles.tab, authMode === 'signin' && styles.tabActive]}
              onPress={() => switchMode('signin')}
            >
              <Text style={[styles.tabText, authMode === 'signin' && styles.tabTextActive]}>
                Sign in
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tab, authMode === 'signup' && styles.tabActive]}
              onPress={() => switchMode('signup')}
            >
              <Text style={[styles.tabText, authMode === 'signup' && styles.tabTextActive]}>
                Create account
              </Text>
            </Pressable>
          </View>

          <View style={styles.form}>
            {authMode === 'signup' && (
              <View style={styles.field}>
                <Text style={styles.label}>Display name</Text>
                <TextInput
                  style={styles.input}
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Alex"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="words"
                />
              </View>
            )}

            <View style={styles.field}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="At least 6 characters"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                autoCapitalize="none"
              />
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {infoMessage ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>{infoMessage}</Text>
              </View>
            ) : null}

            <Pressable
              style={[
                styles.submitBtn,
                (!isSupabaseConfigured || loading) && styles.submitBtnDisabled,
              ]}
              onPress={handleSubmit}
              disabled={!isSupabaseConfigured || loading}
            >
              {loading ? (
                <ActivityIndicator color={colors.textInverse} />
              ) : (
                <Text style={styles.submitBtnText}>
                  {authMode === 'signin' ? 'Sign in' : 'Create account'}
                </Text>
              )}
            </Pressable>

            <Pressable onPress={() => navigation.goBack()} style={styles.offlineBtn}>
              <Text style={styles.offlineBtnText}>Continue offline without an account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48 },
  backBtn: { alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 12, marginBottom: 12 },
  backBtnText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  eyebrow: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 8,
  },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 8 },
  warnCard: {
    backgroundColor: '#1C1A14',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    marginTop: 18,
  },
  warnTitle: { color: colors.warning, fontSize: 13, fontWeight: '700', marginBottom: 4 },
  warnBody: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.bgElevated,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 22,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  tabActive: { backgroundColor: colors.bgElevated2 },
  tabText: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: colors.textPrimary },
  form: { marginTop: 20, gap: 16 },
  field: { gap: 6 },
  label: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: colors.bgElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: colors.textPrimary,
    fontSize: 15,
  },
  errorBox: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
  },
  errorText: { color: colors.danger, fontSize: 13, lineHeight: 18 },
  infoBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.35)',
  },
  infoText: { color: colors.accent, fontSize: 13, lineHeight: 18 },
  submitBtn: {
    backgroundColor: colors.accent,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  submitBtnDisabled: { opacity: 0.45 },
  submitBtnText: { color: colors.textInverse, fontSize: 15, fontWeight: '800' },
  offlineBtn: { alignItems: 'center', paddingVertical: 10 },
  offlineBtnText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
});
