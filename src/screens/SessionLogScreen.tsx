import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  TextInput,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/theme/colors';
import { useTimerStore } from '@/store/useTimerStore';
import { useAuthStore } from '@/store/useAuthStore';
import { SyncService } from '@/services/SyncService';
import type { MemorizeNote } from '@/types';

export function SessionLogScreen({ navigation }: { navigation: any }) {
  const notes = useTimerStore((s) => s.memorizeNotes);
  const addMemorizeNote = useTimerStore((s) => s.addMemorizeNote);
  const updateMemorizeNote = useTimerStore((s) => s.updateMemorizeNote);
  const deleteMemorizeNote = useTimerStore((s) => s.deleteMemorizeNote);
  const user = useAuthStore((s) => s.user);

  const [query, setQuery] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftNew, setDraftNew] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftEdit, setDraftEdit] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => n.text.toLowerCase().includes(q));
  }, [notes, query]);

  const handleAdd = () => {
    const trimmed = draftNew.trim();
    if (!trimmed) return;
    addMemorizeNote(trimmed);
    setDraftNew('');
    setComposerOpen(false);
  };

  const handleStartEdit = (note: MemorizeNote) => {
    setEditingId(note.id);
    setDraftEdit(note.text);
  };

  const handleSaveEdit = () => {
    if (!editingId) return;
    const trimmed = draftEdit.trim();
    if (!trimmed) return;
    updateMemorizeNote(editingId, trimmed);
    setEditingId(null);
    setDraftEdit('');
  };

  const handleDelete = (note: MemorizeNote) => {
    Alert.alert('Delete recall note?', 'This will remove the note locally and in Supabase.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteMemorizeNote(note.id),
      },
    ]);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      if (user) await SyncService.syncNow(user.id);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={styles.backBtnText}>← Back</Text>
          </Pressable>
          <Pressable
            style={styles.newBtn}
            onPress={() => setComposerOpen((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel="Add recall note"
          >
            <Text style={styles.newBtnText}>{composerOpen ? 'Close' : '+ New note'}</Text>
          </Pressable>
        </View>

        <Text style={styles.title}>Recall notes</Text>
        <Text style={styles.subtitle}>
          Search, edit, or add active-recall notes from your study sessions.
        </Text>

        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search notes..."
          placeholderTextColor={colors.textMuted}
          clearButtonMode="while-editing"
        />

        {composerOpen && (
          <View style={styles.composerCard}>
            <TextInput
              style={styles.composerInput}
              value={draftNew}
              onChangeText={setDraftNew}
              placeholder="Write what you remember..."
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              maxLength={2000}
            />
            <View style={styles.composerActions}>
              <Text style={styles.charCount}>{draftNew.trim().length} chars</Text>
              <Pressable
                style={[styles.saveBtn, !draftNew.trim() && styles.disabled]}
                onPress={handleAdd}
                disabled={!draftNew.trim()}
              >
                <Text style={styles.saveBtnText}>Save note</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      <FlatList
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accent}
          />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>
              {query.trim() ? 'No matching notes' : 'No notes yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {query.trim()
                ? 'Try another search term.'
                : 'When Memorization mode is on, write a quick recall note after each focus session — or tap "+ New note" above.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const isEditing = editingId === item.id;
          return (
            <NoteRow
              note={item}
              isEditing={isEditing}
              draft={draftEdit}
              onChangeDraft={setDraftEdit}
              onStartEdit={() => handleStartEdit(item)}
              onCancelEdit={() => setEditingId(null)}
              onSaveEdit={handleSaveEdit}
              onDelete={() => handleDelete(item)}
            />
          );
        }}
      />
    </SafeAreaView>
  );
}

interface NoteRowProps {
  note: MemorizeNote;
  isEditing: boolean;
  draft: string;
  onChangeDraft: (text: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onDelete: () => void;
}

function NoteRow({
  note,
  isEditing,
  draft,
  onChangeDraft,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
}: NoteRowProps) {
  const date = new Date(note.timestamp);
  const dateLabel = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  const timeLabel = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <View style={styles.noteCard}>
      <View style={styles.noteMeta}>
        <Text style={styles.noteCycle}>Cycle {note.cycle}</Text>
        <Text style={styles.noteTime}>
          {dateLabel} · {timeLabel}
        </Text>
      </View>

      {isEditing ? (
        <View style={styles.editWrap}>
          <TextInput
            style={styles.composerInput}
            value={draft}
            onChangeText={onChangeDraft}
            multiline
            textAlignVertical="top"
            maxLength={2000}
          />
          <View style={styles.editActions}>
            <Pressable style={styles.actionBtn} onPress={onCancelEdit}>
              <Text style={styles.actionText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.saveBtn, !draft.trim() && styles.disabled]}
              onPress={onSaveEdit}
              disabled={!draft.trim()}
            >
              <Text style={styles.saveBtnText}>Save</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <Text style={styles.noteText}>{note.text}</Text>
          <View style={styles.noteActions}>
            <Pressable onPress={onStartEdit} style={styles.actionBtn}>
              <Text style={styles.actionText}>Edit</Text>
            </Pressable>
            <Pressable onPress={onDelete} style={styles.actionBtn}>
              <Text style={[styles.actionText, { color: colors.danger }]}>Delete</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  backBtn: { paddingVertical: 8, paddingRight: 12 },
  backBtnText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  newBtn: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  newBtnText: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '800' },
  subtitle: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 6 },
  searchInput: {
    backgroundColor: colors.bgElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colors.textPrimary,
    fontSize: 14,
    marginTop: 14,
  },
  composerCard: {
    backgroundColor: colors.bgElevated,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(184, 255, 92, 0.3)',
    marginTop: 12,
    gap: 10,
  },
  composerInput: {
    backgroundColor: colors.bgElevated2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    minHeight: 84,
  },
  composerActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  charCount: { color: colors.textMuted, fontSize: 12 },
  saveBtn: {
    backgroundColor: colors.accent,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  saveBtnText: { color: colors.textInverse, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  list: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  noteCard: {
    backgroundColor: colors.bgElevated,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
  },
  noteMeta: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  noteCycle: {
    color: colors.memorize,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  noteTime: { color: colors.textMuted, fontSize: 12 },
  noteText: { color: colors.textPrimary, fontSize: 15, lineHeight: 22 },
  noteActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  editWrap: { gap: 10 },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 14 },
  actionBtn: { paddingVertical: 4, paddingHorizontal: 2 },
  actionText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  empty: { paddingVertical: 60, alignItems: 'center', paddingHorizontal: 20 },
  emptyTitle: { color: colors.textPrimary, fontSize: 20, fontWeight: '700', marginBottom: 8 },
  emptyBody: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
