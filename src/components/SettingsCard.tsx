import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Switch,
  Platform,
} from 'react-native';
import { colors } from '@/theme/colors';
import { useTimerStore } from '@/store/useTimerStore';
import type { AmbientSoundType, TimerSettings } from '@/types';

interface DurationRowProps {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  accent?: string;
  onChange: (value: number) => void;
}

function DurationRow({
  label,
  description,
  value,
  min,
  max,
  step = 1,
  unit = 'min',
  accent = colors.accent,
  onChange,
}: DurationRowProps) {
  const [draft, setDraft] = useState(String(value));

  // Keep draft in sync when value changes externally (e.g. reset).
  React.useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    onChange(clamped);
  };

  const dec = () => onChange(Math.max(min, value - step));
  const inc = () => onChange(Math.min(max, value + step));

  return (
    <View style={styles.row}>
      <View style={styles.rowLabelWrap}>
        <Text style={styles.rowLabel}>{label}</Text>
        {description ? <Text style={styles.rowDescription}>{description}</Text> : null}
      </View>

      <View style={styles.stepper}>
        <Pressable
          style={styles.stepperBtn}
          onPress={dec}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label}`}
        >
          <Text style={styles.stepperBtnText}>−</Text>
        </Pressable>

        <View style={styles.valueWrap}>
          <TextInput
            style={[styles.valueInput, { borderColor: accent + '55' }]}
            value={draft}
            onChangeText={setDraft}
            onBlur={() => commit(draft)}
            onSubmitEditing={() => commit(draft)}
            keyboardType="number-pad"
            returnKeyType="done"
            selectTextOnFocus
            accessibilityLabel={`${label} in ${unit}`}
          />
          <Text style={styles.unit}>{unit}</Text>
        </View>

        <Pressable
          style={styles.stepperBtn}
          onPress={inc}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label}`}
        >
          <Text style={styles.stepperBtnText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

interface ToggleRowProps {
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}

function ToggleRow({ label, description, value, onChange }: ToggleRowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLabelWrap}>
        <Text style={styles.rowLabel}>{label}</Text>
        {description ? <Text style={styles.rowDescription}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: '#3A3F48', true: colors.accent + '88' }}
        thumbColor={value ? colors.accent : '#D1D5DB'}
        ios_backgroundColor="#3A3F48"
      />
    </View>
  );
}

const SOUND_OPTIONS: { value: AmbientSoundType; label: string }[] = [
  { value: 'rain', label: 'Rain' },
  { value: 'cafe', label: 'Café' },
  { value: 'lofi', label: 'Lo-fi' },
  { value: 'white_noise', label: 'White noise' },
];

export function SettingsCard() {
  const settings = useTimerStore((s) => s.settings);
  const status = useTimerStore((s) => s.status);
  const updateSettings = useTimerStore((s) => s.updateSettings);
  const applySettings = useTimerStore((s) => s.applySettings);

  const isLocked = status === 'running' || status === 'paused';

  const patch = (p: Partial<TimerSettings>) => {
    updateSettings(p);
    // Apply immediately when idle so the ring reflects the new duration.
    // (applySettings is a no-op while running/paused by design.)
    setTimeout(() => applySettings(), 0);
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Session settings</Text>
        <Text style={styles.subtitle}>
          {isLocked ? 'Pause or reset to change durations.' : 'Customize your focus rhythm.'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>DURATIONS</Text>

        <DurationRow
          label="Focus"
          description="Deep work interval"
          value={settings.focusMinutes}
          min={1}
          max={180}
          step={5}
          accent={colors.focus}
          onChange={(v) => patch({ focusMinutes: v })}
        />
        <DurationRow
          label="Short break"
          description="Quick reset between cycles"
          value={settings.shortBreakMinutes}
          min={1}
          max={60}
          step={1}
          accent={colors.shortBreak}
          onChange={(v) => patch({ shortBreakMinutes: v })}
        />
        <DurationRow
          label="Memorization"
          description="Active recall after focus"
          value={settings.memorizeMinutes}
          min={1}
          max={30}
          step={1}
          accent={colors.memorize}
          onChange={(v) => patch({ memorizeMinutes: v })}
        />
        <DurationRow
          label="Long break"
          description="A real rest after a full block"
          value={settings.longBreakMinutes}
          min={1}
          max={90}
          step={5}
          accent={colors.longBreak}
          onChange={(v) => patch({ longBreakMinutes: v })}
        />
        <DurationRow
          label="Cycles before long break"
          description="Focus sessions per block"
          value={settings.cyclesBeforeLongBreak}
          min={2}
          max={12}
          step={1}
          unit="cycles"
          accent={colors.accent}
          onChange={(v) => patch({ cyclesBeforeLongBreak: v })}
        />
      </View>

      <View style={styles.divider} />

      <View style={styles.section}>
        <Text style={styles.sectionLabel}>BEHAVIOR</Text>

        <ToggleRow
          label="Memorization mode"
          description="Adds a recall phase after each focus session (Focus → Memorize → Break)."
          value={settings.memorizeEnabled}
          onChange={(v) => patch({ memorizeEnabled: v })}
        />

        <ToggleRow
          label="Require recall note"
          description="Ask for a short written summary before leaving Memorize mode."
          value={settings.requireMemorizeNote}
          onChange={(v) => patch({ requireMemorizeNote: v })}
        />

        <ToggleRow
          label="Floating timer"
          description={
            Platform.OS === 'android'
              ? 'Show a draggable bubble over other apps.'
              : 'Use Picture-in-Picture when you leave the app.'
          }
          value={settings.floatingTimerEnabled}
          onChange={(v) => patch({ floatingTimerEnabled: v })}
        />

        <ToggleRow
          label="Ambient sound"
          description="Play a gentle background sound during Focus."
          value={settings.ambientSoundEnabled}
          onChange={(v) => patch({ ambientSoundEnabled: v })}
        />

        <ToggleRow
          label="Auto-start next phase"
          description="Automatically begin the next phase after a short pause."
          value={settings.autoStartNextPhase}
          onChange={(v) => patch({ autoStartNextPhase: v })}
        />

        {settings.ambientSoundEnabled && (
          <View style={styles.soundPicker}>
            {SOUND_OPTIONS.map((opt) => {
              const active = settings.ambientSoundType === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => patch({ ambientSoundType: opt.value })}
                  style={[styles.soundChip, active && styles.soundChipActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.soundChipText, active && styles.soundChipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bgElevated,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 20,
  },
  header: {
    marginBottom: 18,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 4,
  },
  section: {
    gap: 14,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowLabelWrap: {
    flex: 1,
    paddingRight: 8,
  },
  rowLabel: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  rowDescription: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 3,
    lineHeight: 17,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepperBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.bgElevated2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 20,
  },
  valueWrap: {
    alignItems: 'center',
    minWidth: 56,
  },
  valueInput: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    minWidth: 52,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
  },
  unit: {
    color: colors.textMuted,
    fontSize: 10,
    marginTop: 2,
    textTransform: 'lowercase',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 18,
  },
  soundPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
    paddingLeft: 2,
  },
  soundChip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.bgElevated2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  soundChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  soundChipText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  soundChipTextActive: {
    color: colors.accent,
  },
});
