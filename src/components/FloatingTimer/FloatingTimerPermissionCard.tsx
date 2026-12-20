import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform, AppState } from 'react-native';
import { colors } from '@/theme/colors';
import { checkOverlayPermission, getOverlayPermissionRationale } from '@/utils/permissions';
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
 * 1. Check Settings.canDrawOverlays() via native module.
 * 2. If false, show rationale + CTA.
 * 3. CTA opens ACTION_MANAGE_OVERLAY_PERMISSION for this package.
 * 4. On return to foreground, re-check permission and auto-enable.
 *
 * Permission logic (iOS):
 * 1. Check AVPictureInPictureController.isPictureInPictureSupported().
 * 2. If false, explain limitation and offer Live Activity fallback.
 * 3. No runtime permission prompt exists; PiP is a capability.
 */
export function FloatingTimerPermissionCard() {
  const floatingTimerEnabled = useTimerStore((s) => s.settings.floatingTimerEnabled);
  const updateSettings = useTimerStore((s) => s.updateSettings);

  const [granted, setGranted] = useState<boolean | null>(null);
  const [requesting, setRequesting] = useState(false);

  const rationale = getOverlayPermissionRationale();

  const refresh = useCallback(async () => {
    const ok = await checkOverlayPermission();
    setGranted(ok);
    return ok;
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Re-check when the user returns from the system settings screen.
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (state) => {
      if (state === 'active') {
        const ok = await refresh();
        if (ok && floatingTimerEnabled) {
          // Permission just granted — sync the overlay.
          void FloatingTimerService.sync();
        }
      }
    });
    return () => sub.remove();
  }, [refresh, floatingTimerEnabled]);

  const handleRequest = async () => {
    setRequesting(true);
    try {
      const ok = await FloatingTimerService.ensurePermission();
      setGranted(ok);
      if (ok) {
        updateSettings({ floatingTimerEnabled: true });
        void FloatingTimerService.sync();
      }
    } finally {
      setRequesting(false);
    }
  };

  const handleDismiss = () => {
    updateSettings({ floatingTimerEnabled: false });
  };

  // Don't show if permission is granted or we haven't checked yet.
  if (granted === null || granted === true) return null;
  // Don't show if the user hasn't enabled the feature.
  if (!floatingTimerEnabled) return null;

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

      <View style={styles.actions}>
        <Pressable
          style={[styles.primaryBtn, requesting && styles.primaryBtnDisabled]}
          onPress={handleRequest}
          disabled={requesting}
          accessibilityRole="button"
          accessibilityLabel={rationale.cta}
        >
          <Text style={styles.primaryBtnText}>
            {requesting ? 'Opening settings…' : rationale.cta}
          </Text>
        </Pressable>

        <Pressable style={styles.secondaryBtn} onPress={handleDismiss} accessibilityRole="button">
          <Text style={styles.secondaryBtnText}>Not now</Text>
        </Pressable>
      </View>

      {Platform.OS === 'android' && (
        <Text style={styles.footnote}>
          You'll be taken to Android Settings. Toggle "Allow display over other apps" for FocusFlow, then come back.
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
    fontSize: 18,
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
});
