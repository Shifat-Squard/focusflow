-- FocusFlow Supabase Schema & Row Level Security
-- Run this script in Supabase Dashboard -> SQL Editor (or via `supabase db push`).

-- Enable UUID helper if not already active
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Helper trigger for updated_at columns
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text not null default '',
  daily_focus_goal_minutes integer not null default 100 check (daily_focus_goal_minutes between 5 and 720),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- 3. User settings (mirrors TimerSettings in the mobile app)
-- ---------------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  focus_minutes integer not null default 25 check (focus_minutes between 1 and 180),
  short_break_minutes integer not null default 5 check (short_break_minutes between 1 and 60),
  long_break_minutes integer not null default 15 check (long_break_minutes between 1 and 90),
  memorize_minutes integer not null default 3 check (memorize_minutes between 1 and 30),
  cycles_before_long_break integer not null default 4 check (cycles_before_long_break between 2 and 12),
  memorize_enabled boolean not null default true,
  require_memorize_note boolean not null default false,
  memorize_note_min_chars integer not null default 50 check (memorize_note_min_chars between 10 and 500),
  ambient_sound_enabled boolean not null default false,
  ambient_sound_type text not null default 'rain'
    check (ambient_sound_type in ('none', 'rain', 'cafe', 'lofi', 'white_noise')),
  auto_start_next_phase boolean not null default false,
  floating_timer_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

alter table public.user_settings enable row level security;

drop policy if exists "user_settings_all_own" on public.user_settings;
create policy "user_settings_all_own" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 4. Completed focus / memorize / break sessions
-- ---------------------------------------------------------------------------
create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  mode text not null check (mode in ('focus', 'shortBreak', 'longBreak', 'memorize')),
  duration_seconds integer not null check (duration_seconds >= 0),
  session_date date not null,
  completed_at timestamptz not null default now(),
  interrupted boolean not null default false,
  score_delta integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create index if not exists idx_focus_sessions_user_date
  on public.focus_sessions (user_id, session_date desc);

alter table public.focus_sessions enable row level security;

drop policy if exists "focus_sessions_all_own" on public.focus_sessions;
create policy "focus_sessions_all_own" on public.focus_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 5. Active recall notes (full CRUD + soft delete for offline sync)
-- ---------------------------------------------------------------------------
create table if not exists public.recall_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  cycle integer not null default 1 check (cycle >= 1),
  mode text not null default 'memorize' check (mode in ('memorize')),
  text text not null check (char_length(text) > 0 and char_length(text) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, client_id)
);

drop trigger if exists trg_recall_notes_updated_at on public.recall_notes;
create trigger trg_recall_notes_updated_at
  before update on public.recall_notes
  for each row execute function public.set_updated_at();

create index if not exists idx_recall_notes_user_created
  on public.recall_notes (user_id, created_at desc)
  where deleted_at is null;

alter table public.recall_notes enable row level security;

drop policy if exists "recall_notes_all_own" on public.recall_notes;
create policy "recall_notes_all_own" on public.recall_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 6. Interruption logs
-- ---------------------------------------------------------------------------
create table if not exists public.interruptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  mode text not null check (mode in ('focus', 'shortBreak', 'longBreak', 'memorize')),
  seconds_remaining integer not null check (seconds_remaining >= 0),
  reason text not null check (reason in ('pause', 'app_background', 'stopped_early')),
  resumed boolean not null default false,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create index if not exists idx_interruptions_user_occurred
  on public.interruptions (user_id, occurred_at desc);

alter table public.interruptions enable row level security;

drop policy if exists "interruptions_all_own" on public.interruptions;
create policy "interruptions_all_own" on public.interruptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 7. Daily summaries (fast rollup for stats & streaks)
-- ---------------------------------------------------------------------------
create table if not exists public.daily_summaries (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  completed_focus_cycles integer not null default 0 check (completed_focus_cycles >= 0),
  completed_memorize_cycles integer not null default 0 check (completed_memorize_cycles >= 0),
  total_focus_seconds integer not null default 0 check (total_focus_seconds >= 0),
  interruptions_count integer not null default 0 check (interruptions_count >= 0),
  focus_score integer not null default 0 check (focus_score >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

drop trigger if exists trg_daily_summaries_updated_at on public.daily_summaries;
create trigger trg_daily_summaries_updated_at
  before update on public.daily_summaries
  for each row execute function public.set_updated_at();

alter table public.daily_summaries enable row level security;

drop policy if exists "daily_summaries_all_own" on public.daily_summaries;
create policy "daily_summaries_all_own" on public.daily_summaries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 8. Auto-provision profile + default settings on new auth user signup
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 9. Analytics RPC (runs with caller's RLS privileges)
-- ---------------------------------------------------------------------------
create or replace function public.get_focus_analytics(p_days integer default 14)
returns table (
  date date,
  completed_focus_cycles integer,
  completed_memorize_cycles integer,
  total_focus_seconds integer,
  interruptions_count integer,
  focus_score integer
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    ds.date,
    ds.completed_focus_cycles,
    ds.completed_memorize_cycles,
    ds.total_focus_seconds,
    ds.interruptions_count,
    ds.focus_score
  from public.daily_summaries ds
  where ds.user_id = auth.uid()
    and ds.date >= (current_date - greatest(1, least(p_days, 365)) + 1)
  order by ds.date asc;
$$;
