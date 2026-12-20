import { create } from 'zustand';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import type { UserProfile } from '@/types';
import { SyncService } from '@/services/SyncService';

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  initialized: boolean;
  loading: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUp: (
    email: string,
    password: string,
    displayName?: string,
  ) => Promise<{ ok: boolean; needsConfirmation?: boolean; error?: string }>;
  signOut: () => Promise<void>;
  /** Unsubscribe the auth listener (called on app teardown). */
  dispose: () => void;
  loadProfile: (userId: string) => Promise<void>;
  updateProfile: (
    patch: Partial<Pick<UserProfile, 'displayName' | 'dailyFocusGoalMinutes'>>,
  ) => Promise<{ ok: boolean; error?: string }>;
  clearError: () => void;
}

let authSubscription: { unsubscribe: () => void } | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  user: null,
  profile: null,
  initialized: false,
  loading: false,
  error: null,

  initialize: async () => {
    if (get().initialized) return;

    if (!isSupabaseConfigured || !supabase) {
      set({ initialized: true, session: null, user: null, profile: null });
      return;
    }

    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        set({ initialized: true, error: error.message });
        return;
      }

      const session = data.session ?? null;
      set({ session, user: session?.user ?? null, initialized: true });

      // Give the sync layer an identity. Without this it has no way to attribute
      // queued mutations, and sign-out cannot stop it.
      SyncService.onUserChanged(session?.user?.id ?? null);

      if (session?.user) {
        void get().loadProfile(session.user.id);
      }

      authSubscription?.unsubscribe();
      const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        const prevUserId = get().user?.id ?? null;
        const nextUserId = nextSession?.user?.id ?? null;

        set({
          session: nextSession,
          user: nextSession?.user ?? null,
          profile: nextUserId ? get().profile : null,
        });

        if (nextUserId !== prevUserId) {
          // Routes SIGNED_OUT (nextUserId === null) through the same gate, which
          // clears the identity and cancels any pending debounced push.
          SyncService.onUserChanged(nextUserId);
        }
        if (nextUserId && nextUserId !== prevUserId) {
          void get().loadProfile(nextUserId);
        }
        if (!nextUserId) {
          set({ profile: null });
        }
      });
      authSubscription = listener.subscription;
    } catch (e: any) {
      set({
        initialized: true,
        error: e?.message ?? 'Failed to initialize authentication.',
      });
    }
  },

  signIn: async (email, password) => {
    if (!supabase) {
      const msg = 'Supabase is not configured yet. Add your project URL and anon key first.';
      set({ error: msg });
      return { ok: false, error: msg };
    }

    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) {
        set({ loading: false, error: error.message });
        return { ok: false, error: error.message };
      }

      const session = data.session ?? null;
      set({ session, user: session?.user ?? null, loading: false, error: null });

      if (session?.user) {
        SyncService.onUserChanged(session.user.id);
        await get().loadProfile(session.user.id);
      }
      return { ok: true };
    } catch (e: any) {
      const msg = e?.message ?? 'Sign-in failed.';
      set({ loading: false, error: msg });
      return { ok: false, error: msg };
    }
  },

  signUp: async (email, password, displayName) => {
    if (!supabase) {
      const msg = 'Supabase is not configured yet. Add your project URL and anon key first.';
      set({ error: msg });
      return { ok: false, error: msg };
    }

    set({ loading: true, error: null });
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = (displayName ?? '').trim() || cleanEmail.split('@')[0] || 'FocusFlow User';
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { display_name: cleanName },
        },
      });

      if (error) {
        set({ loading: false, error: error.message });
        return { ok: false, error: error.message };
      }

      const session = data.session ?? null;
      if (!session) {
        // Email confirmation is enabled on the Supabase project.
        set({ loading: false, error: null });
        return { ok: true, needsConfirmation: true };
      }

      set({ session, user: session.user, loading: false, error: null });
      SyncService.onUserChanged(session.user.id);
      await get().loadProfile(session.user.id);
      return { ok: true, needsConfirmation: false };
    } catch (e: any) {
      const msg = e?.message ?? 'Account creation failed.';
      set({ loading: false, error: msg });
      return { ok: false, error: msg };
    }
  },

  signOut: async () => {
    set({ loading: true, error: null });
    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
    } catch {
      // Clear local session state even if network sign-out fails.
    } finally {
      set({ session: null, user: null, profile: null, loading: false, error: null });
      // Release the sync identity: stops the AppState-triggered auto-sync and any
      // in-flight debounce from pushing local edits against a dead session, and
      // stops a later account from inheriting this one's queue.
      SyncService.onUserChanged(null);
    }
  },

  dispose: () => {
    authSubscription?.unsubscribe();
    authSubscription = null;
  },

  loadProfile: async (userId) => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, display_name, daily_focus_goal_minutes')
        .eq('id', userId)
        .maybeSingle();

      if (error || !data) {
        const currentUser = get().user;
        if (currentUser && currentUser.id === userId) {
          set({
            profile: {
              id: userId,
              email: currentUser.email ?? null,
              displayName:
                (currentUser.user_metadata?.display_name as string | undefined) ??
                currentUser.email?.split('@')[0] ??
                'Learner',
              dailyFocusGoalMinutes: 100,
            },
          });
        }
        return;
      }

      set({
        profile: {
          id: data.id,
          email: data.email ?? null,
          displayName: data.display_name ?? '',
          dailyFocusGoalMinutes: data.daily_focus_goal_minutes ?? 100,
        },
      });
    } catch {
      // Non-fatal; retry on next sync/foreground.
    }
  },

  updateProfile: async (patch) => {
    const user = get().user;
    const current = get().profile;
    if (!supabase || !user) {
      return { ok: false, error: 'Sign in to update your cloud profile.' };
    }

    const nextDisplayName =
      patch.displayName !== undefined ? patch.displayName.trim() : current?.displayName ?? '';
    const nextGoal =
      patch.dailyFocusGoalMinutes !== undefined
        ? Math.min(720, Math.max(5, Math.round(patch.dailyFocusGoalMinutes)))
        : current?.dailyFocusGoalMinutes ?? 100;

    set({ loading: true, error: null });
    try {
      const { error } = await supabase.from('profiles').upsert({
        id: user.id,
        email: user.email ?? current?.email ?? null,
        display_name: nextDisplayName,
        daily_focus_goal_minutes: nextGoal,
      });

      if (error) {
        set({ loading: false, error: error.message });
        return { ok: false, error: error.message };
      }

      set({
        loading: false,
        profile: {
          id: user.id,
          email: user.email ?? current?.email ?? null,
          displayName: nextDisplayName,
          dailyFocusGoalMinutes: nextGoal,
        },
      });
      return { ok: true };
    } catch (e: any) {
      const msg = e?.message ?? 'Failed to save profile.';
      set({ loading: false, error: msg });
      return { ok: false, error: msg };
    }
  },

  clearError: () => set({ error: null }),
}));
