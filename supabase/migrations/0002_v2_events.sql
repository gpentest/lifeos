-- LIFEOS V2 : événements récurrents et rappels multiples.
-- Additif et ré-exécutable : aucune colonne ni donnée existante n'est supprimée.

create table if not exists public.event_series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 300),
  notes text not null default '',
  category_id uuid references public.categories(id) on delete set null,
  goal_id uuid references public.goals(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  skill_id uuid references public.skills(id) on delete set null,
  priority smallint not null default 2 check (priority between 1 and 4),
  is_fixed boolean not null default false,
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  duration_min int not null check (duration_min between 1 and 1440),
  recurrence jsonb not null,
  start_date date not null,
  end_date date,
  reminders jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.tasks add column if not exists reminders jsonb;
alter table public.tasks add column if not exists series_id uuid references public.event_series(id) on delete set null;
alter table public.tasks add column if not exists occurrence_date date;
alter table public.tasks add column if not exists postpone_count int;

create index if not exists event_series_sync_idx on public.event_series (user_id, updated_at);
alter table public.event_series enable row level security;

drop trigger if exists event_series_updated_at on public.event_series;
create trigger event_series_updated_at before update on public.event_series
  for each row execute function public.set_updated_at();

drop policy if exists event_series_owner_select on public.event_series;
create policy event_series_owner_select on public.event_series for select using (user_id = auth.uid());
drop policy if exists event_series_owner_insert on public.event_series;
create policy event_series_owner_insert on public.event_series for insert with check (user_id = auth.uid());
drop policy if exists event_series_owner_update on public.event_series;
create policy event_series_owner_update on public.event_series for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists event_series_owner_delete on public.event_series;
create policy event_series_owner_delete on public.event_series for delete using (user_id = auth.uid());

notify pgrst, 'reload schema';
