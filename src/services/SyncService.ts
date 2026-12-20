import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, AppStateStatus } from 'react-native';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useTimerStore, TimerSyncEvent } from '@/store/useTimerStore';
import type {
  CompletedSessionRecord,
  InterruptionEvent,
  MemorizeNote,
  SessionSummary,
  SyncStatus,
  TimerSettings,
} from '@/types';
import { todayKey } from '@/utils/time';

// v2: every queued mutation now carries the account it belongs to (`owner`).
// The v1 format could not, so local edits made after a sign-out (or by a second
// account on the same phone) were flushed into whoever signed in next.
const QUEUE_KEY = 'focusflow-sync-queue-v2';
const LEGACY_QUEUE_KEY = 'focusflow-sync-queue-v1';

/**
 * `owner` is the user id the mutation belongs to, or null when it was made
 * while signed out. Unowned items are adopted by the next account that syncs —
 * that is the offline-first promise (record now, upload on sign-in). Owned items
 * are only ever written to their own account.
 */
type PendingMutation = {
  owner: string | null;
  kind: 'settings' | 'session' | 'note_upsert' | 'note_delete' | 'interruption_upsert' | 'summary_upsert';
  queuedAt: number;
} & (
  | { kind: 'settings'; settings: TimerSettings }
  | { kind: 'session'; session: CompletedSessionRecord }
  | { kind: 'note_upsert'; note: MemorizeNote }
  | { kind: 'note_delete'; id: string; deletedAt: number }
  | { kind: 'interruption_upsert'; event: InterruptionEvent }
  | { kind: 'summary_upsert'; summary: SessionSummary }
);

interface SyncMetaState {
  status: SyncStatus;
  lastSyncedAt: number | null;
  pendingCount: number;
  lastError: string | null;
  setMeta: (patch: Partial<Omit<SyncMetaState, 'setMeta'>>) => void;
}

export const useSyncStore = create<SyncMetaState>((set) => ({
  status: isSupabaseConfigured ? 'idle' : 'offline',
  lastSyncedAt: null,
  pendingCount: 0,
  lastError: null,
  setMeta: (patch) => set((s) => ({ ...s, ...patch })),
}));

function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

function settingsToRow(userId: string, s: TimerSettings) {
  return {
    user_id: userId,
    focus_minutes: s.focusMinutes,
    short_break_minutes: s.shortBreakMinutes,
    long_break_minutes: s.longBreakMinutes,
    memorize_minutes: s.memorizeMinutes,
    cycles_before_long_break: s.cyclesBeforeLongBreak,
    memorize_enabled: s.memorizeEnabled,
    require_memorize_note: s.requireMemorizeNote,
    memorize_note_min_chars: s.memorizeNoteMinChars,
    ambient_sound_enabled: s.ambientSoundEnabled,
    ambient_sound_type: s.ambientSoundType,
    auto_start_next_phase: s.autoStartNextPhase,
    floating_timer_enabled: s.floatingTimerEnabled,
    updated_at: new Date().toISOString(),
  };
}

function rowToSettings(row: any): Partial<TimerSettings> {
  return {
    focusMinutes: row.focus_minutes,
    shortBreakMinutes: row.short_break_minutes,
    longBreakMinutes: row.long_break_minutes,
    memorizeMinutes: row.memorize_minutes,
    cyclesBeforeLongBreak: row.cycles_before_long_break,
    memorizeEnabled: row.memorize_enabled,
    requireMemorizeNote: row.require_memorize_note,
    memorizeNoteMinChars: row.memorize_note_min_chars,
    ambientSoundEnabled: row.ambient_sound_enabled,
    ambientSoundType: row.ambient_sound_type,
    autoStartNextPhase: row.auto_start_next_phase,
    floatingTimerEnabled: row.floating_timer_enabled,
  };
}

class SyncServiceImpl {
  private queue: PendingMutation[] = [];
  private loaded = false;
  private syncing = false;
  private timerUnsub: (() => void) | null = null;
  private appStateSub: { remove: () => void } | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private activeUserId: string | null = null;

  async init(getUserId: () => string | null) {
    await this.loadQueue();
    this.teardown();

    this.timerUnsub = useTimerStore.getState().registerSyncListener((event) => {
      void this.enqueueFromTimerEvent(event, getUserId());
    });

    this.appStateSub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') {
        const uid = getUserId();
        if (uid) void this.syncNow(uid);
      }
    });
  }

  teardown() {
    this.timerUnsub?.();
    this.timerUnsub = null;
    this.appStateSub?.remove();
    this.appStateSub = null;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  /**
   * Called by the auth layer whenever the signed-in identity changes.
   *
   * This is the fix for the sign-out sync leak: previously nothing ever called
   * `setActiveUserId`, so `activeUserId` kept pointing at the account that last
   * synced. After a sign-out the app therefore (a) still had a "current user", so
   * every later local edit was queued and pushed against a signed-out session,
   * and (b) left a pending debounced `syncNow(oldUserId)` timer armed.
   */
  onUserChanged(userId: string | null) {
    const changed = userId !== this.activeUserId;
    this.activeUserId = userId;

    // Drop any queued-up push for the previous identity.
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (!userId) {
      useSyncStore.getState().setMeta({
        status: isSupabaseConfigured ? 'idle' : 'offline',
        lastError: null,
        pendingCount: this.queue.length,
      });
      return;
    }
    if (changed) void this.syncNow(userId);
  }

  /** @deprecated use `onUserChanged` — kept so the identity is never stale. */
  setActiveUserId(userId: string | null) {
    this.onUserChanged(userId);
  }

  private async loadQueue() {
    if (this.loaded) return;
    try {
      let raw = await AsyncStorage.getItem(QUEUE_KEY);
      let migrated = false;
      if (!raw) {
        // One-time upgrade from the pre-v2 format, which had no owner field.
        // Those items are treated as unowned so they still sync, but they can be
        // attributed to whichever account flushes them.
        raw = await AsyncStorage.getItem(LEGACY_QUEUE_KEY);
        migrated = true;
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.queue = parsed.map((m: any) => ({ owner: null, ...m }));
        }
      }
      if (migrated) await AsyncStorage.removeItem(LEGACY_QUEUE_KEY);
    } catch {
      this.queue = [];
    } finally {
      this.loaded = true;
      useSyncStore.getState().setMeta({ pendingCount: this.queue.length });
    }
  }

  private async saveQueue() {
    useSyncStore.getState().setMeta({ pendingCount: this.queue.length });
    try {
      await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(this.queue.slice(-500)));
    } catch {
      // Non-fatal; will remain in memory for the current session.
    }
  }

  private async enqueueFromTimerEvent(event: TimerSyncEvent, userId: string | null) {
    await this.loadQueue();
    const now = Date.now();
    // Stamp the mutation with the identity that made it. Null = "local, unowned"
    // and it gets adopted by the next account that syncs.
    const owner = userId ?? this.activeUserId ?? null;
    const owned = (m: PendingMutation) => m.owner === owner;

    switch (event.type) {
      case 'settings_updated':
        // Coalesce settings mutations so only the latest snapshot is kept
        // (per account, so another account's pending row is never dropped).
        this.queue = this.queue.filter((m) => !(m.kind === 'settings' && owned(m)));
        this.queue.push({ kind: 'settings', settings: event.settings, queuedAt: now, owner });
        break;
      case 'session_completed':
        this.queue.push({ kind: 'session', session: event.session, queuedAt: now, owner });
        this.upsertSummaryInQueue(event.summary, now, owner);
        break;
      case 'summary_updated':
        this.upsertSummaryInQueue(event.summary, now, owner);
        break;
      case 'note_upserted':
        // Drop older pending upsert/delete for the same note.
        this.queue = this.queue.filter(
          (m) =>
            !owned(m) ||
            !((m.kind === 'note_upsert' && m.note.id === event.note.id) ||
              (m.kind === 'note_delete' && m.id === event.note.id)),
        );
        this.queue.push({ kind: 'note_upsert', note: event.note, queuedAt: now, owner });
        break;
      case 'note_deleted':
        this.queue = this.queue.filter(
          (m) =>
            !owned(m) ||
            !((m.kind === 'note_upsert' && m.note.id === event.id) ||
              (m.kind === 'note_delete' && m.id === event.id)),
        );
        this.queue.push({
          kind: 'note_delete',
          id: event.id,
          deletedAt: now,
          queuedAt: now,
          owner,
        });
        break;
      case 'interruption_upserted':
        this.queue = this.queue.filter(
          (m) => !owned(m) || !(m.kind === 'interruption_upsert' && m.event.id === event.event.id),
        );
        this.queue.push({
          kind: 'interruption_upsert',
          event: event.event,
          queuedAt: now,
          owner,
        });
        this.upsertSummaryInQueue(event.summary, now, owner);
        break;
    }

    await this.saveQueue();

    const targetUser = userId ?? this.activeUserId;
    if (!targetUser || !isSupabaseConfigured || !supabase) return;

    // Debounce pushes so rapid stepper taps / edits coalesce nicely.
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      void this.syncNow(targetUser);
    }, 1200);
  }

  private upsertSummaryInQueue(summary: SessionSummary, now: number, owner: string | null) {
    this.queue = this.queue.filter(
      (m) => !(m.kind === 'summary_upsert' && m.owner === owner && m.summary.date === summary.date),
    );
    this.queue.push({ kind: 'summary_upsert', summary, queuedAt: now, owner });
  }

  async syncNow(userId?: string | null): Promise<{ ok: boolean; error?: string }> {
    const uid = userId ?? this.activeUserId;
    if (!isSupabaseConfigured || !supabase) {
      useSyncStore.getState().setMeta({
        status: 'offline',
        lastError: null,
      });
      return { ok: false, error: 'Supabase is not configured.' };
    }
    if (!uid) {
      useSyncStore.getState().setMeta({ status: 'idle', lastError: null });
      return { ok: false, error: 'Not signed in.' };
    }
    if (this.syncing) {
      return { ok: true };
    }

    this.activeUserId = uid;
    await this.loadQueue();

    this.syncing = true;
    useSyncStore.getState().setMeta({ status: 'syncing', lastError: null });

    try {
      // 1. Push any queued local mutations first.
      await this.flushQueue(uid);

      // 2. Also ensure today's current local summary is backed up on first sync.
      const timerState = useTimerStore.getState();
      const today = todayKey();
      const localTodayInterruptions = timerState.interruptions.filter((i) => {
        const d = new Date(i.timestamp);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return key === today;
      }).length;

      const localTodaySummary: SessionSummary = {
        date: today,
        completedFocusCycles: timerState.completedFocusCycles,
        completedMemorizeCycles: timerState.completedMemorizeCycles,
        totalFocusSeconds: timerState.totalFocusSeconds,
        interruptions: localTodayInterruptions,
        focusScore: timerState.focusScore,
      };

      // 3. Pull latest remote state in parallel.
      const [settingsRes, notesRes, summariesRes, interruptionsRes] = await Promise.all([
        supabase.from('user_settings').select('*').eq('user_id', uid).maybeSingle(),
        supabase
          .from('recall_notes')
          .select('client_id, cycle, mode, text, created_at, updated_at, deleted_at')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('daily_summaries')
          .select(
            'date, completed_focus_cycles, completed_memorize_cycles, total_focus_seconds, interruptions_count, focus_score',
          )
          .eq('user_id', uid)
          .order('date', { ascending: false })
          .limit(90),
        supabase
          .from('interruptions')
          .select('client_id, mode, seconds_remaining, reason, resumed, occurred_at')
          .eq('user_id', uid)
          .order('occurred_at', { ascending: false })
          .limit(200),
      ]);

      if (settingsRes.error) throw settingsRes.error;
      if (notesRes.error) throw notesRes.error;
      if (summariesRes.error) throw summariesRes.error;
      if (interruptionsRes.error) throw interruptionsRes.error;

      // Convert remote rows.
      const remoteSettings = settingsRes.data ? rowToSettings(settingsRes.data) : undefined;

      const remoteNotes: MemorizeNote[] = (notesRes.data ?? [])
        .filter((r: any) => !r.deleted_at)
        .map((r: any) => ({
          id: r.client_id,
          cycle: r.cycle,
          mode: 'memorize' as const,
          text: r.text,
          timestamp: new Date(r.created_at).getTime(),
          updatedAt: new Date(r.updated_at).getTime(),
        }));

      const deletedNoteIds = new Set<string>(
        (notesRes.data ?? []).filter((r: any) => Boolean(r.deleted_at)).map((r: any) => r.client_id),
      );

      const remoteSummaries: SessionSummary[] = (summariesRes.data ?? []).map((r: any) => ({
        date: r.date,
        completedFocusCycles: r.completed_focus_cycles,
        completedMemorizeCycles: r.completed_memorize_cycles,
        totalFocusSeconds: r.total_focus_seconds,
        interruptions: r.interruptions_count,
        focusScore: r.focus_score,
      }));

      const remoteInterruptions: InterruptionEvent[] = (interruptionsRes.data ?? []).map(
        (r: any) => ({
          id: r.client_id,
          mode: r.mode,
          secondsRemaining: r.seconds_remaining,
          reason: r.reason,
          resumed: r.resumed,
          timestamp: new Date(r.occurred_at).getTime(),
        }),
      );

      // Push local-only notes that don't exist remotely yet (e.g. created before sign-in).
      const remoteNoteIds = new Set((notesRes.data ?? []).map((r: any) => r.client_id));
      const localUnsyncedNotes = timerState.memorizeNotes.filter(
        (n) => !remoteNoteIds.has(n.id) && !deletedNoteIds.has(n.id),
      );
      if (localUnsyncedNotes.length > 0) {
        await supabase.from('recall_notes').upsert(
          localUnsyncedNotes.map((n) => ({
            user_id: uid,
            client_id: n.id,
            cycle: n.cycle,
            mode: 'memorize',
            text: n.text,
            created_at: toIso(n.timestamp),
            updated_at: toIso(n.updatedAt ?? n.timestamp),
            deleted_at: null,
          })),
          { onConflict: 'user_id,client_id' },
        );
      }

      // If local today has more progress than remote, push it up.
      const remoteToday = remoteSummaries.find((s) => s.date === today);
      if (
        localTodaySummary.totalFocusSeconds > (remoteToday?.totalFocusSeconds ?? 0) ||
        localTodaySummary.completedFocusCycles > (remoteToday?.completedFocusCycles ?? 0) ||
        localTodaySummary.focusScore > (remoteToday?.focusScore ?? 0)
      ) {
        await supabase.from('daily_summaries').upsert(
          {
            user_id: uid,
            date: localTodaySummary.date,
            completed_focus_cycles: localTodaySummary.completedFocusCycles,
            completed_memorize_cycles: localTodaySummary.completedMemorizeCycles,
            total_focus_seconds: localTodaySummary.totalFocusSeconds,
            interruptions_count: localTodaySummary.interruptions,
            focus_score: localTodaySummary.focusScore,
          },
          { onConflict: 'user_id,date' },
        );
      }

      // Hydrate local store cleanly (merges without losing newer local data).
      useTimerStore.getState().hydrateFromRemote({
        settings: remoteSettings,
        notes: remoteNotes,
        deletedNoteIds,
        summaries: remoteSummaries,
        interruptions: remoteInterruptions,
      });

      const finishedAt = Date.now();
      useSyncStore.getState().setMeta({
        status: 'idle',
        lastSyncedAt: finishedAt,
        pendingCount: this.queue.length,
        lastError: null,
      });
      return { ok: true };
    } catch (e: any) {
      const msg = e?.message ?? 'Sync failed. Changes are saved locally.';
      useSyncStore.getState().setMeta({
        status: 'error',
        lastError: msg,
        pendingCount: this.queue.length,
      });
      return { ok: false, error: msg };
    } finally {
      this.syncing = false;
    }
  }

  private async flushQueue(userId: string) {
    if (!supabase || this.queue.length === 0) return;

    const remaining: PendingMutation[] = [];

    for (const item of this.queue) {
      // Guard: never write another account's queued data under this user_id.
      // Foreign items stay in the queue; unowned (offline, pre sign-in) items are
      // adopted by whoever is syncing now.
      if (item.owner && item.owner !== userId) {
        remaining.push(item);
        continue;
      }

      try {
        if (item.kind === 'settings') {
          const { error } = await supabase
            .from('user_settings')
            .upsert(settingsToRow(userId, item.settings), { onConflict: 'user_id' });
          if (error) throw error;
        } else if (item.kind === 'session') {
          const s = item.session;
          const { error } = await supabase.from('focus_sessions').upsert(
            {
              user_id: userId,
              client_id: s.id,
              mode: s.mode,
              duration_seconds: s.durationSeconds,
              session_date: s.sessionDate,
              completed_at: toIso(s.completedAt),
              interrupted: s.interrupted,
              score_delta: s.scoreDelta,
            },
            { onConflict: 'user_id,client_id' },
          );
          if (error) throw error;
        } else if (item.kind === 'note_upsert') {
          const n = item.note;
          const { error } = await supabase.from('recall_notes').upsert(
            {
              user_id: userId,
              client_id: n.id,
              cycle: n.cycle,
              mode: 'memorize',
              text: n.text,
              created_at: toIso(n.timestamp),
              updated_at: toIso(n.updatedAt ?? n.timestamp),
              deleted_at: null,
            },
            { onConflict: 'user_id,client_id' },
          );
          if (error) throw error;
        } else if (item.kind === 'note_delete') {
          const { error } = await supabase
            .from('recall_notes')
            .update({ deleted_at: toIso(item.deletedAt), updated_at: toIso(item.deletedAt) })
            .eq('user_id', userId)
            .eq('client_id', item.id);
          if (error) throw error;
        } else if (item.kind === 'interruption_upsert') {
          const ev = item.event;
          const { error } = await supabase.from('interruptions').upsert(
            {
              user_id: userId,
              client_id: ev.id,
              mode: ev.mode,
              seconds_remaining: ev.secondsRemaining,
              reason: ev.reason,
              resumed: ev.resumed,
              occurred_at: toIso(ev.timestamp),
            },
            { onConflict: 'user_id,client_id' },
          );
          if (error) throw error;
        } else if (item.kind === 'summary_upsert') {
          const sm = item.summary;
          const { error } = await supabase.from('daily_summaries').upsert(
            {
              user_id: userId,
              date: sm.date,
              completed_focus_cycles: sm.completedFocusCycles,
              completed_memorize_cycles: sm.completedMemorizeCycles,
              total_focus_seconds: sm.totalFocusSeconds,
              interruptions_count: sm.interruptions,
              focus_score: sm.focusScore,
            },
            { onConflict: 'user_id,date' },
          );
          if (error) throw error;
        }
      } catch {
        // Keep failed mutation for retry on next sync. If it was unowned, adopt it
        // now that we know which account it belongs to.
        remaining.push(item.owner ? item : { ...item, owner: userId });
      }
    }

    this.queue = remaining;
    await this.saveQueue();
  }
}

export const SyncService = new SyncServiceImpl();
