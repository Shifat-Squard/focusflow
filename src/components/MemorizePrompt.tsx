import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, Pressable, KeyboardAvoidingView, Platform } from 'react-native';
import { colors } from '@/theme/colors';
import { useTimerStore } from '@/store/useTimerStore';

/**
 * MemorizePrompt
 *
 * Shown during (and just after) the Memorize phase. Prompts the user to do
 * active recall by writing a short summary of what they just studied.
 *
 * Spec: "During the 'Memorization Time,' the floating widget expands slightly
 * to show a text input field..." On Android the overlay can be extended to a
 * focusable expanded layout; on iOS PiP cannot accept text input. This in-app
 * prompt is the primary capture surface on both platforms.
 */
export function MemorizePrompt() {
  const mode = useTimerStore((s) => s.mode);
  const status = useTimerStore((s) => s.status);
  const settings = useTimerStore((s) => s.settings);
  const addMemorizeNote = useTimerStore((s) => s.addMemorizeNote);
  const memorizeNotes = useTimerStore((s) => s.memorizeNotes);

  const [text, setText] = useState('');
  const [savedFlash, setSavedFlash] = useState(false);

  const visible = mode === 'memorize' || (status === 'completed' && memorizeNotes.length > 0 && mode !== 'focus');
  const isMemorizePhase = mode === 'memorize';
  const minChars = settings.memorizeNoteMinChars;
  const chars = text.trim().length;
  const meetsMin = chars >= minChars;
  const required = settings.requireMemorizeNote && isMemorizePhase;

  if (!visible && !isMemorizePhase) return null;
  if (!isMemorizePhase) return null;

  const handleSave = () => {
    if (!text.trim()) return;
    if (required && !meetsMin) return;
    addMemorizeNote(text);
    setText('');
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1800);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.card}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>ACTIVE RECALL</Text>
          <Text style={styles.title}>What did you just learn?</Text>
          <Text style={styles.body}>
            Write a quick summary, keyword, or definition from memory. Don't look back at your notes — the point is retrieval.
          </Text>
        </View>

        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="e.g. The Feynman technique: explain it simply, find gaps, refine..."
          placeholderTextColor={colors.textMuted}
          multiline
          textAlignVertical="top"
          maxLength={1000}
          accessibilityLabel="Recall note"
        />

        <View style={styles.footer}>
          <Text style={[styles.counter, required && !meetsMin && chars > 0 ? styles.counterWarn : null]}>
            {chars}{required ? ` / ${minChars} min` : ' chars'}
          </Text>

          <Pressable
            style={[
              styles.saveBtn,
              (!text.trim() || (required && !meetsMin)) && styles.saveBtnDisabled,
            ]}
            onPress={handleSave}
            disabled={!text.trim() || (required && !meetsMin)}
            accessibilityRole="button"
            accessibilityLabel="Save recall note"
          >
            <Text style={styles.saveBtnText}>{savedFlash ? 'Saved ✓' : 'Save note'}</Text>
          </Pressable>
        </View>

        {required && !meetsMin && (
          <Text style={styles.requirement}>
            Write at least {minChars} characters to capture your recall before moving on.
          </Text>
        )}

        {memorizeNotes.length > 0 && (
          <View style={styles.recent}>
            <Text style={styles.recentTitle}>LAST NOTE</Text>
            <Text style={styles.recentText} numberOfLines={3}>
              {memorizeNotes[0].text}
            </Text>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.25)',
    marginTop: 20,
  },
  header: {
    marginBottom: 14,
  },
  eyebrow: {
    color: colors.memorize,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 6,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 6,
  },
  body: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  input: {
    backgroundColor: colors.bgElevated2,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    color: colors.textPrimary,
    fontSize: 15,
    lineHeight: 22,
    minHeight: 110,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  counter: {
    color: colors.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  counterWarn: {
    color: colors.warning,
  },
  saveBtn: {
    backgroundColor: colors.memorize,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  saveBtnDisabled: {
    opacity: 0.45,
  },
  saveBtnText: {
    color: '#1A1400',
    fontSize: 14,
    fontWeight: '700',
  },
  requirement: {
    color: colors.warning,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
  },
  recent: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  recentTitle: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  recentText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
  },
});
