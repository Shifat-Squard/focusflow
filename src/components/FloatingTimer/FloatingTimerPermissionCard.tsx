import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform, AppState } from 'react-native';
import { colors } from '@/theme/colors';
import { getOverlayPermissionRationale } from '@/utils/permissions';
import { isNativeModuleAvailable } from '@/native/FloatingTimer';
import { FloatingTimerService } from '@/services/FloatingTimerService';
import { useTimerStore } from '@/store/useTimerStore';

/**
 * FloatingTimerPermissionCard
 *
 * Explains why the overlay permission is needed and provides a single CTA to
 * grant it. This is shown on the dashboard when:
 * - the user has enabled "Floating timer" in settings, but
 * - the system permission has not been granted (Android), or
 * - PiP is unavailable (iOS).
 *
 * Permission logic (Android):
 * 1. Check Settings.canDrawOverlays() via the native bridge.
 * 2. If false, show rationale + CTA.
 * 3. CTA opens ACTION_MANAGE_OVERLAY_PERMISSION for this package.
 * 4. On return to foreground, re-check and only then auto-enable the feature.
 *
 * The critical rule this card enforces: `requestOverlayPermission()` only means
 * "the Settings screen was opened". Enabling the feature on that signal makes
 * the overlay service re-enter the permission path on every store tick and
 * bounce the user back to Settings forever. So the card treats the native
 * return value as a hint and always trusts a follow-up real check instead.
 *
 * Permission logic (iOS):
 * 1. Check AVPictureInPictureController.isPictureInPictureSupported().
 * 2. If false, explain limitation and offer Live Activity fallback.
 * 3. No runtime permission prompt exists; PiP is a capability.
 */
type CardState = 'checking' | 'granted' | 'denied' | 'prompting' | 'unavailable';

export function FloatingTimerPermissionCard() {
  const floatingTimerEnabled = useTimerStore((s) => s.settings.floatingTimerEnabled);
  const updateSettings = useTimerStore((s) => s.updateSettings);

  const [state, setState] = useState<CardState>('checking');
  const [hint, setHint] = useState<string | null>(null);

  const rationale = getOverlayPermissionRationale();
  const nativeLinked = isNativeModuleAvailable();

  /** Re-read the real system grant. Safe to call often (cached in the service). */
  const refresh = useCallback(async (force = false): Promise<boolean> => {
    if (!nativeLinked) {
      setState('unavailable');
      return false;
    }
    const ok = await FloatingTimerService.refreshPermission(force);
    setState(ok ? 'granted' : 'denied');
    return ok;
  }, [nativeLinked]);

  useEffect(() => {
    void refresh(true);
  }, [refresh]);

  // Re-check when the user returns from the system settings screen.
  useEffect(() => {
    if (!floatingTimerEnabled) return;
    const sub = AppState.addEventListener('change', async (next) => {
      if (next !== 'active') return;
      const ok = await FloatingTimerService.refreshPermission(true);
      // Both this handler and handleRequest() end with a forced native check, so
      // whichever lands last writes the same truthful value. Never trust the
      // "Settings screen opened" signal here — that was the card-state bug.
      setState(ok ? 'granted' : 'denied');
      if (ok) {
        setHint(null);
        void FloatingTimerService.sync();
      }
    });
    return () => sub.remove();
  }, [floatingTimerEnabled]);

  const handleRequest = async () => {
    if (!nativeLinked) {
      setState('unavailable');
      return;
    }
    setHint(null);
    setState('prompting');
    try {
      const ok = await FloatingTimerService.promptPermission();
      if (ok) {
        setState('granted');
        // Only turn the feature on once the grant is confirmed for real.
        if (!useTimerStore.getState().settings.floatingTimerEnabled) {
          updateSettings({ floatingTimerEnabled: true });
        }
        void FloatingTimerService.sync();
      } else {
        setState('denied');
        if (Platform.OS === 'android') {
          setHint('Still not allowed. Open Android Settings and turn on “Display over other apps” for FocusFlow, then return here.');
        }
      }
    } catch {
      setState('denied');
      setHint('Could not open Android Settings. Search for “Display over other apps” in Settings and enable it for FocusFlow.');
    }
  };

  const handleDismiss = () => {
    updateSettings({ floatingTimerEnabled: false });
  };

  const handleRetry = () => {
    void refresh(true);
  };

  // Don't show if the user hasn't enabled the feature.
  if (!floatingTimerEnabled) return null;
  // Don't show while checking, once granted, or when the module can't be linked.
  if (state === 'checking' || state === 'granted') return null;

  if (state === 'unavailable') {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{rationale.title}</Text>
        <Text style={styles.body}>
          The floating timer needs a custom app build — it isn&apos;t available in Expo Go. The
          in-app timer still works exactly as expected.
        </Text>
        <Pressable style={styles.secondaryBtn} onPress={handleDismiss} accessibilityRole="button">
          <Text style={styles.secondaryBtnText}>Dismiss</Text>
        </Pressable>
      </View>
    );
  }

  const prompting = state === 'prompting';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconBadge}>
          <Text style={styles.iconBadgeText}>⧉</Text>
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title}>{rationale.title}</Text>
          <Text style={styles.platformTag}>
            {Platform.OS === 'android' ? 'Android overlay permission' : 'iOS Picture-in-Picture'}
          </Text>
        </View>
      </View>

      <Text style={styles.body}>{rationale.body}</Text>

      {hint ? <Text style={styles.hint}>{hint}</Text> : null}

      <View style={styles.actions}>
        <Pressable
          style={[styles.primaryBtn, prompting && styles.primaryBtnDisabled]}
          onPress={handleRequest}
          disabled={prompting}
          accessibilityRole="button"
          accessibilityLabel={rationale.cta}
        >
          <Text style={styles.primaryBtnText}>
            {prompting ? 'Waiting for permission…' : rationale.cta}
          </Text>
        </Pressable>

        <Pressable style={styles.secondaryBtn} onPress={handleDismiss} accessibilityRole="button">
          <Text style={styles.secondaryBtnText}>Not now</Text>
        </Pressable>
      </View>

      {Platform.OS === 'android' && (
        <Text style={styles.footnote}>
          You&apos;ll be taken to Android Settings. Toggle &quot;Allow display over other apps&quot;
          for FocusFlow, then come back.{'\n'}Already allowed?{' '}
          <Text style={styles.link} onPress={handleRetry}>
            Re-check
          </Text>
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  iconBadgeText: {
    color: colors.accent,
    fontSize: 20,
    fontWeight: '700',
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  platformTag: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  body: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  hint: {
    color: colors.warning,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  primaryBtn: {
    backgroundColor: colors.accent,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  primaryBtnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  secondaryBtnText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  footnote: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 14,
  },
  link: {
    color: colors.accent,
    fontWeight: '700',
  },
});
