-- LIFEOS — schéma initial (Postgres / Supabase)
-- Toutes les tables : RLS activée, accès limité au propriétaire (user_id = auth.uid()).

create extension if not exists "pgcrypto";

-- ---------- helpers ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Macro mentale : chaque table a id, user_id, created_at, updated_at, deleted_at.

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  user_id uuid generated always as (id) stored,
  display_name text not null default '',
  timezone text not null default 'Europe/Paris',
  wake_time time not null default '07:00',
  sleep_time time not null default '23:00',
  quiet_start time default '22:30',
  quiet_end time default '07:00',
  max_notifs_per_day int not null default 8 check (max_notifs_per_day between 0 and 50),
  default_buffer_min int not null default 10 check (default_buffer_min between 0 and 60),
  ai_consent boolean not null default false,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- crée le profil à l'inscription
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- categories ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  color text not null default '#6366F1',
  icon text not null default 'circle',
  kind text not null default 'productive' check (kind in ('productive','rest','personal')),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- goals ----------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  horizon text not null check (horizon in ('short','medium','long')),
  scope text not null check (scope in ('day','week','month','skill','project','certification',
                                       'career','business','personal','financial','academic')),
  title text not null check (length(title) between 1 and 200),
  description text not null default '',
  deadline date,
  priority smallint not null default 2 check (priority between 1 and 4),
  status text not null default 'active' check (status in ('active','done','paused','dropped')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.goal_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  position int not null default 0,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- projects ----------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete set null,
  name text not null check (length(name) between 1 and 200),
  description text not null default '',
  start_date date,
  deadline date,
  priority smallint not null default 2 check (priority between 1 and 4),
  status text not null default 'active' check (status in ('active','done','paused','dropped')),
  notes text not null default '',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.project_resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  url text,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- skills ----------
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 100),
  current_level smallint not null default 0 check (current_level between 0 and 10),
  target_level smallint not null default 5 check (target_level between 0 and 10),
  next_steps text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.skill_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete cascade,
  date date not null,
  minutes int not null default 0 check (minutes between 0 and 1440),
  exercise text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- tasks (tâches + blocs calendrier) ----------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 300),
  notes text not null default '',
  category_id uuid references public.categories(id) on delete set null,
  goal_id uuid references public.goals(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  skill_id uuid references public.skills(id) on delete set null,
  priority smallint not null default 2 check (priority between 1 and 4), -- 1 = la plus haute
  estimated_min int check (estimated_min between 1 and 1440),
  planned_start timestamptz,
  planned_end timestamptz,
  due_date date,
  actual_min int not null default 0 check (actual_min >= 0),
  status text not null default 'todo' check (status in ('todo','in_progress','done','skipped')),
  completed_at timestamptz,
  top3_date date,                -- figure dans « Ta priorité aujourd'hui » pour cette date
  remind_before_min int,         -- null = pas de rappel
  recurrence jsonb,              -- règle RRULE simplifiée, null = ponctuelle
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (planned_end is null or planned_start is null or planned_end > planned_start)
);

-- ---------- habits ----------
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  category_id uuid references public.categories(id) on delete set null,
  frequency text not null default 'daily' check (frequency in ('daily','weekly')),
  days_of_week smallint[] ,                 -- 1..7 pour daily ciblé ; null = tous les jours
  target_per_period int not null default 1 check (target_per_period >= 1), -- ex : 3 fois / semaine
  unit text,                                 -- 'min', 'pages', null = oui/non
  target_value numeric,                      -- ex : 20 (min)
  reminder_time time,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  date date not null,
  value numeric not null default 0,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (habit_id, date)
);

-- ---------- focus ----------
create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  mode text not null check (mode in ('pomodoro','deep_work','stopwatch')),
  planned_min int check (planned_min between 1 and 600),
  goal_text text not null default '',
  started_at timestamptz not null,
  ended_at timestamptz,
  focused_sec int not null default 0 check (focused_sec >= 0),
  pauses_count int not null default 0,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- daily review ----------
create table public.daily_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  accomplished text not null default '',
  not_done_why text not null default '',
  improve_tomorrow text not null default '',
  energy smallint check (energy between 1 and 5),
  morning_done_at timestamptz,
  evening_done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, date)
);

-- ---------- progression ----------
create table public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  source text not null,          -- 'task','habit','focus','review','goal','project','rest','skill'
  ref_id uuid,
  points int not null check (points between -1000 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, source, ref_id, date)   -- empêche de compter deux fois le même fait
);

create table public.user_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  badge_code text not null,
  earned_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, badge_code)
);

-- ---------- coach ----------
create table public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  kind text not null default 'chat' check (kind in ('chat','daily','weekly','replan')),
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------- triggers, index, RLS sur toutes les tables ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','categories','goals','goal_milestones','projects',
    'project_resources','skills','skill_logs','tasks','habits','habit_logs','focus_sessions',
    'daily_reviews','xp_events','user_badges','coach_messages']
  loop
    execute format('create trigger %I_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t, t);
    execute format('create index %I_sync_idx on public.%I (user_id, updated_at)', t, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_owner_select on public.%I for select using (user_id = auth.uid())', t, t);
    execute format('create policy %I_owner_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
    execute format('create policy %I_owner_delete on public.%I for delete using (user_id = auth.uid())', t, t);
    if t <> 'profiles' then
      execute format('create policy %I_owner_insert on public.%I for insert with check (user_id = auth.uid())', t, t);
    end if;
  end loop;
end $$;

create index tasks_planned_idx on public.tasks (user_id, planned_start) where deleted_at is null;
create index habit_logs_date_idx on public.habit_logs (user_id, date);
create index focus_started_idx on public.focus_sessions (user_id, started_at);
